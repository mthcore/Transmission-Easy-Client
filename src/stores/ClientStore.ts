import type { Instance } from 'mobx-state-tree';
import { getRoot, types, cast, type SnapshotIn } from 'mobx-state-tree';
import SpeedRollStore from './SpeedRollStore';
import { speedToStr, formatBytes } from '../tools/format';
import type { ITorrentStore } from './TorrentStore';
import TorrentStore from './TorrentStore';
import callApi from '../tools/callApi';
import { describeSetting } from '../protocol/settings';
import getLogger from '../tools/getLogger';
import { getRpcFeatures, type RpcFeatures } from '../tools/rpcCompat';
import type { PeerData, TorrentDetailData } from '../bg/TorrentService';
import type { NormalizedBandwidthGroup } from '../bg/SettingsService';
import type { SendFilesOptions } from '../types/messages';
import normalizeDirectory from '../tools/normalizeDirectory';
import { MAX_KNOWN_DIRECTORIES } from '../constants';
import { getMessage } from '../tools/i18n';

const logger = getLogger('ClientStore');

/** Transmission expresses speed limits in K = 1000 bytes/s (tr_speed_K) */
export const SPEED_LIMIT_UNIT = 1000;

interface TorrentSnapshot {
  id: number;
  [key: string]: unknown;
}

interface FileData {
  name: string;
  shortName: string;
  size: number;
  downloaded: number;
  priority: number;
}

const SettingsStore = types
  .model('SettingsStore', {
    downloadSpeedLimit: types.number,
    downloadSpeedLimitEnabled: types.boolean,
    uploadSpeedLimit: types.number,
    uploadSpeedLimitEnabled: types.boolean,
    altSpeedEnabled: types.boolean,
    altDownloadSpeedLimit: types.number,
    altUploadSpeedLimit: types.number,
    downloadDir: types.string,
    downloadDirFreeSpace: types.maybe(types.number),
    sessionDownloaded: types.maybe(types.number),
    sessionUploaded: types.maybe(types.number),
    blocklistEnabled: types.optional(types.boolean, false),
    blocklistUrl: types.optional(types.string, ''),
    blocklistSize: types.optional(types.number, 0),
    peerLimitGlobal: types.optional(types.number, 200),
    peerLimitPerTorrent: types.optional(types.number, 50),
    seedRatioLimit: types.optional(types.number, 2.0),
    seedRatioLimited: types.optional(types.boolean, false),
    idleSeedingLimit: types.optional(types.number, 30),
    idleSeedingLimitEnabled: types.optional(types.boolean, false),
    peerPort: types.optional(types.number, 51413),
    peerPortRandomOnStart: types.optional(types.boolean, false),
    portForwardingEnabled: types.optional(types.boolean, false),
    encryption: types.optional(types.string, 'preferred'),
    dhtEnabled: types.optional(types.boolean, true),
    pexEnabled: types.optional(types.boolean, true),
    lpdEnabled: types.optional(types.boolean, true),
    utpEnabled: types.optional(types.boolean, true),
    incompleteDirEnabled: types.optional(types.boolean, false),
    incompleteDir: types.optional(types.string, ''),
    renamePartialFiles: types.optional(types.boolean, true),
    downloadQueueEnabled: types.optional(types.boolean, true),
    downloadQueueSize: types.optional(types.number, 5),
    seedQueueEnabled: types.optional(types.boolean, false),
    seedQueueSize: types.optional(types.number, 10),
    queueStalledEnabled: types.optional(types.boolean, true),
    queueStalledMinutes: types.optional(types.number, 30),
    startAddedTorrents: types.optional(types.boolean, true),
    trashOriginalTorrentFiles: types.optional(types.boolean, false),
    altSpeedTimeEnabled: types.optional(types.boolean, false),
    altSpeedTimeBegin: types.optional(types.number, 540),
    altSpeedTimeEnd: types.optional(types.number, 1020),
    altSpeedTimeDay: types.optional(types.number, 127),
    scriptTorrentDoneEnabled: types.optional(types.boolean, false),
    scriptTorrentDoneFilename: types.optional(types.string, ''),
    scriptTorrentAddedEnabled: types.optional(types.boolean, false),
    scriptTorrentAddedFilename: types.optional(types.string, ''),
    scriptTorrentDoneSeedingEnabled: types.optional(types.boolean, false),
    scriptTorrentDoneSeedingFilename: types.optional(types.string, ''),
    defaultTrackers: types.maybe(types.string),
    sequentialDownloadDefault: types.optional(types.boolean, false),
    preferredTransports: types.maybe(types.string),
    rpcVersion: types.optional(types.number, 0),
    rpcVersionSemver: types.maybe(types.string),
    version: types.maybe(types.string),
  })
  .views((self) => {
    return {
      get features(): RpcFeatures {
        return getRpcFeatures(self.rpcVersion);
      },
      get daemonVersionStr(): string {
        if (!self.version) return '';
        const rpc = self.rpcVersion > 0 ? ` (RPC ${self.rpcVersion})` : '';
        return `Transmission ${self.version}${rpc}`;
      },
      // Transmission's speed unit is K = 1000 bytes (tr_speed_K), and the
      // formatter is base-10 too — multiplying by 1024 showed every limit
      // ~2.4% too high, so a 512 KB/s limit read as '524.29 kB/s'
      get downloadSpeedLimitStr(): string {
        return speedToStr(self.downloadSpeedLimit * SPEED_LIMIT_UNIT);
      },
      get uploadSpeedLimitStr(): string {
        return speedToStr(self.uploadSpeedLimit * SPEED_LIMIT_UNIT);
      },
      get altDownloadSpeedLimitStr(): string {
        return speedToStr(self.altDownloadSpeedLimit * SPEED_LIMIT_UNIT);
      },
      get altUploadSpeedLimitStr(): string {
        return speedToStr(self.altUploadSpeedLimit * SPEED_LIMIT_UNIT);
      },
      get hasDownloadDirFreeSpace(): boolean {
        return typeof self.downloadDirFreeSpace === 'number';
      },
    };
  });

export type ISettingsStore = Instance<typeof SettingsStore>;

const ClientStore = types
  .model('ClientStore', {
    torrents: types.map(TorrentStore),
    settings: types.maybe(SettingsStore),
    speedRoll: types.optional(SpeedRollStore, {}),
    lastErrorMessage: types.maybe(types.string),
  })
  .actions((self) => {
    return {
      removeTorrentByIds(ids: number[]) {
        ids.forEach((id) => {
          self.torrents.delete(String(id));
        });
      },
      sync(torrents: TorrentSnapshot[]) {
        const incomingIds = new Set<number>();

        torrents.forEach((torrent) => {
          const key = String(torrent.id);
          const existing = self.torrents.get(key);
          // Transmission ids are unique only within one daemon session: after
          // a restart the same id can designate a different torrent. Replace
          // the NODE rather than reconciling the new snapshot onto the old one,
          // so anything holding a reference to it (an open dialog, a pending
          // action) sees a dead node instead of silently retargeting.
          // Note this does not clear a stale selection: TorrentListStore keys
          // selectedIds by numeric id, which deleting the node leaves alone.
          if (
            existing &&
            torrent.hashString &&
            existing.hashString &&
            existing.hashString !== torrent.hashString
          ) {
            self.torrents.delete(key);
          }
          incomingIds.add(torrent.id);
          self.torrents.set(key, torrent as never);
        });

        const removedIds = (self as IClientStoreViews).torrentIds.filter(
          (id) => !incomingIds.has(id)
        );
        // Cast needed because TypeScript can't see actions defined in the same block
        (self as unknown as IClientStoreActions).removeTorrentByIds(removedIds);
      },
      syncChanges(torrents: TorrentSnapshot[]) {
        torrents.forEach((torrent) => {
          const key = String(torrent.id);
          const existing = self.torrents.get(key);
          // Same session-scoped-id hazard as sync(): this is the path taken by
          // almost every poll, including the first one after a daemon restart
          // that renumbered the ids.
          if (
            existing &&
            torrent.hashString &&
            existing.hashString &&
            existing.hashString !== torrent.hashString
          ) {
            self.torrents.delete(key);
          }
          self.torrents.set(key, torrent as never);
        });
      },
      setTorrents(torrents: Map<string, ITorrentStore>) {
        // MST cast issue - convert Map to plain object then cast
        const torrentsObj: Record<string, ITorrentStore> = {};
        torrents.forEach((torrent, key) => {
          torrentsObj[key] = torrent;
        });
        self.torrents = cast(torrentsObj);
      },
      // A snapshot, not an instance: what actually arrives is the daemon's
      // session-get after normalisation, and MST builds the node from it. The
      // instance type demanded every optional field be present, which the
      // caller cannot promise — an older daemon omits the session stats — so
      // the two disagreed and the cast at the wiring site settled it.
      setSettings(settings: SnapshotIn<typeof SettingsStore>) {
        self.settings = cast(settings);
      },
      setLastErrorMessage(message: string | undefined) {
        self.lastErrorMessage = message;
      },
    };
  })
  .views((self) => {
    return {
      get torrentIds(): number[] {
        const result: number[] = [];
        for (const torrent of self.torrents.values()) {
          result.push(torrent.id);
        }
        return result;
      },
      /** Not finished downloading — the completion-notification baseline */
      get incompleteTorrentIds(): number[] {
        const result: number[] = [];
        for (const torrent of self.torrents.values()) {
          if (!torrent.isCompleted) {
            result.push(torrent.id);
          }
        }
        return result;
      },
      /** Running (not stopped), which is what "active" means to the user */
      get activeTorrentIds(): number[] {
        const result: number[] = [];
        for (const torrent of self.torrents.values()) {
          if (torrent.statusCode !== 0) {
            result.push(torrent.id);
          }
        }
        return result;
      },
      get activeCount(): number {
        return this.activeTorrentIds.length;
      },
      /** Actually downloading right now (Transmission status 4) */
      get downloadingCount(): number {
        let count = 0;
        for (const torrent of self.torrents.values()) {
          if (torrent.statusCode === 4) count += 1;
        }
        return count;
      },
      /**
       * Destinations torrents already use, besides the daemon's default one:
       * the folders a user actually downloads into, even if never configured
       * here. The most used ones when there are too many, sorted for display.
       */
      get knownDirectories(): string[] {
        const defaultDir = self.settings?.downloadDir;
        const skip = defaultDir ? normalizeDirectory(defaultDir) : undefined;
        const counts = new Map<string, number>();
        for (const torrent of self.torrents.values()) {
          if (!torrent.directory) continue;
          const directory = normalizeDirectory(torrent.directory);
          if (directory === skip) continue;
          counts.set(directory, (counts.get(directory) ?? 0) + 1);
        }
        return Array.from(counts)
          .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
          .slice(0, MAX_KNOWN_DIRECTORIES)
          .map(([directory]) => directory)
          .sort((a, b) => a.localeCompare(b));
      },
      get pausedCount(): number {
        let count = 0;
        for (const torrent of self.torrents.values()) {
          if (torrent.statusCode === 0) count += 1;
        }
        return count;
      },
      get currentSpeed(): { downloadSpeed: number; uploadSpeed: number } {
        let downloadSpeed = 0;
        let uploadSpeed = 0;
        for (const torrent of self.torrents.values()) {
          downloadSpeed += torrent.downloadSpeed;
          uploadSpeed += torrent.uploadSpeed;
        }
        return { downloadSpeed, uploadSpeed };
      },
      get currentSpeedStr(): { downloadSpeedStr: string; uploadSpeedStr: string } {
        const { downloadSpeed, uploadSpeed } = this.currentSpeed;
        return {
          downloadSpeedStr: speedToStr(downloadSpeed),
          uploadSpeedStr: speedToStr(uploadSpeed),
        };
      },
      get sessionTotals(): { downloaded: number; uploaded: number } {
        // The daemon's own session counters when available; summing per-torrent
        // lifetime totals reports all-time bytes and drops when a torrent is
        // removed, which is not what "session" means
        const settings = self.settings;
        if (
          settings &&
          typeof settings.sessionDownloaded === 'number' &&
          typeof settings.sessionUploaded === 'number'
        ) {
          return { downloaded: settings.sessionDownloaded, uploaded: settings.sessionUploaded };
        }
        let downloaded = 0;
        let uploaded = 0;
        for (const torrent of self.torrents.values()) {
          downloaded += torrent.downloaded;
          uploaded += torrent.uploaded;
        }
        return { downloaded, uploaded };
      },
      get sessionTotalsStr(): { downloadedStr: string; uploadedStr: string } {
        const { downloaded, uploaded } = this.sessionTotals;
        return {
          downloadedStr: formatBytes(downloaded),
          uploadedStr: formatBytes(uploaded),
        };
      },
      get torrentCountsStr(): string {
        const total = self.torrents.size;
        if (total === 0) return '';
        // "active"/"paused" are about the run state, not about completion
        return getMessage('sessionStats', [String(this.activeCount), String(this.pausedCount)]);
      },
    };
  })
  .actions((self) => {
    const exceptionLog = (): [(result: unknown) => unknown, (err: Error) => never] => {
      return [
        (result) => {
          self.setLastErrorMessage(undefined);
          return result;
        },
        (err) => {
          logger.error('exceptionLog', err);
          self.setLastErrorMessage(`${err.name}: ${err.message || 'Unknown error'}`);
          throw err;
        },
      ];
    };

    const thenSyncClient = (result: unknown) => {
      return (self as IClientStoreViews).syncClient().then(() => result);
    };

    /**
     * A session setting, addressed by its action name. Which message field
     * carries the value is read from the protocol table rather than restated
     * here — the background dispatcher reads the same entry to build the
     * daemon payload, so the two cannot drift.
     */
    const createSetting =
      <T extends boolean | number | string>(action: string) =>
      (value: T): Promise<unknown> => {
        const setting = describeSetting(action);
        if (!setting) {
          return Promise.reject(new Error(`Unknown setting: ${action}`));
        }
        return callApi({ action, [setting.arg]: value })
          .then(...exceptionLog())
          .then(thenSyncClient);
      };

    // Every action leaves here addressed by hashString. Numeric ids are session
    // scoped, and the transport re-sends a request unchanged when the daemon
    // answers 409 — which is the daemon saying it restarted and may have handed
    // those ids to other torrents. For a second or so after a restart the list
    // on screen still carries the old ids, so a click in that window started,
    // stopped or re-prioritised a different torrent. Dialogs capture hashes when
    // they open (useCapturedTorrentIds); this covers everything else. An id
    // with no known torrent is passed through unchanged.
    const stableId = (id: number | string): number | string => {
      if (typeof id !== 'number') return id;
      return self.torrents.get(String(id))?.hashString || id;
    };
    const stableIds = (ids: (number | string)[]): (number | string)[] => ids.map(stableId);

    const createTorrentAction =
      (action: string, sync = true) =>
      (ids: (number | string)[]): Promise<unknown> => {
        const promise = callApi({ action, ids: stableIds(ids) }).then(...exceptionLog());
        return sync ? promise.then(thenSyncClient) : promise;
      };

    return {
      torrentsStart: createTorrentAction('start'),
      torrentsForceStart: createTorrentAction('forcestart'),
      torrentsStop: createTorrentAction('stop'),
      torrentsRecheck: createTorrentAction('recheck'),
      torrentsRemoveTorrent: createTorrentAction('removetorrent'),
      torrentsRemoveTorrentFiles: createTorrentAction('removedatatorrent'),
      torrentsQueueTop: createTorrentAction('queueTop'),
      torrentsQueueUp: createTorrentAction('queueUp'),
      torrentsQueueDown: createTorrentAction('queueDown'),
      torrentsQueueBottom: createTorrentAction('queueBottom'),
      filesSetPriority(id: number, fileIdxs: number[], level: number): Promise<unknown> {
        return callApi({ action: 'setPriority', level, id: stableId(id), fileIdxs }).then(
          ...exceptionLog()
        );
      },
      filesSetWanted(id: number, fileIdxs: number[], wanted: boolean): Promise<unknown> {
        return callApi({ action: 'setWanted', id: stableId(id), fileIdxs, wanted }).then(
          ...exceptionLog()
        );
      },
      setDownloadSpeedLimitEnabled: createSetting<boolean>('setDownloadSpeedLimitEnabled'),
      setDownloadSpeedLimit: createSetting<number>('setDownloadSpeedLimit'),
      setUploadSpeedLimitEnabled: createSetting<boolean>('setUploadSpeedLimitEnabled'),
      setUploadSpeedLimit: createSetting<number>('setUploadSpeedLimit'),
      setAltSpeedEnabled: createSetting<boolean>('setAltSpeedEnabled'),
      setAltDownloadSpeedLimit: createSetting<number>('setAltDownloadSpeedLimit'),
      setAltUploadSpeedLimit: createSetting<number>('setAltUploadSpeedLimit'),
      setBlocklistEnabled: createSetting<boolean>('setBlocklistEnabled'),
      setDefaultTrackers: createSetting<string>('setDefaultTrackers'),
      setBlocklistUrl: createSetting<string>('setBlocklistUrl'),
      setSeedRatioLimited: createSetting<boolean>('setSeedRatioLimited'),
      setIdleSeedingLimitEnabled: createSetting<boolean>('setIdleSeedingLimitEnabled'),
      setPeerPortRandomOnStart: createSetting<boolean>('setPeerPortRandomOnStart'),
      setPortForwardingEnabled: createSetting<boolean>('setPortForwardingEnabled'),
      setDhtEnabled: createSetting<boolean>('setDhtEnabled'),
      setPexEnabled: createSetting<boolean>('setPexEnabled'),
      setLpdEnabled: createSetting<boolean>('setLpdEnabled'),
      setPreferredTransports: createSetting<string>('setPreferredTransports'),
      setUtpEnabled: createSetting<boolean>('setUtpEnabled'),
      setIncompleteDirEnabled: createSetting<boolean>('setIncompleteDirEnabled'),
      setIncompleteDir: createSetting<string>('setIncompleteDir'),
      setRenamePartialFiles: createSetting<boolean>('setRenamePartialFiles'),
      setDownloadQueueEnabled: createSetting<boolean>('setDownloadQueueEnabled'),
      setDownloadQueueSize: createSetting<number>('setDownloadQueueSize'),
      setSeedQueueEnabled: createSetting<boolean>('setSeedQueueEnabled'),
      setSeedQueueSize: createSetting<number>('setSeedQueueSize'),
      setQueueStalledEnabled: createSetting<boolean>('setQueueStalledEnabled'),
      setQueueStalledMinutes: createSetting<number>('setQueueStalledMinutes'),
      setSequentialDownloadDefault: createSetting<boolean>('setSequentialDownloadDefault'),
      setStartAddedTorrents: createSetting<boolean>('setStartAddedTorrents'),
      setTrashOriginalTorrentFiles: createSetting<boolean>('setTrashOriginalTorrentFiles'),
      setAltSpeedTimeEnabled: createSetting<boolean>('setAltSpeedTimeEnabled'),
      setAltSpeedTimeBegin: createSetting<number>('setAltSpeedTimeBegin'),
      setAltSpeedTimeEnd: createSetting<number>('setAltSpeedTimeEnd'),
      setAltSpeedTimeDay: createSetting<number>('setAltSpeedTimeDay'),
      setScriptTorrentDoneEnabled: createSetting<boolean>('setScriptTorrentDoneEnabled'),
      setScriptTorrentDoneFilename: createSetting<string>('setScriptTorrentDoneFilename'),
      setScriptTorrentAddedEnabled: createSetting<boolean>('setScriptTorrentAddedEnabled'),
      setScriptTorrentAddedFilename: createSetting<string>('setScriptTorrentAddedFilename'),
      setScriptTorrentDoneSeedingEnabled: createSetting<boolean>(
        'setScriptTorrentDoneSeedingEnabled'
      ),
      setScriptTorrentDoneSeedingFilename: createSetting<string>(
        'setScriptTorrentDoneSeedingFilename'
      ),
      portTest(ipProtocol?: 'ipv4' | 'ipv6'): Promise<boolean> {
        return callApi<boolean>({ action: 'portTest', ipProtocol }).then(
          ...exceptionLog()
        ) as Promise<boolean>;
      },
      setPeerLimitGlobal: createSetting<number>('setPeerLimitGlobal'),
      setPeerLimitPerTorrent: createSetting<number>('setPeerLimitPerTorrent'),
      setSeedRatioLimit: createSetting<number>('setSeedRatioLimit'),
      setIdleSeedingLimit: createSetting<number>('setIdleSeedingLimit'),
      setPeerPort: createSetting<number>('setPeerPort'),
      setEncryption: createSetting<string>('setEncryption'),
      blocklistUpdate(): Promise<{ blocklistSize: number }> {
        return callApi<{ blocklistSize: number }>({ action: 'blocklistUpdate' })
          .then(...exceptionLog())
          .then(thenSyncClient) as Promise<{ blocklistSize: number }>;
      },
      getTorrentFiles(id: number): Promise<FileData[]> {
        return callApi<FileData[]>({ action: 'getFileList', id }).then(
          ...exceptionLog()
        ) as Promise<FileData[]>;
      },
      getPeers(id: number): Promise<PeerData[]> {
        return callApi<PeerData[]>({ action: 'getPeers', id }).then(...exceptionLog()) as Promise<
          PeerData[]
        >;
      },
      getTorrentDetails(id: number): Promise<TorrentDetailData> {
        return callApi<TorrentDetailData>({ action: 'getTorrentDetails', id }).then(
          ...exceptionLog()
        ) as Promise<TorrentDetailData>;
      },
      getGroups(names?: string[]): Promise<NormalizedBandwidthGroup[]> {
        return callApi<NormalizedBandwidthGroup[]>({ action: 'getGroups', names }).then(
          ...exceptionLog()
        ) as Promise<NormalizedBandwidthGroup[]>;
      },
      setSessionGroup(
        name: string,
        options: {
          honorsSessionLimits?: boolean;
          speedLimitDown?: number;
          speedLimitDownEnabled?: boolean;
          speedLimitUp?: number;
          speedLimitUpEnabled?: boolean;
        }
      ): Promise<unknown> {
        // No syncClient: group-set changes no torrent and no session setting the
        // mirror holds, so the caller re-reads the groups instead.
        return callApi({ action: 'setSessionGroup', name, options }).then(...exceptionLog());
      },
      setTorrentGroup(ids: (number | string)[], group: string): Promise<unknown> {
        return callApi({ action: 'setTorrentGroup', ids: stableIds(ids), group })
          .then(...exceptionLog())
          .then(thenSyncClient);
      },
      setTrackerList(ids: (number | string)[], trackerList: string): Promise<unknown> {
        return callApi({ action: 'setTrackerList', ids: stableIds(ids), trackerList })
          .then(...exceptionLog())
          .then(thenSyncClient);
      },
      setTorrentLimits(
        ids: (number | string)[],
        limits: {
          honorsSessionLimits: boolean;
          downloadLimited: boolean;
          downloadLimit: number;
          uploadLimited: boolean;
          uploadLimit: number;
          peerLimit: number;
        }
      ): Promise<unknown> {
        return callApi({ action: 'setTorrentLimits', ids: stableIds(ids), limits })
          .then(...exceptionLog())
          .then(thenSyncClient);
      },
      setSeedLimits(
        ids: (number | string)[],
        seedRatioMode: number,
        seedRatioLimit: number,
        seedIdleMode: number,
        seedIdleLimit: number
      ): Promise<unknown> {
        return callApi({
          action: 'setSeedLimits',
          ids: stableIds(ids),
          seedRatioMode,
          seedRatioLimit,
          seedIdleMode,
          seedIdleLimit,
        })
          .then(...exceptionLog())
          .then(thenSyncClient);
      },
      updateSettings(): Promise<unknown> {
        return callApi({ action: 'updateSettings' })
          .then(...exceptionLog())
          .then(thenSyncClient);
      },
      sendFiles(urls: string[], directory?: string, options?: SendFilesOptions): Promise<unknown> {
        return callApi({ action: 'sendFiles', urls, directory, options })
          .then(...exceptionLog())
          .then(thenSyncClient);
      },
      getFreeSpace(path: string): Promise<{ path: string; sizeBytes: number; totalSize?: number }> {
        return callApi<{ path: string; sizeBytes: number; totalSize?: number }>({
          action: 'getFreeSpace',
          path,
        }).then(...exceptionLog()) as Promise<{
          path: string;
          sizeBytes: number;
          totalSize?: number;
        }>;
      },
      reannounce(ids: (number | string)[]): Promise<unknown> {
        return callApi({ action: 'reannounce', ids: stableIds(ids) }).then(...exceptionLog());
      },
      rename(ids: (number | string)[], path: string, name: string): Promise<unknown> {
        return callApi({ action: 'rename', ids: stableIds(ids), path, name })
          .then(...exceptionLog())
          .then(thenSyncClient);
      },
      torrentSetLocation(ids: (number | string)[], location: string): Promise<unknown> {
        return callApi({ action: 'torrentSetLocation', ids: stableIds(ids), location })
          .then(...exceptionLog())
          .then(thenSyncClient);
      },
      setLabels(ids: (number | string)[], labels: string[]): Promise<unknown> {
        return callApi({ action: 'setLabels', ids: stableIds(ids), labels })
          .then(...exceptionLog())
          .then(thenSyncClient);
      },
      setBandwidthPriority(ids: (number | string)[], priority: number): Promise<unknown> {
        return callApi({ action: 'setBandwidthPriority', ids: stableIds(ids), priority })
          .then(...exceptionLog())
          .then(thenSyncClient);
      },
      setSequentialDownload(ids: number[], enabled: boolean): Promise<unknown> {
        return callApi({ action: 'setSequentialDownload', ids: stableIds(ids), enabled })
          .then(...exceptionLog())
          .then(thenSyncClient);
      },
      updateTorrentList(force?: boolean): Promise<unknown> {
        return callApi({ action: 'updateTorrentList', force })
          .then(...exceptionLog())
          .then(thenSyncClient);
      },
      syncClient(): Promise<unknown> {
        const rootStore = getRoot<{ syncClient: () => Promise<unknown> }>(self);
        return rootStore.syncClient().then(...exceptionLog());
      },
    };
  });

// Interface for actions that need to be referenced before they're visible to TypeScript
interface IClientStoreActions {
  removeTorrentByIds(ids: number[]): void;
}

interface IClientStoreViews extends Instance<typeof ClientStore> {
  torrentIds: number[];
  syncClient: () => Promise<unknown>;
}

export type IClientStore = Instance<typeof ClientStore>;
export default ClientStore;
