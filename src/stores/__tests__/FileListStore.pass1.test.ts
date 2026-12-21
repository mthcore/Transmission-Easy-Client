import { describe, it, expect, afterEach, vi } from 'vitest';
import type { Instance } from 'mobx-state-tree';
import { types, destroy } from 'mobx-state-tree';
import FileListStore from '../FileListStore';

/**
 * What the daemon sends is a flat list of full paths. The folder they all
 * share, if any, is taken off and shown in the footer; the rest makes the
 * tree. Single-file torrents and torrents whose files share no folder are the
 * cases where there is nothing to take off.
 */

interface FileData {
  name: string;
  shortName: string;
  size: number;
  downloaded: number;
  priority: number;
  wanted?: boolean;
}

const getTorrentFiles = vi.fn<(id: number) => Promise<FileData[]>>();

const Root = types
  .model('Root', {
    config: types.optional(
      types.model({
        filesSort: types.optional(types.model({ by: types.string, direction: types.number }), {
          by: 'name',
          direction: 1,
        }),
      }),
      {}
    ),
    fileList: types.maybe(FileListStore),
  })
  // What fetchFiles reads off the root
  .volatile(() => ({ client: { getTorrentFiles } }));

let root: Instance<typeof Root> | null = null;
afterEach(() => {
  if (root) destroy(root);
  root = null;
  getTorrentFiles.mockReset();
});

const file = (name: string, size = 100, downloaded = 0): FileData => ({
  name,
  shortName: name,
  size,
  downloaded,
  priority: 2,
  wanted: true,
});

async function load(files: FileData[]) {
  getTorrentFiles.mockResolvedValue(files);
  root = Root.create({ fileList: { id: 1 } });
  await root.fileList!.fetchFiles();
  return root.fileList!;
}

const drawn = (list: Instance<typeof FileListStore>) =>
  list.rows.map(
    (row) =>
      '  '.repeat(row.depth) +
      (row.folder ? `${row.folder.name}/` : row.file.nameParts.slice(-1)[0])
  );

describe('FileListStore — the folder every file shares', () => {
  it('a single-file torrent has no folder and one row', async () => {
    const list = await load([file('movie.mkv')]);
    expect(list.directory).toBe('');
    expect(drawn(list)).toEqual(['movie.mkv']);
    expect(list.state).toBe('done');
    expect(list.isLoading).toBe(false);
  });

  it('a single file inside a folder shows the folder in the footer only', async () => {
    const list = await load([file('Album/track.flac')]);
    expect(list.directory).toBe('Album');
    expect(drawn(list)).toEqual(['track.flac']);
  });

  it('files under one folder are listed without it', async () => {
    const list = await load([
      file('Show/S1/e1.mkv'),
      file('Show/S1/e2.mkv'),
      file('Show/notes.txt'),
    ]);
    expect(list.directory).toBe('Show');
    expect(drawn(list)).toEqual(['S1/', '  e1.mkv', '  e2.mkv', 'notes.txt']);
  });

  it('files that share no folder keep their full paths', async () => {
    const list = await load([file('a/x.txt'), file('b/y.txt')]);
    expect(list.directory).toBe('');
    expect(drawn(list)).toEqual(['a/', '  x.txt', 'b/', '  y.txt']);
  });

  it('a file at the top next to a folder keeps the list unprefixed', async () => {
    const list = await load([file('Folder/a.txt'), file('b.txt')]);
    expect(list.directory).toBe('');
    expect(drawn(list)).toEqual(['Folder/', '  a.txt', 'b.txt']);
  });

  it('a folder whose name only starts like the shared one is not taken for it', async () => {
    const list = await load([file('Show/a.mkv'), file('Show extras/b.mkv')]);
    expect(list.directory).toBe('');
    expect(drawn(list)).toEqual(['Show/', '  a.mkv', 'Show extras/', '  b.mkv']);
  });

  it('a torrent without metadata yet has no files and no folder', async () => {
    const list = await load([]);
    expect(list.directory).toBe('');
    expect(list.rows).toEqual([]);
  });

  it('a folder adds up what it holds and its progress is cut, not rounded', async () => {
    const list = await load([
      file('D/a', 1000, 1000),
      file('D/sub/b', 1000, 999),
      file('D/sub/c', 1000, 1000),
    ]);
    const sub = list.tree.folders[0];
    expect(sub.size).toBe(2000);
    expect(sub.downloaded).toBe(1999);
    expect(sub.progressStr).toBe('99.9%');
  });

  it('the full folder path of a row is the one the daemon knows', async () => {
    const list = await load([file('Show/S1/e1.mkv'), file('Show/S2/e1.mkv')]);
    expect(list.getFolderPath(list.tree.folders[1])).toBe('Show/S2');
  });

  it('two files named alike in different folders stay apart in the selection', async () => {
    const list = await load([file('Show/S1/e1.mkv'), file('Show/S2/e1.mkv')]);
    list.selectFiles(['Show/S2/e1.mkv']);
    expect(list.selectedIndexes).toEqual([1]);
  });
});

describe('FileListStore — fetching', () => {
  it('a failed fetch leaves the list in error, and a later one recovers', async () => {
    getTorrentFiles.mockRejectedValueOnce(new Error('down'));
    root = Root.create({ fileList: { id: 1 } });
    await root.fileList!.fetchFiles();
    expect(root.fileList!.state).toBe('error');

    getTorrentFiles.mockResolvedValueOnce([file('a.txt')]);
    await root.fileList!.fetchFiles();
    expect(root.fileList!.state).toBe('done');
    expect(root.fileList!.files).toHaveLength(1);
  });

  it('a fetch still running is not started twice', async () => {
    let finish: (files: FileData[]) => void = () => undefined;
    getTorrentFiles.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    root = Root.create({ fileList: { id: 1 } });

    const first = root.fileList!.fetchFiles();
    void root.fileList!.fetchFiles();
    finish([file('a.txt')]);
    await first;

    expect(getTorrentFiles).toHaveBeenCalledTimes(1);
  });

  it('a list closed while its fetch runs is left alone', async () => {
    let finish: (files: FileData[]) => void = () => undefined;
    getTorrentFiles.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    const Closable = Root.actions((self) => ({
      close() {
        self.fileList = undefined;
      },
    }));
    const tree = Closable.create({ fileList: { id: 1 } });

    const fetching = tree.fileList!.fetchFiles();
    tree.close();
    finish([file('a.txt')]);

    await expect(fetching).resolves.toBeUndefined();
    destroy(tree);
  });

  it('keeps the selection across a refresh of the same files', async () => {
    const list = await load([file('D/a'), file('D/b')]);
    list.selectFiles(['D/b']);

    getTorrentFiles.mockResolvedValue([file('D/a', 100, 50), file('D/b', 100, 60)]);
    await list.fetchFiles();

    expect(list.selectedIds.slice()).toEqual(['D/b']);
    expect(list.files[1].downloaded).toBe(60);
  });
});
