import { describe, it, expect, vi, beforeEach } from 'vitest';

/**
 * The wiring the first TransmissionClient suite leaves out: every forwarding
 * method reaches the right service with its arguments untouched, the disk
 * space check rides the poll like the seed time one, and the options handed
 * to the disk space and seed time services read the store live.
 */

interface TransportOptions {
  url: string;
  getConfig: () => Record<string, unknown>;
  onConnected: () => void;
  onTokenRefresh: (method: string) => void;
}

const captured = vi.hoisted(() => ({
  transport: null as (TransportOptions & { rpcVersion: number }) | null,
  torrent: null as Record<string, ReturnType<typeof vi.fn>> | null,
  file: null as Record<string, ReturnType<typeof vi.fn>> | null,
  settings: null as Record<string, ReturnType<typeof vi.fn>> | null,
  seedTime: null as Record<string, ReturnType<typeof vi.fn>> | null,
  seedTimeArgs: null as unknown[] | null,
  diskSpace: null as Record<string, ReturnType<typeof vi.fn>> | null,
  diskSpaceOptions: null as Record<string, unknown> | null,
  fileTransport: null as unknown,
  settingsTransport: null as unknown,
}));

/** An object whose every property is a spy that resolves with its own name */
const spyBag = vi.hoisted(() => () => {
  const bag: Record<string, ReturnType<typeof vi.fn>> = {};
  return new Proxy(bag, {
    get(target, prop: string) {
      if (prop === 'then') return undefined;
      if (!target[prop]) target[prop] = vi.fn(() => Promise.resolve(`${prop}-result`));
      return target[prop];
    },
  });
});

vi.mock('../TransmissionTransport', () => ({
  default: class {
    rpcVersion = 0;
    constructor(options: TransportOptions) {
      Object.assign(this, options);
      captured.transport = this as unknown as TransportOptions & { rpcVersion: number };
    }
  },
}));

vi.mock('../TorrentService', () => ({
  default: class {
    constructor() {
      captured.torrent = spyBag();
      return captured.torrent;
    }
  },
}));

vi.mock('../FileService', () => ({
  default: class {
    constructor(transport: unknown) {
      captured.fileTransport = transport;
      captured.file = spyBag();
      return captured.file;
    }
  },
}));

vi.mock('../SettingsService', () => ({
  default: class {
    constructor(transport: unknown) {
      captured.settingsTransport = transport;
      captured.settings = spyBag();
      return captured.settings;
    }
  },
}));

vi.mock('../SeedTimeLimitService', () => ({
  default: class {
    constructor(...args: unknown[]) {
      captured.seedTimeArgs = args;
      captured.seedTime = spyBag();
      return captured.seedTime;
    }
  },
}));

vi.mock('../DiskSpaceService', () => ({
  default: class {
    constructor(options: Record<string, unknown>) {
      captured.diskSpaceOptions = options;
      captured.diskSpace = spyBag();
      return captured.diskSpace;
    }
  },
}));

import TransmissionClient from '../TransmissionClient';

const RULE = { id: 'r1', enabled: true } as never;

function createConfig() {
  return {
    url: 'http://nas.local:9091/transmission/rpc',
    authenticationRequired: false,
    login: '',
    password: '',
    showDownloadCompleteNotifications: true,
    needsTrackerStats: false,
    seedTimeLimits: [RULE],
    diskSpaceNotification: true,
    diskLowPercent: 10,
    diskCriticalPercent: 5,
  };
}

function createBg(daemon: unknown = { isActive: true, isBackedOff: false, start: vi.fn() }) {
  const config = createConfig();
  const bg = {
    bgStore: {
      requireConfig: () => config,
      client: {
        setSettings: vi.fn(),
        settings: { downloadDir: '/data' } as { downloadDir: string } | null,
      },
      flushClient: vi.fn(),
    },
    daemon,
    torrentCompleteNotify: vi.fn(),
    torrentAddedNotify: vi.fn(),
    torrentIsExistsNotify: vi.fn(),
    torrentErrorNotify: vi.fn(),
    seedTimeLimitNotify: vi.fn(),
    diskSpaceNotify: vi.fn(),
  };
  return {
    bg: bg as unknown as ConstructorParameters<typeof TransmissionClient>[0],
    raw: bg,
    config,
  };
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

beforeEach(() => {
  vi.clearAllMocks();
});

describe('TransmissionClient — forwarding to the torrent service', () => {
  const ids = [1, 'abc'] as never[];

  const CASES: Array<[keyof TransmissionClient, string, unknown[]]> = [
    ['start', 'start', [ids]],
    ['forcestart', 'forcestart', [ids]],
    ['stop', 'stop', [ids]],
    ['recheck', 'recheck', [ids]],
    ['removetorrent', 'removetorrent', [ids]],
    ['removedatatorrent', 'removedatatorrent', [ids]],
    ['rename', 'rename', [ids, 'a/b', 'c']],
    ['torrentSetLocation', 'torrentSetLocation', [ids, '/new']],
    ['setLabels', 'setLabels', [ids, ['x', 'y']]],
    ['setTorrentLimits', 'setTorrentLimits', [ids, { downloadLimit: 5 }]],
    ['setBandwidthPriority', 'setBandwidthPriority', [ids, 1]],
    ['setSequentialDownload', 'setSequentialDownload', [ids, true]],
    ['reannounce', 'reannounce', [ids]],
    ['queueTop', 'queueTop', [ids]],
    ['queueUp', 'queueUp', [ids]],
    ['queueDown', 'queueDown', [ids]],
    ['queueBottom', 'queueBottom', [ids]],
    ['sendFiles', 'sendFiles', [['magnet:?xt=1'], '/dir', { paused: true }]],
    ['putTorrent', 'putTorrent', [{ url: 'http://x/a.torrent' }, '/dir', { paused: false }]],
    ['getPeers', 'getPeers', [7]],
    ['getTorrentDetails', 'getTorrentDetails', [7]],
    ['setTrackerList', 'setTrackerList', [ids, 'udp://a\n\nudp://b']],
    ['setSeedLimits', 'setSeedLimits', [ids, 1, 2.5, 1, 30]],
    // Renamed on the way through: the service calls it setGroup
    ['setTorrentGroup', 'setGroup', [ids, 'slow']],
  ];

  it.each(CASES)(
    '%s reaches TorrentService.%s with the same arguments',
    async (name, target, args) => {
      const { bg } = createBg();
      const client = new TransmissionClient(bg);

      const result = await (client[name] as (...a: unknown[]) => Promise<unknown>)(...args);

      expect(captured.torrent![target]).toHaveBeenCalledTimes(1);
      expect(captured.torrent![target]).toHaveBeenCalledWith(...args);
      expect(result).toBe(`${target}-result`);
    }
  );

  it('a user action does not trigger the rule checks that follow a poll', async () => {
    const { bg } = createBg();
    const client = new TransmissionClient(bg);

    await client.stop([1]);

    expect(captured.seedTime!.check).not.toHaveBeenCalled();
    expect(captured.diskSpace!.check).not.toHaveBeenCalled();
  });
});

describe('TransmissionClient — forwarding to the file and settings services', () => {
  const CASES: Array<[keyof TransmissionClient, 'file' | 'settings', string, unknown[]]> = [
    ['getFileList', 'file', 'getFileList', [3]],
    ['getFileStates', 'file', 'getFileStates', [3]],
    ['setPriority', 'file', 'setPriority', [3, 1, [0, 2]]],
    ['setWanted', 'file', 'setWanted', [3, false, [1]]],
    ['getFreeSpace', 'settings', 'getFreeSpace', ['/data']],
    ['getGroups', 'settings', 'getGroups', [['a', 'b']]],
    ['setSessionGroup', 'settings', 'setGroup', ['a', { speedLimitDown: 10 }]],
    ['applySetting', 'settings', 'applySetting', ['setPexEnabled', false]],
    ['blocklistUpdate', 'settings', 'blocklistUpdate', []],
    ['portTest', 'settings', 'portTest', ['ipv6']],
  ];

  it.each(CASES)('%s reaches the %s service', async (name, service, target, args) => {
    const { bg } = createBg();
    const client = new TransmissionClient(bg);

    const result = await (client[name] as (...a: unknown[]) => Promise<unknown>)(...args);

    expect(captured[service]![target]).toHaveBeenCalledWith(...args);
    expect(result).toBe(`${target}-result`);
  });

  it('applySetting stays bound when it is passed around detached', async () => {
    // It is an arrow property so the dispatch table can call it unbound
    const { bg } = createBg();
    const { applySetting } = new TransmissionClient(bg);

    await applySetting('setDhtEnabled', true);

    expect(captured.settings!.applySetting).toHaveBeenCalledWith('setDhtEnabled', true);
  });

  it('builds the file and settings services on the same transport', () => {
    const { bg } = createBg();
    new TransmissionClient(bg);

    expect(captured.fileTransport).toBe(captured.transport);
    expect(captured.settingsTransport).toBe(captured.transport);
  });
});

describe('TransmissionClient — seed time limits wiring', () => {
  it('forwards the tracker list and the rule preview', async () => {
    const { bg } = createBg();
    const client = new TransmissionClient(bg);

    await expect(client.getSeedTimeTrackers()).resolves.toBe('getTrackerHosts-result');
    await expect(client.previewSeedTimeRule(RULE)).resolves.toBe('preview-result');
    expect(captured.seedTime!.preview).toHaveBeenCalledWith(RULE);
  });

  it('hands the service a copy of the rules, read live', () => {
    const { bg, config } = createBg();
    new TransmissionClient(bg);
    const [transport, getRules, notifier] = captured.seedTimeArgs as [
      unknown,
      () => unknown[],
      unknown,
    ];

    expect(transport).toBe(captured.transport);
    expect(notifier).toBe(bg);
    const first = getRules();
    expect(first).toEqual([RULE]);
    expect(first).not.toBe(config.seedTimeLimits);

    config.seedTimeLimits = [];
    expect(getRules()).toEqual([]);
  });
});

describe('TransmissionClient — disk space wiring', () => {
  it('builds the service at the transport url with the bg as notifier', () => {
    const { bg } = createBg();
    new TransmissionClient(bg);

    expect(captured.diskSpaceOptions!.url).toBe(captured.transport!.url);
    expect(captured.diskSpaceOptions!.notifier).toBe(bg);
  });

  it('reads the download folder from whichever store is current', () => {
    const { bg, raw } = createBg();
    new TransmissionClient(bg);
    const getDownloadDir = captured.diskSpaceOptions!.getDownloadDir as () => string | undefined;

    expect(getDownloadDir()).toBe('/data');
    raw.bgStore.client.settings = null;
    expect(getDownloadDir()).toBeUndefined();
  });

  it('asks the settings service for free space', async () => {
    const { bg } = createBg();
    new TransmissionClient(bg);
    const getFreeSpace = captured.diskSpaceOptions!.getFreeSpace as (p: string) => Promise<unknown>;

    await expect(getFreeSpace('/data')).resolves.toBe('getFreeSpace-result');
    expect(captured.settings!.getFreeSpace).toHaveBeenCalledWith('/data');
  });

  it('reads the config live', () => {
    const { bg, config } = createBg();
    new TransmissionClient(bg);
    const getConfig = captured.diskSpaceOptions!.getConfig as () => unknown;

    expect(getConfig()).toBe(config);
  });

  it('checks disk space after a poll that reached the daemon', async () => {
    const { bg } = createBg();
    const client = new TransmissionClient(bg);
    captured.transport!.rpcVersion = 17;

    await client.updateTorrents(true);

    expect(captured.torrent!.updateTorrents).toHaveBeenCalledWith(true);
    expect(captured.diskSpace!.check).toHaveBeenCalledTimes(1);
  });

  it('does not check disk space after a failed poll', async () => {
    const { bg } = createBg();
    const client = new TransmissionClient(bg);
    captured.transport!.rpcVersion = 17;
    captured.torrent!.updateTorrents.mockRejectedValueOnce(new Error('down'));

    await expect(client.updateTorrents()).rejects.toThrow('down');

    expect(captured.diskSpace!.check).not.toHaveBeenCalled();
  });

  it('keeps a good poll good when the disk check fails', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { bg } = createBg();
    const client = new TransmissionClient(bg);
    captured.transport!.rpcVersion = 17;
    captured.diskSpace!.check.mockRejectedValueOnce(new Error('no disk'));

    await expect(client.updateTorrents()).resolves.toBe('updateTorrents-result');
    await flush();
    errorSpy.mockRestore();
  });

  it('does not wait for the rule checks before answering the poll', async () => {
    const { bg } = createBg();
    const client = new TransmissionClient(bg);
    captured.transport!.rpcVersion = 17;
    captured.diskSpace!.check.mockReturnValueOnce(new Promise(() => {}));
    captured.seedTime!.check.mockReturnValueOnce(new Promise(() => {}));

    await expect(client.updateTorrents()).resolves.toBe('updateTorrents-result');
  });
});

describe('TransmissionClient — the daemon back-off', () => {
  it('restarts a daemon that is active but backed off', () => {
    const start = vi.fn();
    const { bg } = createBg({ isActive: true, isBackedOff: true, start });
    new TransmissionClient(bg);

    captured.transport!.onConnected();

    // As reached: the failures kept from before must not be read back
    expect(start).toHaveBeenCalledExactlyOnceWith(true);
  });

  it('starts an inactive daemon', () => {
    const start = vi.fn();
    const { bg } = createBg({ isActive: false, isBackedOff: false, start });
    new TransmissionClient(bg);

    captured.transport!.onConnected();

    // As reached: the failures kept from before must not be read back
    expect(start).toHaveBeenCalledExactlyOnceWith(true);
  });
});

describe('TransmissionClient — updateSettings and the version gate', () => {
  it('returns the settings read itself, rejection included', async () => {
    const { bg } = createBg();
    const client = new TransmissionClient(bg);
    captured.settings!.updateSettings.mockRejectedValueOnce(new Error('401'));

    await expect(client.updateSettings()).rejects.toThrow('401');
  });

  it('a failed updateSettings does not leave the poll gated on it', async () => {
    const { bg } = createBg();
    const client = new TransmissionClient(bg);
    captured.settings!.updateSettings.mockRejectedValueOnce(new Error('401'));
    await client.updateSettings().catch(() => {});

    await client.updateTorrents();

    // The poll sent its own session read rather than reusing the failed one
    expect(captured.settings!.updateSettings).toHaveBeenCalledTimes(2);
  });

  it('does not become the gate when the version is already known', async () => {
    const { bg } = createBg();
    const client = new TransmissionClient(bg);
    captured.transport!.rpcVersion = 18;
    let release!: () => void;
    captured.settings!.updateSettings.mockReturnValueOnce(
      new Promise<void>((resolve) => {
        release = resolve;
      })
    );

    const reading = client.updateSettings();
    // The poll goes straight through while the read is still out
    await expect(client.updateTorrents()).resolves.toBe('updateTorrents-result');
    release();
    await reading;
  });

  it('a second updateSettings while the first is the gate still sends its own read', async () => {
    const { bg } = createBg();
    const client = new TransmissionClient(bg);
    captured.settings!.updateSettings.mockReturnValue(new Promise(() => {}));

    void client.updateSettings();
    void client.updateSettings();

    expect(captured.settings!.updateSettings).toHaveBeenCalledTimes(2);
  });
});

describe('TransmissionClient — re-reading after a daemon restart', () => {
  it('does not throw, and still resets the clock, when the re-read fails', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { bg } = createBg();
    new TransmissionClient(bg);
    captured.transport!.rpcVersion = 17;
    captured.settings!.updateSettings.mockRejectedValueOnce(new Error('offline'));

    expect(() => captured.transport!.onTokenRefresh('torrent-get')).not.toThrow();
    await flush();

    expect(captured.torrent!.resetResponseTime).toHaveBeenCalledTimes(1);
    errorSpy.mockRestore();
  });

  it('allows another re-read once the first one succeeded', async () => {
    const { bg } = createBg();
    new TransmissionClient(bg);
    captured.transport!.rpcVersion = 17;

    captured.transport!.onTokenRefresh('torrent-get');
    await flush();
    captured.transport!.onTokenRefresh('torrent-set');

    expect(captured.settings!.updateSettings).toHaveBeenCalledTimes(2);
  });

  it('resets the response time even for the session read itself', () => {
    const { bg } = createBg();
    new TransmissionClient(bg);
    captured.transport!.rpcVersion = 17;

    captured.transport!.onTokenRefresh('session-get');

    expect(captured.torrent!.resetResponseTime).toHaveBeenCalledTimes(1);
    expect(captured.settings!.updateSettings).not.toHaveBeenCalled();
  });
});
