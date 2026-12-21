import { types } from 'mobx-state-tree';
import { speedToStr, formatBytes } from '../tools/format';
import getEta from '../tools/getEta';
import translateTorrentError from '../tools/torrentError';
import { getLocale, getMessage } from '../tools/i18n';
import type { TorrentSnapshot } from '../types/stores';

/**
 * One torrent, as last reported by the daemon. It never changes: news of a
 * torrent replaces the whole object.
 *
 * A model with a field per property costs some 80 observable objects for each
 * torrent, in the background and again in the popup: 20 KB each, and most of
 * the time taken to open a long list. Nothing needs that detail, since a row
 * is drawn anew whichever of its figures moves.
 */
export class Torrent {
  readonly id: number;
  readonly statusCode: number;
  readonly errorCode: number;
  readonly errorString: string;
  readonly name: string;
  readonly size: number;
  readonly sizeWhenDone: number;
  readonly percentDone: number;
  readonly recheckProgress: number;
  readonly downloaded: number;
  readonly uploaded: number;
  readonly shared: number;
  readonly uploadSpeed: number;
  readonly downloadSpeed: number;
  readonly eta: number;
  readonly etaIdle: number;
  readonly activePeers: number;
  readonly peers: number;
  readonly activeSeeds: number;
  readonly seeds: number;
  readonly order: number | undefined;
  readonly addedTime: number;
  readonly completedTime: number;
  readonly activityDate: number;
  readonly startDate: number;
  readonly editDate: number;
  readonly directory: string | undefined;
  readonly magnetLink: string | undefined;
  readonly hashString: string | undefined;
  readonly isStalled: boolean;
  readonly isPrivate: boolean;
  readonly isFinished: boolean;
  readonly metadataPercentComplete: number;
  readonly peersConnected: number;
  readonly labels: readonly string[];
  readonly bandwidthPriority: number;
  readonly sequentialDownload: boolean | undefined;

  constructor(data: TorrentSnapshot) {
    this.id = data.id;
    this.statusCode = data.statusCode;
    this.errorCode = data.errorCode;
    this.errorString = data.errorString;
    this.name = data.name;
    this.size = data.size;
    this.sizeWhenDone = data.sizeWhenDone ?? 0;
    this.percentDone = data.percentDone;
    this.recheckProgress = data.recheckProgress;
    this.downloaded = data.downloaded;
    this.uploaded = data.uploaded;
    this.shared = data.shared;
    this.uploadSpeed = data.uploadSpeed;
    this.downloadSpeed = data.downloadSpeed;
    this.eta = data.eta;
    this.etaIdle = data.etaIdle ?? -1;
    this.activePeers = data.activePeers;
    this.peers = data.peers;
    this.activeSeeds = data.activeSeeds;
    this.seeds = data.seeds;
    this.order = data.order;
    this.addedTime = data.addedTime;
    this.completedTime = data.completedTime;
    this.activityDate = data.activityDate ?? 0;
    this.startDate = data.startDate ?? 0;
    this.editDate = data.editDate ?? 0;
    this.directory = data.directory;
    this.magnetLink = data.magnetLink;
    this.hashString = data.hashString;
    this.isStalled = data.isStalled ?? false;
    this.isPrivate = data.isPrivate ?? false;
    this.isFinished = data.isFinished ?? false;
    this.metadataPercentComplete = data.metadataPercentComplete ?? 1;
    this.peersConnected = data.peersConnected ?? 0;
    this.labels = data.labels ?? [];
    this.bandwidthPriority = data.bandwidthPriority ?? 0;
    this.sequentialDownload = data.sequentialDownload;
  }

  get remaining(): number {
    const base = this.sizeWhenDone > 0 ? this.sizeWhenDone : this.size;
    // Derive from percentDone, not from downloadedEver: that counter is
    // lifetime traffic, so a torrent seeded from existing data (0 bytes
    // downloaded) reported its whole size as remaining, and a re-download
    // reported 0 while still incomplete.
    const result = Math.round(base * (1 - this.percentDone));
    return result > 0 ? result : 0;
  }

  get remainingStr(): string {
    return formatBytes(this.remaining);
  }

  get haveStr(): string {
    const base = this.sizeWhenDone > 0 ? this.sizeWhenDone : this.size;
    return formatBytes(base - this.remaining);
  }

  get isCompleted(): boolean {
    return this.percentDone === 1;
  }

  get sizeStr(): string {
    return formatBytes(this.size);
  }

  get sizeWhenDoneStr(): string {
    if (this.sizeWhenDone > 0 && this.sizeWhenDone !== this.size) {
      return formatBytes(this.sizeWhenDone);
    }
    return formatBytes(this.size);
  }

  get progress(): number {
    // Gate on the status, not on recheckProgress being truthy: a recheck
    // sitting at exactly 0.0 must not show the stale percentDone (100%)
    const isChecking = this.statusCode === 2;
    return Math.trunc((isChecking ? this.recheckProgress : this.percentDone) * 1000);
  }

  get progressStr(): string {
    const progress = this.progress / 10;
    if (progress < 100) {
      return progress.toFixed(1) + '%';
    } else {
      return Math.round(progress) + '%';
    }
  }

  get recheckProgressStr(): string {
    // Cut, like the progress column: rounded, 99.96% would read 100.0%
    return (Math.trunc(this.recheckProgress * 1000) / 10).toFixed(1) + '%';
  }

  get uploadSpeedStr(): string {
    if (this.uploadSpeed === 0) {
      return '';
    } else {
      return speedToStr(this.uploadSpeed);
    }
  }

  get downloadSpeedStr(): string {
    if (this.downloadSpeed === 0) {
      return '';
    } else {
      return speedToStr(this.downloadSpeed);
    }
  }

  get etaStr(): string {
    return getEta(this.eta);
  }

  get etaIdleStr(): string {
    if (this.etaIdle < 0) return '';
    return getEta(this.etaIdle);
  }

  get uploadedStr(): string {
    return formatBytes(this.uploaded);
  }

  get sharedStr(): string {
    // -2 is Transmission's "infinite ratio" sentinel (uploaded with
    // nothing downloaded), which must not read as 0.00
    if (this.shared === -2) return '∞';
    return (this.shared / 1000).toFixed(2);
  }

  get downloadedStr(): string {
    return formatBytes(this.downloaded);
  }

  get addedTimeStr(): string {
    if (!this.addedTime) {
      return '-';
    } else {
      return new Date(this.addedTime * 1000).toLocaleString(getLocale());
    }
  }

  get completedTimeStr(): string {
    if (!this.completedTime) {
      return '-';
    } else {
      return new Date(this.completedTime * 1000).toLocaleString(getLocale());
    }
  }

  get activityDateStr(): string {
    if (!this.activityDate) {
      return '-';
    } else {
      return new Date(this.activityDate * 1000).toLocaleString(getLocale());
    }
  }

  get startDateStr(): string {
    if (!this.startDate) {
      return '-';
    } else {
      return new Date(this.startDate * 1000).toLocaleString(getLocale());
    }
  }

  get editDateStr(): string {
    if (!this.editDate) {
      return '-';
    } else {
      return new Date(this.editDate * 1000).toLocaleString(getLocale());
    }
  }

  get stateText(): string {
    // Metadata progress for magnets, but only while the torrent is
    // actually downloading: a stopped, queued or verify-waiting magnet
    // used to read "Downloading" although nothing was being fetched
    if (this.metadataPercentComplete < 1 && this.statusCode === 4) {
      const pct = (this.metadataPercentComplete * 100).toFixed(0);
      return `${getMessage('OV_FL_DOWNLOADING')} (${getMessage('DT_METADATA')} ${pct}%)`;
    }
    switch (this.statusCode) {
      case 0: {
        if (this.isFinished || this.percentDone === 1) {
          return getMessage('OV_FL_FINISHED');
        } else {
          return getMessage('OV_FL_STOPPED');
        }
      }
      case 1: {
        // Waiting for a verify slot, not for a download slot: both read
        // "Queued" and the user could not tell why nothing moved
        return getMessage('OV_FL_QUEUED_CHECK');
      }
      case 3: {
        return getMessage('OV_FL_QUEUED');
      }
      case 2: {
        return getMessage('OV_FL_CHECKED') + ' ' + this.recheckProgressStr;
      }
      case 4: {
        const label = getMessage('OV_FL_DOWNLOADING');
        return this.isStalled ? `${label} (${getMessage('OV_FL_STALLED')})` : label;
      }
      case 5: {
        return getMessage('OV_FL_QUEUED_SEED');
      }
      case 6: {
        const label = getMessage('OV_FL_SEEDING');
        return this.isStalled ? `${label} (${getMessage('OV_FL_STALLED')})` : label;
      }
      default: {
        return `Unknown (${this.statusCode})`;
      }
    }
  }

  get errorMessage(): string {
    // Code 1 is TR_STAT_TRACKER_WARNING: the torrent is healthy and a
    // tracker merely said something. Painting it with the red error icon
    // and an "Error:" prefix made it indistinguishable from a real
    // tracker/local error (codes 2/3).
    // The daemon writes errorString in English: known texts are shown in
    // the UI language, anything else as received
    if (this.errorCode === 1) {
      return translateTorrentError(this.errorString);
    }
    if (this.errorCode > 1) {
      let errorString = this.errorString;
      if (/^Error: /.test(errorString)) {
        errorString = errorString.substring(7);
      }
      errorString = translateTorrentError(errorString);
      if (errorString) {
        return getMessage('OV_FL_ERROR') + ': ' + errorString;
      }
      return getMessage('OV_FL_ERROR');
    }
    return '';
  }

  /** True only for real errors (2/3), not for a tracker warning (1) */
  get hasError(): boolean {
    return this.errorCode > 1;
  }

  get isStopped(): boolean {
    return this.statusCode === 0;
  }

  get isQueuedToCheckFiles(): boolean {
    return this.statusCode === 1;
  }

  get isChecking(): boolean {
    return this.statusCode === 2;
  }

  get isQueuedToDownload(): boolean {
    return this.statusCode === 3;
  }

  get isDownloading(): boolean {
    return this.statusCode === 4;
  }

  get isQueuedToSeed(): boolean {
    return this.statusCode === 5;
  }

  get isSeeding(): boolean {
    return this.statusCode === 6;
  }

  get actions(): string[] {
    const actions: string[] = [];

    if (!this.isChecking) {
      actions.push('recheck');
    }

    if (this.isStopped) {
      actions.push('start');
    } else {
      actions.push('stop');
    }

    if (
      this.isStopped ||
      this.isQueuedToCheckFiles ||
      this.isQueuedToDownload ||
      this.isQueuedToSeed
    ) {
      actions.push('forcestart');
    }

    return actions;
  }

  get isActive(): boolean {
    return !!(this.downloadSpeed || this.uploadSpeed);
  }

  get labelsStr(): string {
    return this.labels.join(', ');
  }

  get bandwidthPriorityStr(): string {
    switch (this.bandwidthPriority) {
      case -1:
        return getMessage('MF_LOW');
      case 1:
        return getMessage('MF_HIGH');
      default:
        return getMessage('MF_NORMAL');
    }
  }

  get hash(): string | null {
    if (this.hashString) return this.hashString.toUpperCase();
    if (!this.magnetLink) return null;
    const match = this.magnetLink.match(/urn:btih:([a-fA-F0-9]{40}|[a-zA-Z2-7]{32})/i);
    return match ? match[1].toUpperCase() : null;
  }
}

const TorrentStore = types.custom<TorrentSnapshot, Torrent>({
  name: 'TorrentStore',
  fromSnapshot: (data) => new Torrent(data),
  // It never changes and only its data are its own, so it is its own snapshot:
  // the updates kept for the pages hold no copy
  toSnapshot: (torrent) => torrent as unknown as TorrentSnapshot,
  isTargetType: (value) => value instanceof Torrent,
  getValidationMessage: (value) =>
    typeof value?.id === 'number' && typeof value.name === 'string'
      ? ''
      : 'a torrent needs an id and a name',
});

export type ITorrentStore = Torrent;
export default TorrentStore;
