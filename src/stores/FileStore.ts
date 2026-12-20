import type { Instance } from 'mobx-state-tree';
import { getRoot, types } from 'mobx-state-tree';
import { formatBytes } from '../tools/format';
import { fileProgress, fileProgressStr } from '../tools/fileProgress';

const FileStore = types
  .model('FileStore', {
    name: types.identifier,
    shortName: types.string,
    size: types.number,
    downloaded: types.number,
    priority: types.number,
    /** Independent of priority: whether the daemon downloads this file */
    wanted: types.optional(types.boolean, true),
  })
  .views((self) => {
    let cachedNamePartsName: string | null = null;
    let cachedNameParts: string[] = [];

    return {
      get progress(): number {
        return fileProgress(self.downloaded, self.size);
      },
      get progressStr(): string {
        return fileProgressStr(this.progress);
      },
      get sizeStr(): string {
        return formatBytes(self.size);
      },
      get downloadedStr(): string {
        return formatBytes(self.downloaded);
      },
      /** What the priority column shows: 0 for a file that is not downloaded */
      get level(): number {
        return self.wanted ? self.priority : 0;
      },
      get selected(): boolean {
        const rootStore = getRoot<{
          fileList: { _selectedIdsSet: Set<string> };
        }>(self);
        return rootStore.fileList._selectedIdsSet.has(self.name);
      },
      get nameParts(): string[] {
        if (cachedNamePartsName !== self.shortName) {
          cachedNamePartsName = self.shortName;
          cachedNameParts = cachedNamePartsName.split(/[\\/]/);
        }
        return cachedNameParts;
      },
    };
  });

export type IFileStore = Instance<typeof FileStore>;
export default FileStore;
