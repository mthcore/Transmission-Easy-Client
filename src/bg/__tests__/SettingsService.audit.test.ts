import { describe, it, expect, vi } from 'vitest';
import SettingsService, { type NormalizedSettings } from '../SettingsService';
import type TransmissionTransport from '../TransmissionTransport';
import { BLOCKLIST_UPDATE_TIMEOUT } from '../../constants';

/**
 * What the first SettingsService suites leave out: the session counters and
 * their fallback, free-space, bandwidth groups, blocklist-update, the
 * defaults normalizeSettings falls back to, and the error paths.
 */

type Query = { method: string; arguments?: Record<string, unknown> };
type Reply = { result: string; arguments: Record<string, unknown> };

function createService(rpcVersion = 0, routes: Record<string, () => Promise<Reply>> = {}) {
  const sendAction = vi.fn((query: Query) => {
    const route = routes[query.method];
    return route ? route() : Promise.resolve({ result: 'success', arguments: {} });
  });
  const transport = { sendAction, rpcVersion } as unknown as TransmissionTransport;
  const applySettings = vi.fn();
  const service = new SettingsService(transport, applySettings);
  return { service, sendAction, transport, applySettings };
}

const ok = (args: Record<string, unknown>) => () =>
  Promise.resolve({ result: 'success', arguments: args });

const lastApplied = (applySettings: ReturnType<typeof vi.fn>) =>
  applySettings.mock.calls[applySettings.mock.calls.length - 1][0] as NormalizedSettings;

const methods = (sendAction: ReturnType<typeof vi.fn>) =>
  sendAction.mock.calls.map((c) => (c[0] as Query).method);

describe('SettingsService.updateSettings — session counters', () => {
  it('fetches session-stats after session-get and merges the current counters', async () => {
    const { service, sendAction, applySettings } = createService(0, {
      'session-get': ok({ 'rpc-version': 17 }),
      'session-stats': ok({
        'current-stats': { downloadedBytes: 100, uploadedBytes: 40 },
        'cumulative-stats': { downloadedBytes: 9999, uploadedBytes: 8888 },
      }),
    });

    await service.updateSettings();

    expect(methods(sendAction)).toEqual(['session-get', 'session-stats']);
    expect(applySettings).toHaveBeenCalledTimes(1);
    expect(lastApplied(applySettings)).toMatchObject({
      sessionDownloaded: 100,
      sessionUploaded: 40,
    });
  });

  it('still applies the settings, without counters, when stats fail first time', async () => {
    const { service, applySettings } = createService(0, {
      'session-get': ok({ 'download-dir': '/d' }),
      'session-stats': () => Promise.reject(new Error('boom')),
    });

    await expect(service.updateSettings()).resolves.toBeUndefined();

    const applied = lastApplied(applySettings);
    expect(applied.downloadDir).toBe('/d');
    expect(applied.sessionDownloaded).toBeUndefined();
    expect(applied.sessionUploaded).toBeUndefined();
  });

  it('keeps the last known counters when a later stats call fails', async () => {
    const stats = vi
      .fn()
      .mockResolvedValueOnce({
        result: 'success',
        arguments: { current_stats: { downloaded_bytes: 5, uploaded_bytes: 6 } },
      })
      .mockRejectedValueOnce(new Error('timeout'));
    const { service, applySettings } = createService(0, {
      'session-get': ok({}),
      'session-stats': stats,
    });

    await service.updateSettings();
    await service.updateSettings();

    expect(applySettings).toHaveBeenCalledTimes(2);
    expect(lastApplied(applySettings)).toMatchObject({
      sessionDownloaded: 5,
      sessionUploaded: 6,
    });
  });

  it('carries the last counters into the echo that skips stats', async () => {
    const { service, sendAction, applySettings } = createService(0, {
      'session-get': ok({}),
      'session-stats': ok({ 'current-stats': { downloadedBytes: 1, uploadedBytes: 2 } }),
    });
    await service.updateSettings();
    sendAction.mockClear();

    await service.updateSettings(false);

    expect(methods(sendAction)).toEqual(['session-get']);
    expect(lastApplied(applySettings)).toMatchObject({ sessionDownloaded: 1, sessionUploaded: 2 });
  });

  it('rejects, and applies nothing, when session-get fails', async () => {
    const { service, sendAction, applySettings, transport } = createService(17, {
      'session-get': () => Promise.reject(new Error('401')),
    });

    await expect(service.updateSettings()).rejects.toThrow('401');

    expect(applySettings).not.toHaveBeenCalled();
    expect(methods(sendAction)).toEqual(['session-get']);
    // The known version is left alone by a failed read
    expect(transport.rpcVersion).toBe(17);
  });

  it('records rpc-version 0 when the daemon omits it', async () => {
    const { service, transport } = createService(17, { 'session-get': ok({}) });

    await service.updateSettings(false);

    expect(transport.rpcVersion).toBe(0);
  });
});

describe('SettingsService.updateSettings — defaults and edge values', () => {
  it('fills every field with its documented default from an empty session', async () => {
    const { service, applySettings } = createService(0, { 'session-get': ok({}) });

    await service.updateSettings(false);

    expect(lastApplied(applySettings)).toEqual({
      downloadSpeedLimit: 0,
      downloadSpeedLimitEnabled: false,
      uploadSpeedLimit: 0,
      uploadSpeedLimitEnabled: false,
      altSpeedEnabled: false,
      altDownloadSpeedLimit: 0,
      altUploadSpeedLimit: 0,
      downloadDir: '',
      downloadDirFreeSpace: undefined,
      blocklistEnabled: false,
      blocklistUrl: '',
      blocklistSize: 0,
      peerLimitGlobal: 200,
      peerLimitPerTorrent: 50,
      seedRatioLimit: 2,
      seedRatioLimited: false,
      idleSeedingLimit: 30,
      idleSeedingLimitEnabled: false,
      peerPort: 51413,
      peerPortRandomOnStart: false,
      portForwardingEnabled: false,
      encryption: 'preferred',
      dhtEnabled: true,
      pexEnabled: true,
      lpdEnabled: true,
      utpEnabled: true,
      incompleteDirEnabled: false,
      incompleteDir: '',
      renamePartialFiles: true,
      downloadQueueEnabled: true,
      downloadQueueSize: 5,
      seedQueueEnabled: false,
      seedQueueSize: 10,
      queueStalledEnabled: true,
      queueStalledMinutes: 30,
      startAddedTorrents: true,
      trashOriginalTorrentFiles: false,
      altSpeedTimeEnabled: false,
      altSpeedTimeBegin: 540,
      altSpeedTimeEnd: 1020,
      altSpeedTimeDay: 127,
      scriptTorrentDoneEnabled: false,
      scriptTorrentDoneFilename: '',
      scriptTorrentAddedEnabled: undefined,
      scriptTorrentAddedFilename: undefined,
      scriptTorrentDoneSeedingEnabled: undefined,
      scriptTorrentDoneSeedingFilename: undefined,
      defaultTrackers: undefined,
      sequentialDownloadDefault: undefined,
      preferredTransports: undefined,
      rpcVersion: 0,
      rpcVersionSemver: undefined,
      version: undefined,
    });
  });

  it('keeps false and 0 from the daemon rather than the defaults', async () => {
    const { service, applySettings } = createService(0, {
      'session-get': ok({
        'dht-enabled': false,
        'peer-limit-global': 0,
        'rename-partial-files': false,
        seedRatioLimit: 0,
        'alt-speed-time-day': 0,
      }),
    });

    await service.updateSettings(false);

    expect(lastApplied(applySettings)).toMatchObject({
      dhtEnabled: false,
      peerLimitGlobal: 0,
      renamePartialFiles: false,
      seedRatioLimit: 0,
      altSpeedTimeDay: 0,
    });
  });

  it.each([
    [{ 'download-dir-free-space': 1234 }, 1234],
    [{ download_dir_free_space: 0 }, 0],
    [{ 'download-dir-free-space': -1 }, undefined],
    [{}, undefined],
  ])('maps download-dir-free-space %j to %s', async (args, expected) => {
    const { service, applySettings } = createService(0, { 'session-get': ok(args) });

    await service.updateSettings(false);

    expect(lastApplied(applySettings).downloadDirFreeSpace).toBe(expected);
  });

  it('reads the 4.0 script and tracker fields', async () => {
    const { service, applySettings } = createService(0, {
      'session-get': ok({
        'rpc-version': 17,
        'script-torrent-added-enabled': true,
        'script-torrent-added-filename': '/a.sh',
        'script-torrent-done-seeding-enabled': false,
        'script-torrent-done-seeding-filename': '/b.sh',
        'default-trackers': 'udp://t\n',
      }),
    });

    await service.updateSettings(false);

    expect(lastApplied(applySettings)).toMatchObject({
      scriptTorrentAddedEnabled: true,
      scriptTorrentAddedFilename: '/a.sh',
      scriptTorrentDoneSeedingEnabled: false,
      scriptTorrentDoneSeedingFilename: '/b.sh',
      defaultTrackers: 'udp://t\n',
    });
  });
});

describe('SettingsService.getSessionStats', () => {
  it('normalizes a legacy camelCase answer', async () => {
    const { service } = createService(0, {
      'session-stats': ok({
        activeTorrentCount: 2,
        downloadSpeed: 300,
        pausedTorrentCount: 1,
        torrentCount: 3,
        uploadSpeed: 20,
        'cumulative-stats': {
          uploadedBytes: 1,
          downloadedBytes: 2,
          filesAdded: 3,
          sessionCount: 4,
          secondsActive: 5,
        },
        'current-stats': { uploadedBytes: 6 },
      }),
    });

    await expect(service.getSessionStats()).resolves.toEqual({
      activeTorrentCount: 2,
      downloadSpeed: 300,
      pausedTorrentCount: 1,
      torrentCount: 3,
      uploadSpeed: 20,
      cumulativeStats: {
        uploadedBytes: 1,
        downloadedBytes: 2,
        filesAdded: 3,
        sessionCount: 4,
        secondsActive: 5,
      },
      currentStats: {
        uploadedBytes: 6,
        downloadedBytes: 0,
        filesAdded: 0,
        sessionCount: 0,
        secondsActive: 0,
      },
    });
  });

  it('normalizes a snake_case answer and survives missing stats objects', async () => {
    const { service } = createService(0, {
      'session-stats': ok({
        active_torrent_count: 1,
        download_speed: 2,
        paused_torrent_count: 3,
        torrent_count: 4,
        upload_speed: 5,
        cumulative_stats: { seconds_active: 60, files_added: 7 },
      }),
    });

    const stats = await service.getSessionStats();

    expect(stats).toMatchObject({
      activeTorrentCount: 1,
      downloadSpeed: 2,
      pausedTorrentCount: 3,
      torrentCount: 4,
      uploadSpeed: 5,
    });
    expect(stats.cumulativeStats.secondsActive).toBe(60);
    expect(stats.cumulativeStats.filesAdded).toBe(7);
    expect(stats.currentStats.downloadedBytes).toBe(0);
  });
});

describe('SettingsService.getFreeSpace', () => {
  it('sends the path and reads a kebab answer', async () => {
    const { service, sendAction } = createService(0, {
      'free-space': ok({ path: '/data', 'size-bytes': 500, 'total-size': 1000 }),
    });

    await expect(service.getFreeSpace('/data')).resolves.toEqual({
      path: '/data',
      sizeBytes: 500,
      totalSize: 1000,
    });
    expect(sendAction).toHaveBeenCalledWith({ method: 'free-space', arguments: { path: '/data' } });
  });

  it('reads a snake answer', async () => {
    const { service } = createService(0, {
      'free-space': ok({ path: '/x', size_bytes: 7, total_size: 9 }),
    });

    await expect(service.getFreeSpace('/x')).resolves.toEqual({
      path: '/x',
      sizeBytes: 7,
      totalSize: 9,
    });
  });

  it('reports no total when the daemon is too old to send one', async () => {
    const { service } = createService(0, { 'free-space': ok({ path: '/x', 'size-bytes': 7 }) });

    const result = await service.getFreeSpace('/x');

    expect(result.sizeBytes).toBe(7);
    expect(result.totalSize).toBeUndefined();
  });

  it('propagates a refusal', async () => {
    const { service } = createService(0, {
      'free-space': () => Promise.reject(new Error('No such file')),
    });

    await expect(service.getFreeSpace('/nope')).rejects.toThrow('No such file');
  });
});

describe('SettingsService.getGroups', () => {
  it('asks for named groups only', async () => {
    const { service, sendAction } = createService(17, { 'group-get': ok({ group: [] }) });

    await service.getGroups(['a', 'b']);

    expect(sendAction).toHaveBeenCalledWith({
      method: 'group-get',
      arguments: { group: ['a', 'b'] },
    });
  });

  it('normalizes kebab and snake groups alike', async () => {
    const { service } = createService(17, {
      'group-get': ok({
        group: [
          {
            name: 'kebab',
            honorsSessionLimits: true,
            'speed-limit-down': 10,
            'speed-limit-down-enabled': true,
            'speed-limit-up': 20,
            'speed-limit-up-enabled': false,
          },
          {
            name: 'snake',
            honorsSessionLimits: false,
            speed_limit_down: 30,
            speed_limit_down_enabled: false,
            speed_limit_up: 40,
            speed_limit_up_enabled: true,
          },
        ],
      }),
    });

    await expect(service.getGroups()).resolves.toEqual([
      {
        name: 'kebab',
        honorsSessionLimits: true,
        speedLimitDown: 10,
        speedLimitDownEnabled: true,
        speedLimitUp: 20,
        speedLimitUpEnabled: false,
      },
      {
        name: 'snake',
        honorsSessionLimits: false,
        speedLimitDown: 30,
        speedLimitDownEnabled: false,
        speedLimitUp: 40,
        speedLimitUpEnabled: true,
      },
    ]);
  });

  it('answers an empty list when the daemon sends no group key', async () => {
    const { service } = createService(17, { 'group-get': ok({}) });

    await expect(service.getGroups()).resolves.toEqual([]);
  });
});

describe('SettingsService.setGroup', () => {
  it('sends only the name when nothing else is given, and no echo', async () => {
    const { service, sendAction } = createService(17);

    await expect(service.setGroup('g', {})).resolves.toBeUndefined();

    expect(sendAction).toHaveBeenCalledTimes(1);
    expect(sendAction).toHaveBeenCalledWith({ method: 'group-set', arguments: { name: 'g' } });
  });

  it('sends the speed limits under their kebab names, zeros and false included', async () => {
    const { service, sendAction } = createService(17);

    await service.setGroup('g', {
      speedLimitDown: 0,
      speedLimitDownEnabled: false,
      speedLimitUp: 5,
      speedLimitUpEnabled: true,
    });

    expect(sendAction).toHaveBeenCalledWith({
      method: 'group-set',
      arguments: {
        name: 'g',
        'speed-limit-down': 0,
        'speed-limit-down-enabled': false,
        'speed-limit-up': 5,
        'speed-limit-up-enabled': true,
      },
    });
  });

  it('refuses on a daemon known to be older than 4.0', async () => {
    const { service, sendAction } = createService(16);

    await expect(service.setGroup('g', { speedLimitUp: 1 })).rejects.toMatchObject({
      code: 'UNSUPPORTED_RPC_VERSION',
    });
    expect(sendAction).not.toHaveBeenCalled();
  });
});

describe('SettingsService.applySetting', () => {
  it('rejects an unknown setting without sending anything', async () => {
    const { service, sendAction } = createService(18);

    await expect(service.applySetting('setNoSuchThing', true)).rejects.toMatchObject({
      code: 'UNKNOWN_SETTING',
    });
    expect(sendAction).not.toHaveBeenCalled();
  });

  it('splits a list setting on commas', async () => {
    const { service, sendAction } = createService(18);

    await service.applySetting('setPreferredTransports', 'tcp,utp');

    expect(sendAction.mock.calls[0][0]).toEqual({
      method: 'session-set',
      arguments: { preferred_transports: ['tcp', 'utp'] },
    });
  });

  it('does not echo, and rejects, when the session-set is refused', async () => {
    const { service, sendAction, applySettings } = createService(0, {
      'session-set': () => Promise.reject(new Error('invalid argument')),
    });

    await expect(service.applySetting('setPexEnabled', false)).rejects.toThrow('invalid argument');

    expect(methods(sendAction)).toEqual(['session-set']);
    expect(applySettings).not.toHaveBeenCalled();
  });
});

describe('SettingsService.blocklistUpdate', () => {
  it('uses the long timeout, then re-reads settings with stats', async () => {
    const { service, sendAction, applySettings } = createService(0, {
      'blocklist-update': ok({ 'blocklist-size': 4242 }),
      'session-get': ok({ 'blocklist-size': 4242 }),
    });

    await expect(service.blocklistUpdate()).resolves.toEqual({ blocklistSize: 4242 });

    expect(sendAction.mock.calls[0]).toEqual([
      { method: 'blocklist-update' },
      undefined,
      BLOCKLIST_UPDATE_TIMEOUT,
    ]);
    expect(methods(sendAction)).toEqual(['blocklist-update', 'session-get', 'session-stats']);
    expect(lastApplied(applySettings).blocklistSize).toBe(4242);
  });

  it('reads a snake size and defaults to 0', async () => {
    const snake = createService(0, { 'blocklist-update': ok({ blocklist_size: 3 }) });
    await expect(snake.service.blocklistUpdate()).resolves.toEqual({ blocklistSize: 3 });

    const none = createService(0, { 'blocklist-update': ok({}) });
    await expect(none.service.blocklistUpdate()).resolves.toEqual({ blocklistSize: 0 });
  });

  it('rejects and skips the re-read when the update fails', async () => {
    const { service, sendAction } = createService(0, {
      'blocklist-update': () => Promise.reject(new Error('gateway')),
    });

    await expect(service.blocklistUpdate()).rejects.toThrow('gateway');
    expect(methods(sendAction)).toEqual(['blocklist-update']);
  });
});

describe('SettingsService.portTest — edges', () => {
  it('reads a kebab answer and defaults to closed', async () => {
    const open = createService(17, { 'port-test': ok({ 'port-is-open': true }) });
    await expect(open.service.portTest()).resolves.toBe(true);

    const silent = createService(17, { 'port-test': ok({}) });
    await expect(silent.service.portTest()).resolves.toBe(false);
  });

  it('sends no ip_protocol at rpc 18 when none is asked for', async () => {
    const { service, sendAction } = createService(18, { 'port-test': ok({ port_is_open: true }) });

    await service.portTest();

    expect(sendAction).toHaveBeenCalledWith({ method: 'port-test' });
  });

  it('sends no ip_protocol while the version is unknown', async () => {
    const { service, sendAction } = createService(0, { 'port-test': ok({}) });

    await service.portTest('ipv4');

    expect(sendAction).toHaveBeenCalledWith({ method: 'port-test' });
  });
});
