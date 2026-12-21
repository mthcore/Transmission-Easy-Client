import type { Instance } from 'mobx-state-tree';
import { flow, getRoot, isAlive, types, cast } from 'mobx-state-tree';
import getLogger from '../tools/getLogger';
import ListSelectStore from './ListSelectStore';
import type { FileData, IFileStore } from './FileStore';
import FileStore from './FileStore';
import type { FileStates } from '../bg/FileService';
import hasSameValues from '../tools/hasSameValues';
import type { ITorrentStore } from './TorrentStore';
import { formatBytes } from '../tools/format';
import { createColumnSorter, fileColumnMap } from '../tools/sortByColumn';
import searchNormalize from '../tools/searchNormalize';
import type { FileFolder, FileRow } from '../tools/fileTree';
import { buildFileTree, fileTreeRows } from '../tools/fileTree';

const logger = getLogger('FileListStore');

/** How long the names are kept: another program may rename a file meanwhile */
const NAMES_MAX_AGE = 60_000;

const sortFiles = createColumnSorter(fileColumnMap);

const FileListStore = types
  .compose(
    'FileListStore',
    ListSelectStore,
    types.model({
      id: types.identifierNumber,
      /** Hash of the torrent at open; numeric ids are session scoped. */
      hashString: types.maybe(types.string),
      removeSelectOnHide: types.optional(types.boolean, false),
      state: types.optional(types.enumeration(['idle', 'pending', 'done', 'error']), 'idle'),
      files: types.array(FileStore),
      directory: types.optional(types.string, ''),
      isLoading: types.optional(types.boolean, true),
      /** Free-text filter on the path of the files */
      nameQuery: types.optional(types.string, ''),
      closedFolders: types.array(types.string),
      /**
       * The same during a search, which starts with everything open: a folder
       * closed earlier would hide what was just found in it
       */
      closedInSearch: types.array(types.string),
      selectedIds: types.array(types.string),
    })
  )
  .volatile(() => ({
    /** When the whole list was last received; 0 asks for it again */
    namesAt: 0,
  }))
  .actions((self) => {
    return {
      fetchFiles: flow(function* () {
        if (self.state === 'pending') {
          // What is on its way may be older than what one wants to see
          self.namesAt = 0;
          return;
        }
        self.state = 'pending';
        self.namesAt = Date.now();
        try {
          const rootStore = getRoot<{
            client: {
              getTorrentFiles: (id: number) => Promise<FileData[]>;
            };
          }>(self);
          const _files: FileData[] = yield rootStore.client.getTorrentFiles(self.id);
          const { dir, files } = setFilesShortName(_files);
          if (isAlive(self)) {
            self.directory = dir;
            // Refreshed every second: a file that did not move keeps its row
            const known = self.files.slice();
            self.files = cast(
              files.map((file, i) => (known[i] && hasSameValues(known[i], file) ? known[i] : file))
            );
            self.isLoading = false;
            self.state = 'done';
          }
        } catch (err) {
          logger.error('fetchFiles error', err);
          if (isAlive(self)) {
            self.state = 'error';
            self.namesAt = 0;
          }
        }
      }),
    };
  })
  .actions((self) => {
    return {
      /** The refresh of every second: what moved, without the names */
      refreshFiles: flow(function* () {
        if (self.state === 'pending') return;
        if (Date.now() - self.namesAt >= NAMES_MAX_AGE) {
          yield self.fetchFiles();
          return;
        }
        self.state = 'pending';
        try {
          const rootStore = getRoot<{
            client: { getTorrentFileStates: (id: number) => Promise<FileStates> };
          }>(self);
          const states: FileStates = yield rootStore.client.getTorrentFileStates(self.id);
          if (!isAlive(self)) return;
          self.state = 'done';
          // Not the files that are listed: a magnet has just received its own
          if (states.downloaded.length !== self.files.length) {
            yield self.fetchFiles();
            return;
          }
          self.files.slice().forEach((file, i) => {
            const downloaded = states.downloaded[i];
            const priority = states.priority[i];
            const wanted = states.wanted[i];
            if (
              file.downloaded === downloaded &&
              file.priority === priority &&
              file.wanted === wanted
            ) {
              return;
            }
            const { name, shortName, size } = file;
            self.files[i] = cast({ name, shortName, size, downloaded, priority, wanted });
          });
        } catch (err) {
          logger.error('refreshFiles error', err);
          if (isAlive(self)) {
            self.state = 'error';
          }
        }
      }),
      setNameQuery(value: string) {
        self.nameQuery = value;
        self.closedInSearch = cast([]);
      },
      toggleFolder(path: string) {
        const closed = self.nameQuery ? self.closedInSearch : self.closedFolders;
        if (!closed.remove(path)) closed.push(path);
      },
      setRemoveSelectOnHide(value: boolean) {
        self.removeSelectOnHide = value;
      },
    };
  })
  .views((self) => {
    return {
      get torrent(): ITorrentStore | undefined {
        const { client } = getRoot<{ client?: { torrents: Map<number, ITorrentStore> } }>(self);
        const torrent = client?.torrents.get(self.id);
        // After a daemon restart the id can belong to a DIFFERENT torrent. The
        // list then showed that one's files under the old selection, and
        // priority / wanted changes landed on it. Treat it as gone, which
        // closes the list.
        if (torrent && self.hashString && torrent.hashString !== self.hashString) {
          return undefined;
        }
        return torrent;
      },
      get filteredFiles(): IFileStore[] {
        if (!self.nameQuery) return self.files.slice();
        // Diacritic-insensitive like the torrent search, so 'reglement' finds
        // 'règlement'. The folder that holds everything is not searched: it is
        // not listed, and its name would match every file at once.
        const query = searchNormalize(self.nameQuery);
        return self.files.filter((file) => searchNormalize(file.shortName).includes(query));
      },
      get tree(): FileFolder {
        const rootStore = getRoot<{
          config: {
            filesSort: { by: string; direction: 1 | -1 };
          };
        }>(self);
        const { by, direction } = rootStore.config.filesSort;
        return buildFileTree(
          this.filteredFiles,
          <T>(items: T[]) =>
            sortFiles(items as { [key: string]: unknown }[], by, direction) as unknown as T[]
        );
      },
      get rows(): FileRow[] {
        const closed = new Set<string>(self.nameQuery ? self.closedInSearch : self.closedFolders);
        return fileTreeRows(this.tree, (path) => closed.has(path));
      },
      /** In the order they are listed, those of closed folders included */
      get sortedFiles(): IFileStore[] {
        return this.tree.files;
      },
      get _sortedIds(): string[] {
        return this.sortedFiles.map((file) => file.name);
      },
      /** Positions in `files`, which is what torrent-set addresses */
      get _fileIndexes(): Map<string, number> {
        return new Map(self.files.map((file, index) => [file.name, index]));
      },
      getIndexes(names: readonly string[]): number[] {
        const indexes: number[] = [];
        for (const name of names) {
          const index = this._fileIndexes.get(name);
          if (index !== undefined) indexes.push(index);
        }
        return indexes;
      },
      /**
       * Every file the search leaves in the list, for actions that apply to all
       * of them rather than to the selection.
       */
      get visibleIndexes(): number[] {
        return this.getIndexes(this._sortedIds);
      },
      isSelectedFile(name: string): boolean {
        return (self._selectedIdsSet as unknown as Set<string>).has(name);
      },
      get selectedFiles(): IFileStore[] {
        return this.sortedFiles.filter((file) => this.isSelectedFile(file.name));
      },
      get selectedIndexes(): number[] {
        return this.getIndexes(self.selectedIds);
      },
      get wantedSizeStr(): string {
        return formatBytes(
          self.files.reduce((sum, file) => (file.wanted ? sum + file.size : sum), 0)
        );
      },
      /** Full path of a listed folder, as the daemon names it */
      getFolderPath(folder: FileFolder): string {
        return self.directory ? `${self.directory}/${folder.path}` : folder.path;
      },
      get joinedDirectory(): string {
        const directory = this.torrent?.directory;
        if (directory) {
          if (self.directory) {
            const sep = /\//.test(directory) ? '/' : '\\';
            return directory + sep + self.directory;
          } else {
            return directory;
          }
        }
        return '';
      },
    };
  })
  .actions((self) => {
    return {
      /**
       * Selects what a row stands for, one file or all those of a folder.
       * Extending goes from the last file selected to the far end of the row, and
       * adds to the rest: what is ticked stays ticked.
       */
      selectFiles(names: string[], extend = false) {
        const current = self.selectedIds.slice() as unknown as string[];
        let added = names;
        if (extend && current.length) {
          const ids = self._sortedIds as unknown as string[];
          const from = ids.indexOf(current[current.length - 1]);
          const first = ids.indexOf(names[0]);
          const last = ids.indexOf(names[names.length - 1]);
          added = ids.slice(Math.min(from, first), Math.max(from, last) + 1);
        }
        self.selectedIds = cast(Array.from(new Set([...current, ...added])) as never);
      },
      deselectFiles(names: string[]) {
        const gone = new Set<unknown>(names);
        self.selectedIds = cast(self.selectedIds.filter((id) => !gone.has(id)) as never);
      },
      afterCreate() {
        self.startSortedIdsWatcher();
      },
      beforeDestroy() {
        self.stopSortedIdsWatcher();

        if (self.removeSelectOnHide) {
          const rootStore = getRoot<{
            torrentList: { removeSelectedId: (id: number) => void };
          }>(self);
          rootStore.torrentList.removeSelectedId(self.id);
        }
      },
    };
  });

function setFilesShortName(files: FileData[]): { dir: string; files: FileData[] } {
  let dir: string | null = null;
  let sep: string | null = null;
  const isEvery = files.every((file) => {
    const name = file.name;

    if (sep === null) {
      if (/\//.test(name)) {
        sep = '/';
      } else if (/\\/.test(name)) {
        sep = '\\';
      } else {
        return false;
      }
    }

    const pos = name.indexOf(sep);
    if (pos === -1) {
      return false;
    }

    if (dir === null) {
      dir = name.substring(0, pos);
    }

    return dir === name.substring(0, pos);
  });

  // Only report a directory when EVERY file lives under it — dir is captured
  // from the first file before the comparison can fail, so a mixed list would
  // otherwise display a folder that holds only part of the data
  if (dir === null || !isEvery) {
    dir = '';
  }

  const dirLength = dir.length;
  if (isEvery) {
    files.forEach((file) => {
      file.shortName = file.name.substring(dirLength + 1);
    });
  }

  return { dir, files };
}

export type IFileListStore = Instance<typeof FileListStore>;
export default FileListStore;
