import { describe, it, expect, vi } from 'vitest';
import { types } from 'mobx-state-tree';
import TorrentDetailsDialogStore from '../TorrentDetailsDialogStore';
import ClientStore from '../ClientStore';

/**
 * The details dialog looks its torrent up live rather than holding a
 * reference, so it must follow the torrent map and survive the client going
 * away under it (bg resync after the server config broke).
 */

const Root = types
  .model('TestRoot', {
    client: types.maybe(ClientStore),
    dialog: TorrentDetailsDialogStore,
  })
  .actions((self) => ({
    destroyDialog: vi.fn(),
    syncClient: () => Promise.resolve(),
    dropClient() {
      self.client = undefined;
    },
  }));

function torrent(id: number, name: string) {
  return {
    id,
    statusCode: 4,
    errorCode: 0,
    errorString: '',
    name,
    size: 1,
    percentDone: 0,
    recheckProgress: 0,
    downloaded: 0,
    uploaded: 0,
    shared: 0,
    uploadSpeed: 0,
    downloadSpeed: 0,
    eta: -1,
    activePeers: 0,
    peers: 0,
    activeSeeds: 0,
    seeds: 0,
    addedTime: 0,
    completedTime: 0,
  };
}

function create(withClient = true) {
  return Root.create({
    client: withClient ? { torrents: { 7: torrent(7, 'seven') } as never } : undefined,
    dialog: { id: 'dialog_1', type: 'torrentDetails', torrentId: 7 },
  });
}

describe('TorrentDetailsDialogStore — torrent', () => {
  it('finds the torrent it was opened for', () => {
    const root = create();
    expect(root.dialog.torrent?.name).toBe('seven');
  });

  it('is undefined before the client exists, instead of throwing', () => {
    const root = create(false);
    expect(root.dialog.torrent).toBeUndefined();
  });

  it('is undefined once the client vanishes mid-life', () => {
    const root = create();
    root.dropClient();
    expect(() => root.dialog.torrent).not.toThrow();
    expect(root.dialog.torrent).toBeUndefined();
  });

  it('is undefined once the torrent is removed', () => {
    const root = create();
    root.client!.sync([]);
    expect(root.dialog.torrent).toBeUndefined();
  });

  it('follows the new node when the id is reused by another torrent', () => {
    const root = create();
    root.client!.sync([{ ...torrent(7, 'other'), hashString: 'b' }]);
    expect(root.dialog.torrent?.name).toBe('other');
  });

  it('rejects an id that is not a number', () => {
    expect(() =>
      Root.create({
        dialog: { id: 'd', type: 'torrentDetails', torrentId: 'abc' as never },
      })
    ).toThrow();
  });
});
