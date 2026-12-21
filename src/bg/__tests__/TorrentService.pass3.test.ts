import { beforeEach, describe, expect, it, vi } from 'vitest';
import TorrentService from '../TorrentService';
import ErrorWithCode from '../../tools/ErrorWithCode';

type Query = { method: string; arguments: Record<string, unknown> };

function createClientStore() {
  return {
    incompleteTorrentIds: [] as number[],
    torrentIds: [] as number[],
    removeTorrentByIds: vi.fn(),
    syncChanges: vi.fn(),
    sync: vi.fn(),
    torrents: new Map<string, never>(),
    currentSpeed: { downloadSpeed: 0, uploadSpeed: 0 },
    speedRoll: { add: vi.fn(), setData: vi.fn(), data: [] },
  };
}

const notifier = {
  torrentCompleteNotify: vi.fn(),
  torrentAddedNotify: vi.fn(),
  torrentIsExistsNotify: vi.fn(),
  torrentErrorNotify: vi.fn(),
};

let addAnswer: () => Promise<unknown>;
let transport: { rpcVersion: number; url: string; sendAction: ReturnType<typeof vi.fn> };
let service: TorrentService;

const adds = (): Query[] =>
  transport.sendAction.mock.calls
    .map(([query]) => query as Query)
    .filter((query) => query.method === 'torrent-add');

beforeEach(() => {
  vi.clearAllMocks();
  (chrome.storage.local.get as unknown as ReturnType<typeof vi.fn>).mockImplementation(
    (_query: unknown, cb?: (items: Record<string, unknown>) => void) => cb?.({})
  );
  addAnswer = () =>
    Promise.resolve({ result: 'success', arguments: { 'torrent-added': { id: 7, name: 'T' } } });
  transport = {
    rpcVersion: 17,
    url: 'http://daemon/transmission/rpc',
    sendAction: vi.fn((query: Query) =>
      query.method === 'torrent-add'
        ? addAnswer()
        : Promise.resolve({ result: 'success', arguments: { torrents: [], removed: [] } })
    ),
  };
  service = new TorrentService({
    transport: transport as never,
    clientStore: createClientStore() as never,
    notifier,
    getShowNotifications: () => false,
  });
});

describe('torrent-add arguments', () => {
  it('names the folder download-dir and sends a choice of "start" as paused: false', async () => {
    await service.putTorrent({ url: 'magnet:?xt=urn:btih:abc' }, '/data/movies', {
      paused: false,
      bandwidthPriority: -1,
    });
    expect(adds()[0].arguments).toEqual({
      filename: 'magnet:?xt=urn:btih:abc',
      'download-dir': '/data/movies',
      paused: false,
      bandwidthPriority: -1,
    });
  });

  it('sends nothing the user did not choose', async () => {
    await service.putTorrent({ url: 'magnet:?xt=urn:btih:abc' });
    expect(adds()[0].arguments).toEqual({ filename: 'magnet:?xt=urn:btih:abc' });
  });

  it('sends file choices and priorities under their RPC names', async () => {
    await service.putTorrent({ url: 'magnet:?xt=urn:btih:abc' }, undefined, {
      filesWanted: [0],
      filesUnwanted: [1, 2],
      priorityHigh: [0],
      priorityLow: [2],
      priorityNormal: [1],
      peerLimit: 40,
    });
    expect(adds()[0].arguments).toMatchObject({
      'files-wanted': [0],
      'files-unwanted': [1, 2],
      'priority-high': [0],
      'priority-low': [2],
      'priority-normal': [1],
      'peer-limit': 40,
    });
  });

  it('gives the file as base64 metainfo, every byte intact', async () => {
    const bytes = new Uint8Array([0x64, 0x00, 0xff, 0x80, 0x7f, 0x65]);
    await service.putTorrent({ blob: new Blob([bytes]) });
    expect(adds()[0].arguments).toEqual({ metainfo: btoa(String.fromCharCode(...bytes)) });
  });

  it('sends labels to a 4.0 daemon', async () => {
    await service.putTorrent({ url: 'magnet:?xt=urn:btih:abc' }, undefined, { labels: ['tv'] });
    expect(adds()[0].arguments.labels).toEqual(['tv']);
  });

  it('refuses labels on a daemon older than 4.0, without asking it', async () => {
    transport.rpcVersion = 16;
    await expect(
      service.putTorrent({ url: 'magnet:?xt=urn:btih:abc' }, undefined, { labels: ['tv'] })
    ).rejects.toMatchObject({ code: 'UNSUPPORTED_RPC_VERSION' });
    expect(adds()).toHaveLength(0);
    expect(notifier.torrentErrorNotify).toHaveBeenCalledTimes(1);
  });

  it('leaves sequential download out before 4.1, and sends it in snake_case after', async () => {
    await service.putTorrent({ url: 'magnet:?xt=urn:btih:abc' }, undefined, {
      sequentialDownload: true,
    });
    transport.rpcVersion = 18;
    await service.putTorrent({ url: 'magnet:?xt=urn:btih:abc' }, undefined, {
      sequentialDownload: false,
    });
    expect(adds()[0].arguments).not.toHaveProperty('sequential_download');
    expect(adds()[1].arguments.sequential_download).toBe(false);
  });
});

describe('what the daemon answers', () => {
  it.each(['torrent-duplicate', 'torrent_duplicate'])(
    'tells a duplicate (%s) apart from an add',
    async (key) => {
      addAnswer = () =>
        Promise.resolve({ result: 'success', arguments: { [key]: { id: 3, name: 'Old' } } });
      await service.putTorrent({ url: 'magnet:?xt=urn:btih:abc' });
      expect(notifier.torrentIsExistsNotify).toHaveBeenCalledWith({ id: 3, name: 'Old' });
      expect(notifier.torrentAddedNotify).not.toHaveBeenCalled();
    }
  );

  it('reads an add in snake_case too', async () => {
    addAnswer = () =>
      Promise.resolve({ result: 'success', arguments: { torrent_added: { id: 9, name: 'N' } } });
    await service.putTorrent({ url: 'magnet:?xt=urn:btih:abc' });
    expect(notifier.torrentAddedNotify).toHaveBeenCalledWith({ id: 9, name: 'N' });
  });

  it("shows the daemon's own refusal, once", async () => {
    addAnswer = () =>
      Promise.reject(new ErrorWithCode('invalid or corrupt torrent file', 'TRANSMISSION_ERROR'));
    await expect(service.putTorrent({ url: 'magnet:?xt=urn:btih:abc' })).rejects.toBeDefined();
    expect(notifier.torrentErrorNotify).toHaveBeenCalledTimes(1);
    expect(notifier.torrentErrorNotify).toHaveBeenCalledWith('invalid or corrupt torrent file');
  });

  it('refuses an add with neither address nor file', async () => {
    await expect(service.putTorrent({})).rejects.toThrow('No URL or blob provided');
    expect(adds()).toHaveLength(0);
  });
});

describe('sendFiles', () => {
  it('adds a bare hash as the magnet it names, without fetching anything', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    await service.sendFiles(['ABCDEF0123456789ABCDEF0123456789ABCDEF01']);
    expect(adds()[0].arguments.filename).toBe(
      'magnet:?xt=urn:btih:abcdef0123456789abcdef0123456789abcdef01'
    );
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });

  it('adds what went through and still reports the link that did not', async () => {
    await expect(
      service.sendFiles(['magnet:?xt=urn:btih:abc', 'ftp://example.com/a.torrent'])
    ).rejects.toMatchObject({ code: 'TORRENT_ADD_FAILED' });
    expect(adds()).toHaveLength(1);
    expect(notifier.torrentAddedNotify).toHaveBeenCalledTimes(1);
    expect(notifier.torrentErrorNotify).toHaveBeenCalledTimes(1);
  });

  it('passes the folder and options to every link', async () => {
    await service.sendFiles(['magnet:?xt=urn:btih:aaa', 'magnet:?xt=urn:btih:bbb'], '/data', {
      paused: true,
    });
    expect(adds().map((query) => query.arguments)).toEqual([
      { filename: 'magnet:?xt=urn:btih:aaa', 'download-dir': '/data', paused: true },
      { filename: 'magnet:?xt=urn:btih:bbb', 'download-dir': '/data', paused: true },
    ]);
  });
});
