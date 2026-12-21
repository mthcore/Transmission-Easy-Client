import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { destroy } from 'mobx-state-tree';
import ConfigStore, { configKeys, type IConfigStore } from '../ConfigStore';

beforeEach(() => {
  vi.mocked(chrome.storage.local.set).mockImplementation(((_data: unknown, cb?: () => void) =>
    cb?.()) as never);
});

let config: IConfigStore | null = null;

afterEach(() => {
  if (config) destroy(config);
  config = null;
  vi.clearAllMocks();
});

function create(snapshot: Record<string, unknown> = {}) {
  config = ConfigStore.create(snapshot);
  const listener = vi.mocked(chrome.storage.onChanged.addListener).mock.calls.slice(-1)[0][0] as (
    changes: Record<string, chrome.storage.StorageChange>,
    namespace: string
  ) => void;
  return { config, listener };
}

describe('ConfigStore — pass 2', () => {
  it('holds every key the settings page writes', () => {
    for (const key of [
      'hostname',
      'port',
      'ssl',
      'pathname',
      'webPathname',
      'authenticationRequired',
      'login',
      'password',
      'theme',
      'layout',
      'language',
      'uiUpdateInterval',
      'backgroundUpdateInterval',
      'diskLowPercent',
      'diskCriticalPercent',
      'badgeColor',
      'folders',
      'seedTimeLimits',
    ]) {
      expect(configKeys).toContain(key);
    }
  });

  it('goes back to the default for a key removed from storage', () => {
    const { config, listener } = create({
      port: 8080,
      theme: 'dark',
      folders: [{ name: 'a', path: '/a' }],
    });
    listener(
      {
        port: { oldValue: 8080 },
        theme: { oldValue: 'dark' },
        folders: { oldValue: [] },
      },
      'local'
    );
    expect(config.port).toBe(9091);
    expect(config.theme).toBe('system');
    expect(config.folders).toHaveLength(0);
  });

  it('ignores a value of the wrong type from another context, and keeps the rest', () => {
    const { config, listener } = create();
    listener(
      {
        theme: { newValue: 'purple' },
        port: { newValue: '9092' },
        hostname: { newValue: 'nas' },
      },
      'local'
    );
    expect(config.theme).toBe('system');
    expect(config.port).toBe(9091);
    expect(config.hostname).toBe('nas');
  });

  it('writes a folder and a seed rule list the store takes back as they were', async () => {
    const { config } = create();
    const folders = [{ name: 'Films', path: '/data/films' }];
    const seedTimeLimits = [{ tracker: 'example.org', hours: 48, enabled: true }];
    await config.setOptions({ folders, seedTimeLimits, uiUpdateInterval: 2500 });

    expect(config.folders.toJSON()).toEqual(folders);
    expect(config.seedTimeLimits.toJSON()).toEqual(seedTimeLimits);
    expect(chrome.storage.local.set).toHaveBeenCalledWith(
      { folders, seedTimeLimits, uiUpdateInterval: 2500 },
      expect.any(Function)
    );
  });

  it('builds the URL of an IPv6 server with its port and path', () => {
    const { config } = create({ hostname: 'fd00::2', port: 9092, ssl: false, pathname: 'rpc' });
    expect(config.url).toBe('http://[fd00::2]:9092/rpc');
  });
});
