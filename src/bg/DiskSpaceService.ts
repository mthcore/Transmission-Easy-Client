import getLogger from '../tools/getLogger';
import { storageGet, storageRemove, storageSet } from '../tools/chromeStorage';
import { diskSpaceLevel, type DiskSpaceLevel, type DiskSpaceLimits } from '../tools/diskSpace';
import { DISK_SPACE_CHECK_INTERVAL } from '../constants';

const logger = getLogger('DiskSpace');

/**
 * The last warning given, so that the worker being restarted, every few
 * minutes, does not repeat it. '_' prefixed, so never part of a backup.
 */
const NOTIFIED_KEY = '_diskSpaceNotified';

/** How far above the limits the space must be for a new warning to be due */
const RECOVERY = 1.2;

interface Notified {
  url: string;
  path: string;
  level: DiskSpaceLevel;
}

export interface DiskSpaceWarning {
  level: DiskSpaceLevel;
  path: string;
  available: number;
  percent: number;
}

export interface DiskSpaceNotifier {
  diskSpaceNotify: (warning: DiskSpaceWarning) => void;
}

interface DiskSpaceOptions {
  /** Address of the server: each one has its own disk */
  url: string;
  getConfig: () => DiskSpaceLimits & { diskSpaceNotification: boolean };
  getDownloadDir: () => string | undefined;
  getFreeSpace: (path: string) => Promise<{ sizeBytes: number; totalSize?: number }>;
  notifier: DiskSpaceNotifier;
}

/**
 * Warns when the disk of the download folder runs out of space: once when it
 * gets low, once more when it is nearly full. It speaks again only after the
 * space has clearly come back, or a disk hovering around a limit would warn at
 * every check.
 *
 * Rides on the existing poll, like the seed time rules.
 */
class DiskSpaceService {
  private lastCheck = 0;
  private lastLimits = '';
  private running: Promise<void> | null = null;
  private forgotten = false;

  constructor(private options: DiskSpaceOptions) {}

  check(): Promise<void> {
    if (this.running) return this.running;
    const { diskSpaceNotification, diskLowPercent, diskCriticalPercent } = this.options.getConfig();
    if (!diskSpaceNotification) return this.forget();
    this.forgotten = false;

    const path = this.options.getDownloadDir();
    if (!path) return Promise.resolve();

    const limits = { diskLowPercent, diskCriticalPercent };
    // Limits or a folder just changed are applied now, not one interval later
    const signature = JSON.stringify([limits, path]);
    if (signature === this.lastLimits && Date.now() - this.lastCheck < DISK_SPACE_CHECK_INTERVAL) {
      return Promise.resolve();
    }
    this.lastCheck = Date.now();
    this.lastLimits = signature;
    this.running = this.compare(path, limits)
      .catch((err: unknown) => {
        // Tried again at the next poll, not one interval later
        this.lastCheck = 0;
        throw err;
      })
      .finally(() => {
        this.running = null;
      });
    return this.running;
  }

  /** Switched off: a warning is due again as soon as it is switched back on */
  private async forget(): Promise<void> {
    this.lastLimits = '';
    if (this.forgotten) return;
    this.forgotten = true;
    await storageRemove(NOTIFIED_KEY);
  }

  private async compare(path: string, limits: DiskSpaceLimits): Promise<void> {
    const { url, getFreeSpace, notifier } = this.options;
    const [{ sizeBytes, totalSize }, data] = await Promise.all([
      getFreeSpace(path),
      storageGet<Record<string, Notified | undefined>>(NOTIFIED_KEY),
    ]);
    if (!totalSize) return;

    const last = data[NOTIFIED_KEY];
    const notified = last?.url === url && last.path === path ? last.level : undefined;
    const percent = (sizeBytes / totalSize) * 100;
    const level = diskSpaceLevel(sizeBytes, totalSize, limits);

    if (!level) {
      const highest = Math.max(limits.diskLowPercent, limits.diskCriticalPercent);
      if (notified && percent >= highest * RECOVERY) await storageRemove(NOTIFIED_KEY);
      return;
    }
    if (notified === level || notified === 'critical') return;

    // Remembered first: failing to would mean a warning at every check
    await storageSet({ [NOTIFIED_KEY]: { url, path, level } satisfies Notified });
    logger.info(`Disk space ${level}: ${percent.toFixed(1)}% left`);
    notifier.diskSpaceNotify({ level, path, available: sizeBytes, percent });
  }
}

export default DiskSpaceService;
