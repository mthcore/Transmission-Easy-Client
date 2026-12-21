import { describe, it, expect, vi, afterEach } from 'vitest';
import type { Instance } from 'mobx-state-tree';
import { types, destroy, onPatch } from 'mobx-state-tree';
import ClientStore from '../ClientStore';

const syncClientMock = vi.fn(() => Promise.resolve());

const TestRoot = types
  .model('TestRoot', {
    client: types.optional(ClientStore, {}),
  })
  .actions(() => ({
    syncClient: syncClientMock,
  }));

type ITestRoot = Instance<typeof TestRoot>;

function makeTorrent(overrides: Partial<Record<string, unknown>> = {}) {
  return {
    id: 1,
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
    ...overrides,
  };
}

let root: ITestRoot | null = null;

function createRoot(
  torrents: Record<string, unknown>[] = [],
  clientOverrides: Record<string, unknown> = {}
): ITestRoot {
  const torrentMap: Record<string, Record<string, unknown>> = {};
  for (const t of torrents) torrentMap[String(t.id)] = t;
  root = TestRoot.create({ client: { torrents: torrentMap as never, ...clientOverrides } });
  return root;
}

const sendMessage = () => chrome.runtime.sendMessage as ReturnType<typeof vi.fn>;
const sent = (n = 0) => sendMessage().mock.calls[n][0];

function stubApiResult(result: unknown = {}) {
  sendMessage().mockImplementation((_msg, cb) => cb({ result }));
}

const SETTINGS = {
  downloadSpeedLimit: 512,
  downloadSpeedLimitEnabled: false,
  uploadSpeedLimit: 100,
  uploadSpeedLimitEnabled: false,
  altSpeedEnabled: false,
  altDownloadSpeedLimit: 50,
  altUploadSpeedLimit: 10,
  downloadDir: '/downloads',
};

afterEach(() => {
  if (root) {
    destroy(root);
    root = null;
  }
  (chrome.runtime as { lastError: unknown }).lastError = null;
  vi.clearAllMocks();
});

describe('ClientStore — settings', () => {
  it('setSettings builds the node from a snapshot missing the optional fields', () => {
    const r = createRoot();
    r.client.setSettings(SETTINGS);
    expect(r.client.settings?.peerPort).toBe(51413);
    expect(r.client.settings?.hasDownloadDirFreeSpace).toBe(false);
  });

  it('setSettings replaces earlier values', () => {
    const r = createRoot();
    r.client.setSettings({ ...SETTINGS, downloadDirFreeSpace: 10 });
    r.client.setSettings({ ...SETTINGS, downloadSpeedLimit: 1 });
    expect(r.client.settings?.downloadSpeedLimit).toBe(1);
    expect(r.client.settings?.hasDownloadDirFreeSpace).toBe(false);
  });

  it('hasDownloadDirFreeSpace is true for 0 bytes free, a real answer', () => {
    const r = createRoot([], { settings: { ...SETTINGS, downloadDirFreeSpace: 0 } });
    expect(r.client.settings?.hasDownloadDirFreeSpace).toBe(true);
  });

  it('shows every speed limit in K = 1000 bytes, the daemon unit', () => {
    const r = createRoot([], { settings: SETTINGS });
    const s = r.client.settings!;
    expect(s.downloadSpeedLimitStr).toMatch(/^512 /);
    expect(s.uploadSpeedLimitStr).toMatch(/^100 /);
    expect(s.altDownloadSpeedLimitStr).toMatch(/^50 /);
    expect(s.altUploadSpeedLimitStr).toMatch(/^10 /);
  });

  it('daemonVersionStr names the version, with the RPC version when known', () => {
    const r = createRoot([], { settings: { ...SETTINGS, version: '4.0.6', rpcVersion: 17 } });
    expect(r.client.settings?.daemonVersionStr).toBe('Transmission 4.0.6 (RPC 17)');
  });

  it('daemonVersionStr omits an unknown RPC version and is empty without a version', () => {
    const withVersion = createRoot([], { settings: { ...SETTINGS, version: '2.94' } });
    expect(withVersion.client.settings?.daemonVersionStr).toBe('Transmission 2.94');
    destroy(withVersion);
    root = null;
    const without = createRoot([], { settings: SETTINGS });
    expect(without.client.settings?.daemonVersionStr).toBe('');
  });

  it('features follow the RPC version', () => {
    const old = createRoot([], { settings: { ...SETTINGS, rpcVersion: 15 } });
    expect(old.client.settings?.features.groups).toBe(false);
    destroy(old);
    root = null;
    const recent = createRoot([], { settings: { ...SETTINGS, rpcVersion: 17 } });
    expect(recent.client.settings?.features.groups).toBe(true);
  });
});

describe('ClientStore — counts and totals', () => {
  it('removeTorrentByIds drops only the given ids and ignores unknown ones', () => {
    const r = createRoot([makeTorrent({ id: 1 }), makeTorrent({ id: 2 })]);
    r.client.removeTorrentByIds([2, 99]);
    expect(r.client.torrentIds).toEqual([1]);
  });

  it('downloadingCount counts only status 4, not queued or checking', () => {
    const r = createRoot([
      makeTorrent({ id: 1, statusCode: 4 }),
      makeTorrent({ id: 2, statusCode: 3 }),
      makeTorrent({ id: 3, statusCode: 2 }),
      makeTorrent({ id: 4, statusCode: 4 }),
    ]);
    expect(r.client.downloadingCount).toBe(2);
  });

  it('torrentCountsStr reports active and paused', () => {
    const r = createRoot([
      makeTorrent({ id: 1, statusCode: 4 }),
      makeTorrent({ id: 2, statusCode: 0 }),
      makeTorrent({ id: 3, statusCode: 0 }),
    ]);
    const getMessage = vi.spyOn(chrome.i18n, 'getMessage');
    expect(r.client.torrentCountsStr).toBe('sessionStats');
    expect(getMessage).toHaveBeenCalledWith('sessionStats', ['1', '2']);
    getMessage.mockRestore();
  });

  it('sessionTotalsStr formats the daemon counters', () => {
    const r = createRoot([], {
      settings: { ...SETTINGS, sessionDownloaded: 2000, sessionUploaded: 0 },
    });
    expect(r.client.sessionTotalsStr.downloadedStr).toMatch(/^2 /);
    expect(r.client.sessionTotalsStr.uploadedStr).toMatch(/^0 /);
  });

  it('sessionTotals falls back to the sum when only one daemon counter is present', () => {
    const r = createRoot([makeTorrent({ id: 1, downloaded: 7, uploaded: 3 })], {
      settings: { ...SETTINGS, sessionDownloaded: 1000 },
    });
    expect(r.client.sessionTotals).toEqual({ downloaded: 7, uploaded: 3 });
  });

  it('knownDirectories matches the default directory with or without a trailing slash', () => {
    const r = createRoot(
      [
        makeTorrent({ id: 1, directory: '/downloads/' }),
        makeTorrent({ id: 2, directory: '/other' }),
      ],
      { settings: SETTINGS }
    );
    expect(r.client.knownDirectories).toEqual(['/other']);
  });
});

describe('ClientStore — sync replaces only what changed', () => {
  it('leaves alone a torrent the report says nothing new about', () => {
    const r = createRoot([makeTorrent({ id: 1, labels: ['a'] }), makeTorrent({ id: 2 })]);
    const [idle, moving] = [r.client.torrents.get('1'), r.client.torrents.get('2')];
    const patches: string[] = [];
    onPatch(r as never, ({ path }) => patches.push(path));

    r.client.syncChanges([
      makeTorrent({ id: 1, labels: ['a'] }),
      makeTorrent({ id: 2, name: 'renamed' }),
    ]);

    expect(r.client.torrents.get('1')).toBe(idle);
    expect(r.client.torrents.get('2')).not.toBe(moving);
    expect(r.client.torrents.get('2')?.name).toBe('renamed');
    expect(patches).toEqual(['/client/torrents/2']);
  });

  it('sync with an empty list removes everything', () => {
    const r = createRoot([makeTorrent({ id: 1 }), makeTorrent({ id: 2 })]);
    r.client.sync([]);
    expect(r.client.torrents.size).toBe(0);
  });
});

describe('ClientStore — actions on the wire', () => {
  const withHashes = () =>
    createRoot([
      makeTorrent({ id: 1, hashString: 'h1' }),
      makeTorrent({ id: 2, hashString: 'h2' }),
    ]);

  it.each([
    ['torrentsForceStart', 'forcestart'],
    ['torrentsStop', 'stop'],
    ['torrentsRecheck', 'recheck'],
    ['torrentsRemoveTorrent', 'removetorrent'],
    ['torrentsRemoveTorrentFiles', 'removedatatorrent'],
    ['torrentsQueueTop', 'queueTop'],
    ['torrentsQueueUp', 'queueUp'],
    ['torrentsQueueDown', 'queueDown'],
    ['torrentsQueueBottom', 'queueBottom'],
  ] as const)('%s sends %s by hash and resyncs', async (method, action) => {
    const r = withHashes();
    stubApiResult();
    await r.client[method]([1, 2]);
    expect(sent()).toEqual({ action, ids: ['h1', 'h2'] });
    expect(syncClientMock).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['rename', ['/d', 'n'], { path: '/d', name: 'n' }],
    ['torrentSetLocation', ['/new'], { location: '/new' }],
    ['setLabels', [['a', 'b']], { labels: ['a', 'b'] }],
    ['setBandwidthPriority', [-1], { priority: -1 }],
    ['setSequentialDownload', [true], { enabled: true }],
    ['setTrackerList', ['udp://t'], { trackerList: 'udp://t' }],
  ] as const)('%s sends its arguments by hash and resyncs', async (method, args, payload) => {
    const r = withHashes();
    stubApiResult();
    await (r.client[method] as (...a: unknown[]) => Promise<unknown>)([1], ...args);
    expect(sent()).toMatchObject({ action: method, ids: ['h1'], ...payload });
    expect(syncClientMock).toHaveBeenCalledTimes(1);
  });

  it('setTorrentLimits forwards the limits object untouched', async () => {
    const r = withHashes();
    stubApiResult();
    const limits = {
      honorsSessionLimits: true,
      downloadLimited: true,
      downloadLimit: 100,
      uploadLimited: false,
      uploadLimit: 0,
      peerLimit: 40,
    };
    await r.client.setTorrentLimits([2], limits);
    expect(sent()).toEqual({ action: 'setTorrentLimits', ids: ['h2'], limits });
  });

  it('setSeedLimits keeps the four values in their places', async () => {
    const r = withHashes();
    stubApiResult();
    await r.client.setSeedLimits([1], 1, 2.5, 2, 30);
    expect(sent()).toEqual({
      action: 'setSeedLimits',
      ids: ['h1'],
      seedRatioMode: 1,
      seedRatioLimit: 2.5,
      seedIdleMode: 2,
      seedIdleLimit: 30,
    });
  });

  it('sendFiles passes urls, directory and options, then resyncs', async () => {
    const r = createRoot();
    stubApiResult();
    await r.client.sendFiles(['magnet:?x'], '/d', { paused: true } as never);
    expect(sent()).toEqual({
      action: 'sendFiles',
      urls: ['magnet:?x'],
      directory: '/d',
      options: { paused: true },
    });
    expect(syncClientMock).toHaveBeenCalledTimes(1);
  });

  it('updateTorrentList forwards force, and updateSettings resyncs', async () => {
    const r = createRoot();
    stubApiResult();
    await r.client.updateTorrentList(true);
    await r.client.updateSettings();
    expect(sent(0)).toEqual({ action: 'updateTorrentList', force: true });
    expect(sent(1)).toEqual({ action: 'updateSettings' });
    expect(syncClientMock).toHaveBeenCalledTimes(2);
  });

  it('portTest returns the daemon answer without resyncing', async () => {
    const r = createRoot();
    stubApiResult(true);
    await expect(r.client.portTest('ipv6')).resolves.toBe(true);
    expect(sent()).toEqual({ action: 'portTest', ipProtocol: 'ipv6' });
    expect(syncClientMock).not.toHaveBeenCalled();
  });

  it('blocklistUpdate returns the new size after resyncing', async () => {
    const r = createRoot();
    stubApiResult({ blocklistSize: 42 });
    await expect(r.client.blocklistUpdate()).resolves.toEqual({ blocklistSize: 42 });
    expect(syncClientMock).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['getTorrentFiles', 'getFileList'],
    ['getTorrentFileStates', 'getFileStates'],
    ['getPeers', 'getPeers'],
    ['getTorrentDetails', 'getTorrentDetails'],
  ] as const)('%s returns the result as is, without resyncing', async (method, action) => {
    const r = createRoot();
    stubApiResult([{ x: 1 }]);
    await expect(r.client[method](3)).resolves.toEqual([{ x: 1 }]);
    expect(sent()).toMatchObject({ action });
    expect(syncClientMock).not.toHaveBeenCalled();
  });

  it('getFreeSpace asks for the given path', async () => {
    const r = createRoot();
    stubApiResult({ path: '/d', sizeBytes: 5 });
    await expect(r.client.getFreeSpace('/d')).resolves.toEqual({ path: '/d', sizeBytes: 5 });
    expect(sent()).toEqual({ action: 'getFreeSpace', path: '/d' });
  });

  it('a setting sends its value and resyncs', async () => {
    const r = createRoot();
    stubApiResult();
    await r.client.setAltSpeedEnabled(true);
    expect(sent()).toMatchObject({ action: 'setAltSpeedEnabled' });
    expect(Object.values(sent())).toContain(true);
    expect(syncClientMock).toHaveBeenCalledTimes(1);
  });

  it('a failed setting does not resync and records the error', async () => {
    const r = createRoot();
    sendMessage().mockImplementation((_m, cb) => cb({ error: { message: 'nope' } }));
    await expect(r.client.setPeerPort(1)).rejects.toThrow('nope');
    expect(syncClientMock).not.toHaveBeenCalled();
    expect(r.client.lastErrorMessage).toBe('Error: nope');
  });

  it('an empty response is reported, not taken for success', async () => {
    const r = createRoot();
    sendMessage().mockImplementation((_m, cb) => cb(undefined));
    await expect(r.client.reannounce([1])).rejects.toThrow();
    expect(r.client.lastErrorMessage).toBeTruthy();
  });

  it('a daemon error name is kept in the message', async () => {
    const r = createRoot();
    sendMessage().mockImplementation((_m, cb) =>
      cb({ error: { message: 'gone', name: 'TimeoutError' } })
    );
    await expect(r.client.reannounce([1])).rejects.toThrow('gone');
    expect(r.client.lastErrorMessage).toBe('TimeoutError: gone');
  });

  it('a failed resync after a successful action is recorded too', async () => {
    const r = createRoot();
    stubApiResult();
    syncClientMock.mockImplementationOnce(() => Promise.reject(new Error('sync failed')));
    await expect(r.client.torrentsStart([1])).rejects.toThrow('sync failed');
    expect(r.client.lastErrorMessage).toBe('Error: sync failed');
  });
});

/**
 * Every write is addressed by hash (stableId), because ids are session scoped
 * and the transport replays a request after a 409 (daemon restarted). So are
 * the reads that feed those writes: by numeric id, the file list came from
 * whatever torrent held id 1 by then, and its indexes went to the first one.
 */
describe('ClientStore — reads address torrents like writes do', () => {
  it.each(['getTorrentFiles', 'getTorrentFileStates', 'getPeers', 'getTorrentDetails'] as const)(
    '%s sends the hash of a known torrent',
    async (method) => {
      const r = createRoot([makeTorrent({ id: 1, hashString: 'h1' })]);
      stubApiResult([]);

      await r.client.filesSetPriority(1, [0], 1);
      await r.client[method](1);

      expect(sent(0).id).toBe('h1');
      expect(sent(1).id).toBe('h1');
    }
  );
});

/**
 * callApi rejects with chrome.runtime.lastError as is when the background
 * cannot be reached (service worker restarting, extension updated). That
 * object is a plain { message } with no `name`, which the footer used to show
 * as "undefined: <message>".
 */
describe('ClientStore — the error message for an unreachable background', () => {
  it('does not start with "undefined:"', async () => {
    const r = createRoot();
    sendMessage().mockImplementation((_m, cb) => {
      (chrome.runtime as { lastError: unknown }).lastError = {
        message: 'Could not establish connection. Receiving end does not exist.',
      };
      cb(undefined);
    });

    await expect(r.client.reannounce([1])).rejects.toBeTruthy();

    expect(r.client.lastErrorMessage).not.toMatch(/^undefined/);
    expect(r.client.lastErrorMessage).toContain('Could not establish connection');
  });
});
