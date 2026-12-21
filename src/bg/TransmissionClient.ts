import TransmissionTransport from './TransmissionTransport';
import getLogger from '../tools/getLogger';
import type { TorrentId } from '../types';
import type { TransmissionResponse } from './TransmissionTransport';
import TorrentService, {
  type TorrentStore,
  type TorrentNotifier,
  type PeerData,
  type TorrentDetailData,
  type TorrentAddOptions,
  type TorrentLimits,
} from './TorrentService';
import FileService, { type FileStates, type NormalizedFile } from './FileService';
import SettingsService, {
  type NormalizedSettings,
  type NormalizedBandwidthGroup,
} from './SettingsService';
import SeedTimeLimitService, { type SeedTimeNotifier } from './SeedTimeLimitService';
import DiskSpaceService, { type DiskSpaceNotifier } from './DiskSpaceService';
import type { SeedTimeRule } from '../types/seedTimeLimit';

const logger = getLogger('TransmissionClient');

interface BgStore {
  /**
   * Asked for rather than read, because `config` is `maybe` on the real store
   * and this class is only ever built once it is loaded. Stating that as a
   * plain field made the type disagree with the store, and the disagreement
   * was settled with a cast at the construction site — which also stopped the
   * compiler checking everything else below.
   */
  requireConfig(): {
    url: string;
    authenticationRequired: boolean;
    login: string;
    password: string;
    showDownloadCompleteNotifications: boolean;
    needsTrackerStats: boolean;
    seedTimeLimits: readonly SeedTimeRule[];
    diskSpaceNotification: boolean;
    diskLowPercent: number;
    diskCriticalPercent: number;
  };
  /**
   * Derived from the services' own contracts rather than restated. This class
   * hands the very same object to both, so a copy here is a second statement
   * of what they already declare — and the two had already drifted apart over
   * the torrent id type and the map's key.
   */
  client: TorrentStore & {
    setSettings: (settings: NormalizedSettings) => void;
    settings?: { downloadDir: string } | null;
  };
  flushClient: () => void;
}

interface Bg {
  bgStore: BgStore;
  // Nullable, as it really is. Bg builds the daemon before it ever builds this
  // class, so it is there in practice — but that was an unstated invariant
  // being held up by a cast, and a cast holds up everything else too.
  daemon: { isActive: boolean; isBackedOff: boolean; start: (reached?: boolean) => void } | null;
  // The notifications, derived rather than restated: this class passes itself
  // straight through as the notifier, so a copy here was a second statement of
  // what TorrentService already declares.
  torrentCompleteNotify: TorrentNotifier['torrentCompleteNotify'];
  torrentAddedNotify: TorrentNotifier['torrentAddedNotify'];
  torrentIsExistsNotify: TorrentNotifier['torrentIsExistsNotify'];
  torrentErrorNotify: TorrentNotifier['torrentErrorNotify'];
  seedTimeLimitNotify: SeedTimeNotifier['seedTimeLimitNotify'];
  diskSpaceNotify: DiskSpaceNotifier['diskSpaceNotify'];
}

class TransmissionClient {
  private transport: TransmissionTransport;
  private torrentService: TorrentService;
  private fileService: FileService;
  private settingsService: SettingsService;
  private seedTimeLimitService: SeedTimeLimitService;
  private diskSpaceService: DiskSpaceService;

  constructor(bg: Bg) {
    const bgStore = bg.bgStore;

    this.transport = new TransmissionTransport({
      url: bgStore.requireConfig().url,
      getConfig: () => bgStore.requireConfig(),
      onConnected: () => {
        // A page reaching the daemon again ends a back-off, so background
        // polling returns to its configured period without waiting 15 minutes
        if (bg.daemon && (!bg.daemon.isActive || bg.daemon.isBackedOff)) {
          bg.daemon.start(true);
        }
      },
      onTokenRefresh: (method) => {
        this.torrentService.resetResponseTime();
        // A new session id from a daemon we already knew means it restarted,
        // possibly as another version: the cached rpc-version would keep
        // gating features on what it used to be. Re-read it, unless the
        // request that met the new id is that very read, or the version is
        // not known yet (ensureVersion fetches it then).
        if (method !== 'session-get' && this.transport.rpcVersion > 0) {
          this.refreshVersion();
        }
      },
    });

    this.torrentService = new TorrentService({
      transport: this.transport,
      clientStore: bgStore.client,
      notifier: bg,
      getShowNotifications: () => bgStore.requireConfig().showDownloadCompleteNotifications,
      // Only pay for trackerStats when a column that displays it is visible
      getNeedsTrackerStats: () => bgStore.requireConfig().needsTrackerStats,
      isRetired: () => this.retired,
    });

    this.fileService = new FileService(this.transport);

    // bgStore.client is read when the answer comes: by then it may be the
    // store of the server that replaced this one
    this.settingsService = new SettingsService(this.transport, (settings) => {
      if (!this.retired) bgStore.client.setSettings(settings);
    });

    this.seedTimeLimitService = new SeedTimeLimitService(
      this.transport,
      () => bgStore.requireConfig().seedTimeLimits.slice(),
      bg
    );

    this.diskSpaceService = new DiskSpaceService({
      url: this.transport.url,
      getConfig: () => bgStore.requireConfig(),
      getDownloadDir: () => bgStore.client.settings?.downloadDir,
      getFreeSpace: (path) => this.settingsService.getFreeSpace(path),
      notifier: bg,
    });
  }

  /** Set once another server took over: an answer still on its way is dropped */
  private retired = false;

  private versionPromise: Promise<void> | null = null;

  /**
   * Ensure the daemon's rpc-version is known before version-dependent calls.
   * Covers MV3 service-worker wake-ups where the alarm fires updateTorrents
   * before any session-get has resolved. Self-heals: on failure the next poll
   * retries, and the current cycle proceeds ungated (rpcVersion 0).
   */
  private ensureVersion(): Promise<void> {
    if (this.transport.rpcVersion > 0) return Promise.resolve();
    if (!this.versionPromise) {
      this.versionPromise = this.settingsService.updateSettings().catch(() => {
        this.versionPromise = null;
      });
    }
    return this.versionPromise;
  }

  private refreshPromise: Promise<void> | null = null;

  /**
   * Re-read the session after a daemon restart. One at a time: a restart is
   * met by every request in flight, each of them refreshing the token. Not
   * awaited by anyone, so a failure is only logged; the next restart or a
   * settings refresh tries again.
   */
  private refreshVersion(): void {
    if (this.refreshPromise) return;
    this.refreshPromise = this.settingsService
      .updateSettings()
      .catch((err) => {
        logger.error('refreshVersion: session-get after a daemon restart failed', err);
      })
      .finally(() => {
        this.refreshPromise = null;
      });
  }

  // Torrent operations
  updateTorrents(force?: boolean): Promise<TransmissionResponse> {
    return this.ensureVersion()
      .then(() => this.torrentService.updateTorrents(force))
      .then((response) => {
        // After a poll that reached the daemon, and not awaited: the rules
        // must never slow the list down or make a good poll look failed
        this.seedTimeLimitService.check().catch((err) => {
          logger.error('Seed time limit check failed', err);
        });
        this.diskSpaceService.check().catch((err) => {
          logger.error('Disk space check failed', err);
        });
        return response;
      });
  }
  getSeedTimeTrackers(): Promise<string[]> {
    return this.seedTimeLimitService.getTrackerHosts();
  }
  previewSeedTimeRule(rule: SeedTimeRule): Promise<number> {
    return this.seedTimeLimitService.preview(rule);
  }
  start(ids: TorrentId[]): Promise<TransmissionResponse> {
    return this.torrentService.start(ids);
  }
  forcestart(ids: TorrentId[]): Promise<TransmissionResponse> {
    return this.torrentService.forcestart(ids);
  }
  stop(ids: TorrentId[]): Promise<TransmissionResponse> {
    return this.torrentService.stop(ids);
  }
  recheck(ids: TorrentId[]): Promise<TransmissionResponse> {
    return this.torrentService.recheck(ids);
  }
  removetorrent(ids: TorrentId[]): Promise<TransmissionResponse> {
    return this.torrentService.removetorrent(ids);
  }
  removedatatorrent(ids: TorrentId[]): Promise<TransmissionResponse> {
    return this.torrentService.removedatatorrent(ids);
  }
  rename(ids: TorrentId[], path: string, name: string): Promise<TransmissionResponse> {
    return this.torrentService.rename(ids, path, name);
  }
  torrentSetLocation(ids: TorrentId[], location: string): Promise<TransmissionResponse> {
    return this.torrentService.torrentSetLocation(ids, location);
  }
  setLabels(ids: TorrentId[], labels: string[]): Promise<TransmissionResponse> {
    return this.torrentService.setLabels(ids, labels);
  }
  setTorrentLimits(ids: TorrentId[], limits: TorrentLimits): Promise<TransmissionResponse> {
    return this.torrentService.setTorrentLimits(ids, limits);
  }
  setBandwidthPriority(ids: TorrentId[], priority: number): Promise<TransmissionResponse> {
    return this.torrentService.setBandwidthPriority(ids, priority);
  }
  setSequentialDownload(ids: TorrentId[], enabled: boolean): Promise<TransmissionResponse> {
    return this.torrentService.setSequentialDownload(ids, enabled);
  }
  reannounce(ids: TorrentId[]): Promise<TransmissionResponse> {
    return this.torrentService.reannounce(ids);
  }
  queueTop(ids: TorrentId[]): Promise<TransmissionResponse> {
    return this.torrentService.queueTop(ids);
  }
  queueUp(ids: TorrentId[]): Promise<TransmissionResponse> {
    return this.torrentService.queueUp(ids);
  }
  queueDown(ids: TorrentId[]): Promise<TransmissionResponse> {
    return this.torrentService.queueDown(ids);
  }
  queueBottom(ids: TorrentId[]): Promise<TransmissionResponse> {
    return this.torrentService.queueBottom(ids);
  }
  sendFiles(
    urls: string[],
    directory?: string,
    options?: TorrentAddOptions
  ): Promise<TransmissionResponse> {
    return this.torrentService.sendFiles(urls, directory, options);
  }
  putTorrent(
    data: { blob?: Blob; url?: string },
    directory?: string,
    options?: TorrentAddOptions
  ): Promise<void> {
    return this.torrentService.putTorrent(data, directory, options);
  }
  getPeers(id: TorrentId): Promise<PeerData[]> {
    return this.torrentService.getPeers(id);
  }
  getTorrentDetails(id: TorrentId): Promise<TorrentDetailData> {
    return this.torrentService.getTorrentDetails(id);
  }
  setTrackerList(ids: TorrentId[], trackerList: string): Promise<TransmissionResponse> {
    return this.torrentService.setTrackerList(ids, trackerList);
  }
  setSeedLimits(
    ids: TorrentId[],
    seedRatioMode: number,
    seedRatioLimit: number,
    seedIdleMode: number,
    seedIdleLimit: number
  ): Promise<TransmissionResponse> {
    return this.torrentService.setSeedLimits(
      ids,
      seedRatioMode,
      seedRatioLimit,
      seedIdleMode,
      seedIdleLimit
    );
  }

  // Per-torrent limits (torrent-set)
  setTorrentGroup(ids: TorrentId[], group: string): Promise<TransmissionResponse> {
    return this.torrentService.setGroup(ids, group);
  }

  // File operations
  getFileList(id: TorrentId): Promise<NormalizedFile[]> {
    return this.fileService.getFileList(id);
  }
  getFileStates(id: TorrentId): Promise<FileStates> {
    return this.fileService.getFileStates(id);
  }
  setPriority(id: TorrentId, level: number, idxs: number[]): Promise<unknown[]> {
    return this.fileService.setPriority(id, level, idxs);
  }
  setWanted(id: TorrentId, wanted: boolean, idxs: number[]): Promise<unknown[]> {
    return this.fileService.setWanted(id, wanted, idxs);
  }

  // Settings operations
  updateSettings(): Promise<void> {
    const reading = this.settingsService.updateSettings();
    // Until the version is known, a poll waits on this very read instead of
    // sending a second one (ensureVersion)
    if (this.transport.rpcVersion <= 0 && !this.versionPromise) {
      this.versionPromise = reading.catch(() => {
        this.versionPromise = null;
      });
    }
    return reading;
  }
  getFreeSpace(path: string): Promise<{ path: string; sizeBytes: number; totalSize?: number }> {
    return this.settingsService.getFreeSpace(path);
  }
  getGroups(names?: string[]): Promise<NormalizedBandwidthGroup[]> {
    return this.settingsService.getGroups(names);
  }
  setSessionGroup(
    name: string,
    options: {
      honorsSessionLimits?: boolean;
      speedLimitDown?: number;
      speedLimitDownEnabled?: boolean;
      speedLimitUp?: number;
      speedLimitUpEnabled?: boolean;
    }
  ): Promise<void> {
    return this.settingsService.setGroup(name, options);
  }
  /** Uniform session settings, dispatched from the descriptor table */
  applySetting = (name: string, value: boolean | number | string): Promise<void> =>
    this.settingsService.applySetting(name, value);

  blocklistUpdate(): Promise<{ blocklistSize: number }> {
    return this.settingsService.blocklistUpdate();
  }
  // v4.0.0+ session-set methods
  portTest(ipProtocol?: 'ipv4' | 'ipv6'): Promise<boolean> {
    return this.settingsService.portTest(ipProtocol);
  }

  /** Called when another server takes over */
  destroy(): void {
    this.retired = true;
  }
}

export default TransmissionClient;
