import type { IFileStore } from '../stores/FileStore';
import { formatBytes } from './format';
import { fileProgress, fileProgressStr } from './fileProgress';

/** A folder of the torrent, with what it holds added up */
export interface FileFolder {
  /** From the top of the list, '/' between the folders */
  path: string;
  name: string;
  folders: FileFolder[];
  ownFiles: IFileStore[];
  /** Every file below it, in the order they are listed */
  files: IFileStore[];
  size: number;
  downloaded: number;
  progress: number;
  sizeStr: string;
  downloadedStr: string;
  progressStr: string;
  /** As FileStore.level, null when the files do not agree */
  level: number | null;
}

export type FileRow =
  | { file: IFileStore; folder?: undefined; depth: number }
  | { folder: FileFolder; file?: undefined; depth: number; isOpen: boolean };

type Sorter = <T>(items: T[]) => T[];

interface Branch {
  path: string;
  name: string;
  folders: Map<string, Branch>;
  files: IFileStore[];
}

const newBranch = (path: string, name: string): Branch => ({
  path,
  name,
  folders: new Map(),
  files: [],
});

function toFolder(branch: Branch, sort: Sorter): FileFolder {
  const folders = sort(Array.from(branch.folders.values(), (inner) => toFolder(inner, sort)));
  const ownFiles = sort(branch.files);
  const files = folders.flatMap((folder) => folder.files).concat(ownFiles);

  let size = 0;
  let downloaded = 0;
  for (const file of files) {
    size += file.size;
    downloaded += file.downloaded;
  }
  const progress = fileProgress(downloaded, size);

  return {
    path: branch.path,
    name: branch.name,
    folders,
    ownFiles,
    files,
    size,
    downloaded,
    progress,
    sizeStr: formatBytes(size),
    downloadedStr: formatBytes(downloaded),
    progressStr: fileProgressStr(progress),
    level: files.every((file) => file.level === files[0].level) ? (files[0]?.level ?? null) : null,
  };
}

/** The files put back in their folders; the result is the top of the list */
export function buildFileTree(files: IFileStore[], sort: Sorter): FileFolder {
  const root = newBranch('', '');
  for (const file of files) {
    let branch = root;
    for (const name of file.nameParts.slice(0, -1)) {
      let inner = branch.folders.get(name);
      if (!inner) {
        inner = newBranch(branch === root ? name : `${branch.path}/${name}`, name);
        branch.folders.set(name, inner);
      }
      branch = inner;
    }
    branch.files.push(file);
  }
  return toFolder(root, sort);
}

/** The rows to draw: folders first, then files, without what closed folders hold */
export function fileTreeRows(root: FileFolder, isClosed: (path: string) => boolean): FileRow[] {
  const rows: FileRow[] = [];
  const add = (folder: FileFolder, depth: number) => {
    for (const inner of folder.folders) {
      const isOpen = !isClosed(inner.path);
      rows.push({ folder: inner, depth, isOpen });
      if (isOpen) add(inner, depth + 1);
    }
    for (const file of folder.ownFiles) rows.push({ file, depth });
  };
  add(root, 0);
  return rows;
}
