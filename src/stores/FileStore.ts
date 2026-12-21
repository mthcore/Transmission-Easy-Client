import { types } from 'mobx-state-tree';
import { formatBytes } from '../tools/format';
import { fileProgress, fileProgressStr } from '../tools/fileProgress';
import type { FileSnapshot } from '../types/stores';

export type FileData = Omit<FileSnapshot, 'wanted'> & { wanted?: boolean };

/** One file of a torrent. It never changes: see Torrent, in TorrentStore */
export class TorrentFile {
  readonly name: string;
  readonly shortName: string;
  readonly size: number;
  readonly downloaded: number;
  readonly priority: number;
  /** Independent of priority: whether the daemon downloads this file */
  readonly wanted: boolean;

  constructor(data: FileData) {
    this.name = data.name;
    this.shortName = data.shortName;
    this.size = data.size;
    this.downloaded = data.downloaded;
    this.priority = data.priority;
    this.wanted = data.wanted ?? true;
  }

  get progress(): number {
    return fileProgress(this.downloaded, this.size);
  }

  get progressStr(): string {
    return fileProgressStr(this.progress);
  }

  get sizeStr(): string {
    return formatBytes(this.size);
  }

  get downloadedStr(): string {
    return formatBytes(this.downloaded);
  }

  /** What the priority column shows: 0 for a file that is not downloaded */
  get level(): number {
    return this.wanted ? this.priority : 0;
  }

  get nameParts(): string[] {
    return this.shortName.split(/[\\/]/);
  }
}

const FileStore = types.custom<FileData, TorrentFile>({
  name: 'FileStore',
  fromSnapshot: (data) => new TorrentFile(data),
  toSnapshot: (file) => file,
  isTargetType: (value) => value instanceof TorrentFile,
  getValidationMessage: (value) =>
    typeof value?.name === 'string' && typeof value.shortName === 'string'
      ? ''
      : 'a file needs a name',
});

export type IFileStore = TorrentFile;
export default FileStore;
