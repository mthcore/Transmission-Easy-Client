import { describe, it, expect, afterEach } from 'vitest';
import type { Instance } from 'mobx-state-tree';
import { types, destroy, isAlive } from 'mobx-state-tree';
import TorrentStore from '../TorrentStore';
import TorrentListStore from '../TorrentListStore';

/**
 * The torrent list as the popup drives it: a selection that has to follow the
 * list when torrents leave it, and a sort whose direction and missing values
 * are read the same way by every column.
 */

const Root = types
  .model('Root', {
    config: types.optional(
      types.model({
        selectedLabel: types.optional(types.model({ label: types.string, custom: types.boolean }), {
          label: 'ALL',
          custom: true,
        }),
        hideSeedingTorrents: types.optional(types.boolean, false),
        hideFinishedTorrents: types.optional(types.boolean, false),
        searchQuery: types.optional(types.string, ''),
        torrentsSort: types.optional(types.model({ by: types.string, direction: types.number }), {
          by: 'name',
          direction: 1,
        }),
      }),
      {}
    ),
    client: types.optional(types.model({ torrents: types.map(TorrentStore) }), {}),
    torrentList: types.optional(TorrentListStore, {}),
  })
  .actions((self) => ({
    removeTorrent(id: number) {
      self.client.torrents.delete(String(id));
    },
    putTorrent(torrent: Record<string, unknown>) {
      self.client.torrents.set(String(torrent.id), torrent as never);
    },
    setSearch(query: string) {
      self.config.searchQuery = query;
    },
    setLabel(label: string, custom: boolean) {
      self.config.selectedLabel = { label, custom } as never;
    },
    setSort(by: string, direction: number) {
      self.config.torrentsSort = { by, direction } as never;
    },
    /** As RootStore.flushTorrentList, on every mount of a list */
    flush() {
      self.torrentList = {} as never;
    },
  }));

function torrent(id: number, overrides: Record<string, unknown> = {}) {
  return {
    id,
    statusCode: 4,
    errorCode: 0,
    errorString: '',
    name: `t${id}`,
    size: 1000,
    percentDone: 0.5,
    recheckProgress: 0,
    downloaded: 500,
    uploaded: 250,
    shared: 500,
    uploadSpeed: 0,
    downloadSpeed: 0,
    eta: 100,
    activePeers: 0,
    peers: 0,
    activeSeeds: 0,
    seeds: 0,
    addedTime: 1700000000,
    completedTime: 0,
    labels: [],
    ...overrides,
  };
}

let root: Instance<typeof Root> | null = null;
afterEach(() => {
  if (root) destroy(root);
  root = null;
});

function make(torrents: Record<string, unknown>[], config: Record<string, unknown> = {}) {
  const map: Record<string, unknown> = {};
  for (const t of torrents) map[String(t.id)] = t;
  root = Root.create({ config, client: { torrents: map as never } });
  return root;
}

const ids = (r: Instance<typeof Root>) => r.torrentList.sortedTorrentIds;

describe('TorrentListStore — the selection follows the list', () => {
  it('drops a torrent removed on the daemon', () => {
    const r = make([torrent(1), torrent(2), torrent(3)]);
    r.torrentList.addSelectedId(1);
    r.torrentList.addSelectedId(2);

    r.removeTorrent(2);

    expect(r.torrentList.selectedIds.slice()).toEqual([1]);
  });

  it('drops what a new search hides, so Delete cannot reach it', () => {
    const r = make([torrent(1, { name: 'alpha' }), torrent(2, { name: 'beta' })]);
    r.torrentList.toggleSelectAll();

    r.setSearch('alp');

    expect(r.torrentList.selectedIds.slice()).toEqual([1]);
  });

  it('select-all takes only what the category shows', () => {
    const r = make(
      [torrent(1, { labels: ['x'] }), torrent(2, { labels: ['y'] }), torrent(3, { labels: ['x'] })],
      { selectedLabel: { label: 'x', custom: false } }
    );

    r.torrentList.toggleSelectAll();

    expect(r.torrentList.selectedIds.slice().sort()).toEqual([1, 3]);
    expect(r.torrentList.isSelectedAll).toBe(true);
  });

  it('is no longer "all" once a new torrent arrives', () => {
    const r = make([torrent(1), torrent(2)]);
    r.torrentList.toggleSelectAll();

    r.putTorrent(torrent(3));

    expect(r.torrentList.isSelectedAll).toBe(false);
    // The next toggle selects everything rather than clearing
    r.torrentList.toggleSelectAll();
    expect(r.torrentList.selectedIds).toHaveLength(3);
  });

  it('is never "all" for an empty list', () => {
    const r = make([]);
    expect(r.torrentList.isSelectedAll).toBe(false);
  });

  it('a shift range follows the display order, not the ids', () => {
    const r = make([
      torrent(1, { name: 'c' }),
      torrent(2, { name: 'a' }),
      torrent(3, { name: 'b' }),
    ]);
    expect(ids(r)).toEqual([2, 3, 1]);

    r.torrentList.addSelectedId(2);
    r.torrentList.addMultipleSelectedId(1);

    expect(r.torrentList.selectedIds.slice()).toEqual([2, 3, 1]);
  });

  it('a flush clears the selection and keeps it in step with the list', () => {
    // MST reconciles the empty snapshot onto the same node: the watcher started
    // in afterCreate must still be the one running, and only one of it
    const r = make([torrent(1), torrent(2)]);
    r.torrentList.addSelectedId(1);
    const before = r.torrentList;

    r.flush();

    expect(r.torrentList).toBe(before);
    expect(isAlive(before)).toBe(true);
    expect(r.torrentList.selectedIds.slice()).toEqual([]);

    r.torrentList.addSelectedId(2);
    r.removeTorrent(2);
    expect(r.torrentList.selectedIds.slice()).toEqual([]);
  });
});

describe('TorrentListStore — sorting', () => {
  it('keeps the order of the daemon for equal values, both ways', () => {
    const r = make([
      torrent(1, { statusCode: 4 }),
      torrent(2, { statusCode: 6 }),
      torrent(3, { statusCode: 4 }),
      torrent(4, { statusCode: 6 }),
    ]);
    r.setSort('status', 1);
    expect(ids(r)).toEqual([1, 3, 2, 4]);
    r.setSort('status', -1);
    expect(ids(r)).toEqual([2, 4, 1, 3]);
  });

  it('reads a stored 0 as descending, like the sort menu does', () => {
    const r = make([torrent(1, { size: 1 }), torrent(2, { size: 3 }), torrent(3, { size: 2 })]);
    r.setSort('size', 0);
    expect(ids(r)).toEqual([2, 3, 1]);
  });

  it('puts the infinite ratio first when sorting by ratio descending', () => {
    const r = make([
      torrent(1, { shared: 500 }),
      torrent(2, { shared: -2 }),
      torrent(3, { shared: 0 }),
    ]);
    r.setSort('shared', -1);
    expect(ids(r)).toEqual([2, 1, 3]);
  });

  it('keeps torrents without an estimate last, both ways', () => {
    const r = make([
      torrent(1, { eta: -1 }),
      torrent(2, { eta: 50 }),
      torrent(3, { eta: -2 }),
      torrent(4, { eta: 10 }),
    ]);
    r.setSort('eta', 1);
    expect(ids(r).slice(0, 2)).toEqual([4, 2]);
    r.setSort('eta', -1);
    expect(ids(r).slice(0, 2)).toEqual([2, 4]);
  });

  it('sorts names numerically, so part 10 comes after part 9', () => {
    const r = make([torrent(1, { name: 'Part 10' }), torrent(2, { name: 'Part 9' })]);
    r.setSort('name', 1);
    expect(ids(r)).toEqual([2, 1]);
  });

  it('sorts by labels through their joined text', () => {
    const r = make([
      torrent(1, { labels: ['b'] }),
      torrent(2, { labels: ['a', 'z'] }),
      torrent(3, { labels: [] }),
    ]);
    r.setSort('label', 1);
    expect(ids(r)).toEqual([3, 2, 1]);
  });
});

describe('TorrentListStore — filters', () => {
  it('a search on a category narrows within it', () => {
    const r = make(
      [
        torrent(1, { name: 'Ubuntu', labels: ['iso'] }),
        torrent(2, { name: 'Ubuntu notes', labels: [] }),
      ],
      { selectedLabel: { label: 'iso', custom: false }, searchQuery: 'ubu' }
    );
    expect(ids(r)).toEqual([1]);
  });

  it('a label that no torrent carries any more empties the list instead of failing', () => {
    const r = make([torrent(1, { labels: ['a'] })]);
    r.setLabel('gone', false);
    expect(ids(r)).toEqual([]);
    expect(r.torrentList.filters.map((f) => f.label)).not.toContain('gone');
  });

  it('hiding finished torrents keeps a stopped one that is not complete', () => {
    const r = make(
      [
        torrent(1, { statusCode: 0, percentDone: 0.4 }),
        torrent(2, { statusCode: 0, percentDone: 1 }),
      ],
      { hideFinishedTorrents: true }
    );
    expect(ids(r)).toEqual([1]);
  });

  it('a search for an accented name finds the decomposed form', () => {
    // macOS file systems hand names over decomposed (NFD)
    const r = make([torrent(1, { name: 'Ame\u0301lie' })], { searchQuery: 'Amélie' });
    expect(ids(r)).toEqual([1]);
  });

  it('a search in a right-to-left script matches as typed', () => {
    const r = make([torrent(1, { name: 'שלום עולם' }), torrent(2, { name: 'hello' })], {
      searchQuery: 'עולם',
    });
    expect(ids(r)).toEqual([1]);
  });
});
