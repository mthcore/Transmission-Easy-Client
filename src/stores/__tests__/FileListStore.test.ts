import { describe, it, expect, afterEach } from 'vitest';
import type { Instance } from 'mobx-state-tree';
import { types, destroy } from 'mobx-state-tree';
import FileListStore from '../FileListStore';
import TorrentStore from '../TorrentStore';

/**
 * The daemon gives a flat list of paths; the folders are made from them, and
 * neither closing one nor searching may change which files an action reaches
 * without it being visible.
 */

const Root = types.model('R', {
  config: types.optional(
    types.model({
      filesSort: types.optional(types.model({ by: types.string, direction: types.number }), {
        by: 'name',
        direction: 1,
      }),
    }),
    {}
  ),
  fileList: types.optional(FileListStore, { id: 1 }),
});

let root: Instance<typeof Root> | null = null;
afterEach(() => {
  if (root) {
    destroy(root);
    root = null;
  }
});

function makeList(names: string[]) {
  root = Root.create({
    fileList: {
      id: 1,
      files: names.map((name) => ({
        name,
        shortName: name,
        size: 100,
        downloaded: 0,
        priority: 2,
      })),
    },
  });
  return root.fileList;
}

const FILES = [
  'Season 1/ep01.mkv',
  'Season 1/ep02.mkv',
  'Season 1/Subs/ep01.srt',
  'Season 2/ep01.mkv',
  'règlement.pdf',
];

const names = (list: { sortedFiles: { name: string }[] }) =>
  list.sortedFiles.map((file) => file.name);

/** The rows as they are read: 'Season 1/' for a folder, indented by depth */
const drawn = (list: Instance<typeof FileListStore>) =>
  list.rows.map((row) => {
    const label = row.folder ? `${row.folder.name}/` : row.file.nameParts.slice(-1)[0];
    return '  '.repeat(row.depth) + label;
  });

describe('FileListStore — folders', () => {
  it('lists the folders first, each followed by what it holds', () => {
    expect(drawn(makeList(FILES))).toEqual([
      'Season 1/',
      '  Subs/',
      '    ep01.srt',
      '  ep01.mkv',
      '  ep02.mkv',
      'Season 2/',
      '  ep01.mkv',
      'règlement.pdf',
    ]);
  });

  it('hides what a closed folder holds, and shows it again', () => {
    const list = makeList(FILES);
    list.toggleFolder('Season 1');
    expect(drawn(list)).toEqual(['Season 1/', 'Season 2/', '  ep01.mkv', 'règlement.pdf']);

    list.toggleFolder('Season 1');
    expect(drawn(list)).toHaveLength(8);
  });

  it('tells apart two folders of the same name', () => {
    const list = makeList(['A/Extras/1.mkv', 'B/Extras/2.mkv']);
    list.toggleFolder('A/Extras');
    expect(drawn(list)).toEqual(['A/', '  Extras/', 'B/', '  Extras/', '    2.mkv']);
  });

  it('adds up what a folder holds, however deep', () => {
    const list = makeList(FILES);
    const { folder } = list.rows[0];
    expect(folder).toMatchObject({ size: 300, downloaded: 0, progress: 0, level: 2 });
  });

  it('gives a folder no priority of its own when its files disagree', () => {
    root = Root.create({
      fileList: {
        id: 1,
        files: [
          { name: 'A/1', shortName: 'A/1', size: 1, downloaded: 1, priority: 2 },
          { name: 'A/2', shortName: 'A/2', size: 1, downloaded: 0, priority: 2, wanted: false },
        ],
      },
    });
    expect(root.fileList.rows[0].folder).toMatchObject({ level: null, progress: 50 });
    // The one that is not downloaded does not count
    expect(root.fileList.wantedSizeStr).toMatch(/^1\D/);
  });

  it('names a folder in full for the daemon', () => {
    const list = makeList(FILES);
    expect(list.getFolderPath(list.rows[1].folder!)).toBe('Season 1/Subs');
  });

  it('has no row at all for an empty list', () => {
    expect(makeList([]).rows).toEqual([]);
  });
});

describe('FileListStore — name search', () => {
  it('filters on any part of the path', () => {
    const list = makeList(FILES);
    list.setNameQuery('ep01');
    expect(drawn(list)).toEqual([
      'Season 1/',
      '  Subs/',
      '    ep01.srt',
      '  ep01.mkv',
      'Season 2/',
      '  ep01.mkv',
    ]);

    list.setNameQuery('season 2');
    expect(names(list)).toEqual(['Season 2/ep01.mkv']);
  });

  it('ignores case and diacritics, like the torrent search', () => {
    const list = makeList(FILES);
    list.setNameQuery('REGLEMENT');
    expect(names(list)).toEqual(['règlement.pdf']);
  });

  it('a query matching nothing yields an empty list rather than everything', () => {
    const list = makeList(FILES);
    list.setNameQuery('nothing-matches-this');
    expect(names(list)).toEqual([]);
    expect(list.visibleIndexes).toEqual([]);
  });

  it('shows what it finds in a folder that was closed, then closes it again', () => {
    const list = makeList(FILES);
    list.toggleFolder('Season 2');
    list.setNameQuery('season 2');
    expect(drawn(list)).toEqual(['Season 2/', '  ep01.mkv']);

    // It can still be closed there, for the time of that search
    list.toggleFolder('Season 2');
    expect(drawn(list)).toEqual(['Season 2/']);

    list.setNameQuery('');
    expect(drawn(list)).toContain('Season 2/');
    expect(drawn(list)).toHaveLength(7);
  });
});

describe('FileListStore — selection', () => {
  it('drops a selected file once the search hides it', () => {
    // So that a hidden file cannot be acted on by a later bulk action
    const list = makeList(FILES);
    list.selectFiles(['Season 2/ep01.mkv']);
    list.setNameQuery('season 1');
    list.syncSelectedIds();
    expect(list.selectedIds).toHaveLength(0);
  });

  it('keeps the files of a folder that is closed', () => {
    const list = makeList(FILES);
    list.selectFiles(['Season 2/ep01.mkv']);
    list.toggleFolder('Season 2');
    list.syncSelectedIds();
    expect(list.selectedIndexes).toEqual([3]);
  });

  it('adds to what is selected, once each, and takes away', () => {
    const list = makeList(FILES);
    list.selectFiles(['Season 1/ep01.mkv']);
    list.selectFiles(['Season 1/ep01.mkv', 'Season 1/ep02.mkv']);
    expect(list.selectedIndexes).toEqual([0, 1]);

    list.deselectFiles(['Season 1/ep01.mkv']);
    expect(list.selectedIndexes).toEqual([1]);
  });

  it('extends to the far end of a folder, whichever side it is on', () => {
    const list = makeList(FILES);
    const season1 = ['Season 1/Subs/ep01.srt', 'Season 1/ep01.mkv', 'Season 1/ep02.mkv'];
    list.selectFiles(['règlement.pdf']);
    list.selectFiles(season1, true);
    expect(list.isSelectedAll).toBe(true);

    list.resetSelectedIds();
    list.selectFiles(['Season 1/Subs/ep01.srt']);
    list.selectFiles(['Season 2/ep01.mkv'], true);
    expect(list.selectedIds).toEqual([...season1, 'Season 2/ep01.mkv']);
  });

  it('keeps the whole of a folder ticked when extending from it', () => {
    const list = makeList(FILES);
    list.selectFiles(['Season 1/Subs/ep01.srt', 'Season 1/ep01.mkv', 'Season 1/ep02.mkv']);
    list.selectFiles(['Season 2/ep01.mkv'], true);
    expect(list.selectedIds).toHaveLength(4);
  });
});

describe('FileListStore — the refresh of every second', () => {
  it('replaces only the files that moved', async () => {
    const report = (downloaded: number) => [
      { name: 'A/1', shortName: '', size: 100, downloaded, priority: 2, wanted: true },
      { name: 'A/2', shortName: '', size: 100, downloaded: 0, priority: 2, wanted: true },
    ];
    const answers = [report(10), report(20), report(20).slice(1)];
    const tree = types
      .model({
        config: types.frozen({ filesSort: { by: 'name', direction: 1 } }),
        fileList: types.optional(FileListStore, { id: 1 }),
      })
      .volatile(() => ({ client: { getTorrentFiles: async () => answers.shift() } }))
      .create({});
    const { fileList } = tree;

    await fileList.fetchFiles();
    const [moving, idle] = fileList.files;
    await fileList.fetchFiles();
    expect(fileList.files[0]).not.toBe(moving);
    expect(fileList.files[0].downloaded).toBe(20);
    expect(fileList.files[1]).toBe(idle);

    // A shorter list is not mixed with the one before it
    await fileList.fetchFiles();
    expect(fileList.files.map(({ name }) => name)).toEqual(['A/2']);
    destroy(tree);
  });
});

describe('FileListStore — positions sent to the daemon', () => {
  it('are those of the torrent, not those of the list', () => {
    const list = makeList(FILES);
    expect(list.visibleIndexes).toEqual([2, 0, 1, 3, 4]);

    list.setNameQuery('ep02');
    expect(list.visibleIndexes).toEqual([1]);
  });

  it('leave out a file that is gone', () => {
    expect(makeList(FILES).getIndexes(['gone', 'règlement.pdf'])).toEqual([4]);
  });
});

describe('FileListStore — the torrent it belongs to', () => {
  /**
   * Numeric ids are session scoped: after a daemon restart, id 1 can be a
   * different torrent. The list must then stop resolving it, so it closes
   * rather than sending priority / wanted changes to that other torrent.
   */
  const torrent = (hashString: string) => ({
    id: 1,
    hashString,
    statusCode: 4,
    errorCode: 0,
    errorString: '',
    name: 'Test',
    size: 1000,
    percentDone: 0.5,
    recheckProgress: 0,
    downloaded: 500,
    uploaded: 250,
    shared: 500,
    uploadSpeed: 0,
    downloadSpeed: 1024,
    eta: 100,
    activePeers: 2,
    peers: 5,
    activeSeeds: 1,
    seeds: 3,
    order: 1,
    addedTime: 1700000000,
    completedTime: 0,
    labels: [],
    bandwidthPriority: 0,
  });

  const WithTorrents = types
    .model('WithTorrents', {
      config: types.optional(
        types.model({
          filesSort: types.optional(types.model({ by: types.string, direction: types.number }), {
            by: 'name',
            direction: 1,
          }),
        }),
        {}
      ),
      client: types.model({ torrents: types.map(TorrentStore) }),
      fileList: types.maybe(FileListStore),
    })
    .actions((self) => ({
      replaceTorrent(hashString: string) {
        self.client.torrents.set('1', torrent(hashString));
      },
    }));

  it('resolves its torrent while the hash still matches', () => {
    const tree = WithTorrents.create({
      client: { torrents: { '1': torrent('aaa') } },
      fileList: { id: 1, hashString: 'aaa' },
    });
    expect(tree.fileList!.torrent?.hashString).toBe('aaa');
    destroy(tree);
  });

  it('stops resolving it once the id belongs to another torrent', () => {
    const tree = WithTorrents.create({
      client: { torrents: { '1': torrent('aaa') } },
      fileList: { id: 1, hashString: 'aaa' },
    });
    tree.replaceTorrent('OTHER');
    expect(tree.fileList!.torrent).toBeUndefined();
    destroy(tree);
  });
});
