import { describe, it, expect, vi, beforeEach } from 'vitest';
import ErrorWithCode from '../../tools/ErrorWithCode';

/**
 * A link the extension could not download is handed to the daemon, which may
 * reach what the browser cannot. Not one the extension refused on purpose: a
 * redirect to a private address would be followed again by the daemon, from
 * inside its own network, where the cloud metadata service and the router are.
 */

const download = vi.hoisted(() => ({ fails: null as Error | null }));
vi.mock('../../tools/downloadFileFromUrl', () => ({
  default: () => Promise.reject(download.fails),
}));

import TorrentService from '../TorrentService';

function setup() {
  const sendAction = vi.fn((query: { method: string }) =>
    Promise.resolve(
      query.method === 'torrent-add'
        ? { result: 'success', arguments: { 'torrent-added': { id: 1, name: 'x' } } }
        : { result: 'success', arguments: { torrents: [] } }
    )
  );
  const notifier = {
    torrentCompleteNotify: vi.fn(),
    torrentAddedNotify: vi.fn(),
    torrentIsExistsNotify: vi.fn(),
    torrentErrorNotify: vi.fn(),
  };
  const service = new TorrentService({
    transport: { sendAction } as never,
    clientStore: {
      activeTorrentIds: [],
      torrentIds: [],
      removeTorrentByIds: vi.fn(),
      syncChanges: vi.fn(),
      sync: vi.fn(),
      torrents: new Map(),
      currentSpeed: { downloadSpeed: 0, uploadSpeed: 0 },
      speedRoll: { add: vi.fn(), setData: vi.fn(), data: [] },
    } as never,
    notifier,
    getShowNotifications: () => false,
  });
  const added = () => sendAction.mock.calls.filter(([query]) => query.method === 'torrent-add');
  return { service, notifier, added };
}

describe('TorrentService.sendFiles — a link the extension refused', () => {
  beforeEach(() => vi.clearAllMocks());

  it('does not send the daemon to a redirect it refused', async () => {
    download.fails = new ErrorWithCode('private', 'PRIVATE_REDIRECT');
    const { service, notifier, added } = setup();

    await expect(service.sendFiles(['https://tracker.example/get/1'])).rejects.toBeTruthy();

    expect(added()).toEqual([]);
    expect(notifier.torrentErrorNotify).toHaveBeenCalledWith('privateRedirect');
  });

  it('still lets the daemon try a link the browser could not reach', async () => {
    download.fails = new Error('Failed to fetch');
    const { service, added } = setup();

    await service.sendFiles(['https://tracker.example/get/1']);

    expect(added()[0][0]).toMatchObject({
      arguments: { filename: 'https://tracker.example/get/1' },
    });
  });
});
