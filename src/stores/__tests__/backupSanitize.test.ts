import { describe, expect, it, vi } from 'vitest';
import { getConnectionChanges, sanitizeRestoreConfig } from '../backupSanitize';

describe('sanitizeRestoreConfig', () => {
  it('leaves no store behind that keeps following the storage', () => {
    // The first one in a page builds the default types from a store of its own
    const add = vi.mocked(chrome.storage.onChanged.addListener);
    const remove = vi.mocked(chrome.storage.onChanged.removeListener);
    add.mockClear();
    remove.mockClear();
    sanitizeRestoreConfig({ port: 9091 });
    expect(remove.mock.calls).toHaveLength(add.mock.calls.length);
  });

  it('drops a null where the setting holds an object', () => {
    const { config, droppedKeys } = sanitizeRestoreConfig({ selectedLabel: null });
    expect(config).toEqual({});
    expect(droppedKeys).toEqual(['selectedLabel']);
  });

  it('restores seed time rules switched off, and drops malformed ones', () => {
    // Each rule stops torrents: a backup restored next to another server, or
    // long after it was made, must not start doing that unasked
    const { config } = sanitizeRestoreConfig({
      seedTimeLimits: [
        { tracker: 'example.org', hours: 48, enabled: true },
        { tracker: 'example.org', hours: -1, enabled: true },
        'garbage',
      ],
    });

    expect(config.seedTimeLimits).toEqual([{ tracker: 'example.org', hours: 48, enabled: false }]);
  });

  it('drops seed time rules that are not a list', () => {
    const { config, droppedKeys } = sanitizeRestoreConfig({ seedTimeLimits: { a: 1 } });

    expect(config).toEqual({});
    expect(droppedKeys).toEqual(['seedTimeLimits']);
  });

  it('keeps known config keys, including credentials (cloud backup is intentional)', () => {
    const { config, droppedKeys } = sanitizeRestoreConfig({
      hostname: 'nas.local',
      port: 9091,
      ssl: true,
      login: 'admin',
      password: 'secret',
      configVersion: 2,
    });
    expect(config).toEqual({
      hostname: 'nas.local',
      port: 9091,
      ssl: true,
      login: 'admin',
      password: 'secret',
      configVersion: 2,
    });
    expect(droppedKeys).toEqual([]);
  });

  it('drops unknown and transient keys', () => {
    const { config, droppedKeys } = sanitizeRestoreConfig({
      hostname: 'nas.local',
      _notifiedIds: [1, 2],
      evilKey: 'payload',
    });
    expect(config).toEqual({ hostname: 'nas.local' });
    expect(droppedKeys.sort()).toEqual(['_notifiedIds', 'evilKey']);
  });

  it('drops every underscore-prefixed background key, whatever its name', () => {
    // The bookkeeping key was renamed once and the exclusion list was not
    // updated, which pushed every torrent hash on the server into backups
    const { config, droppedKeys } = sanitizeRestoreConfig({
      hostname: 'nas.local',
      _notifiedState: { url: 'x', completed: ['a'], known: ['a'] },
      _someFutureCache: 'whatever',
    });
    expect(config).toEqual({ hostname: 'nas.local' });
    expect(droppedKeys.sort()).toEqual(['_notifiedState', '_someFutureCache']);
  });

  it('drops a nested backup blob (sync-area key must not enter local storage)', () => {
    const { config, droppedKeys } = sanitizeRestoreConfig({
      hostname: 'nas.local',
      backup: '{"huge":"nested blob"}',
    });
    expect(config).toEqual({ hostname: 'nas.local' });
    expect(droppedKeys).toEqual(['backup']);
  });
});

describe('getConnectionChanges', () => {
  it('lists connection keys that differ', () => {
    const changes = getConnectionChanges(
      { hostname: 'evil.example', port: 9091, ssl: false },
      { hostname: 'nas.local', port: 9091, ssl: true, pathname: '/transmission/rpc' }
    );
    expect(changes).toEqual(['hostname: nas.local → evil.example', 'ssl: true → false']);
  });

  it('ignores keys absent from the restored blob', () => {
    expect(getConnectionChanges({}, { hostname: 'nas.local', port: 9091 })).toEqual([]);
  });

  it('flags a widened Web UI path and a swapped login', () => {
    // webPathname decides where the Basic-auth header is injected, so a backup
    // broadening it must be confirmed like a host change
    const changes = getConnectionChanges(
      { webPathname: '/', login: 'attacker' },
      { webPathname: '/transmission/web/', login: 'admin' }
    );
    expect(changes).toEqual(['webPathname: /transmission/web/ → /', 'login: admin → attacker']);
  });
});

/**
 * The type gate had no coverage at all: every value in the existing cases
 * already had the right type, so the check could be removed — or disabled by
 * its own silent catch in getDefaultTypes — with the file still green.
 */
describe('sanitizeRestoreConfig — value types', () => {
  it('drops a value whose type does not match the store default, and reports it', () => {
    // storageSet used to accept "9091", the per-key loader then discarded it,
    // and the restore still showed a green check
    const { config, droppedKeys } = sanitizeRestoreConfig({ port: '9091', hostname: 'nas.local' });

    expect(config.port).toBeUndefined();
    expect(droppedKeys).toContain('port');
    expect(config.hostname).toBe('nas.local');
  });

  it('drops a scalar where an array is expected', () => {
    const { config, droppedKeys } = sanitizeRestoreConfig({ folders: 'downloads' });

    expect(config.folders).toBeUndefined();
    expect(droppedKeys).toContain('folders');
  });

  it('keeps a correctly typed value of every shape', () => {
    const { config, droppedKeys } = sanitizeRestoreConfig({
      port: 9091,
      ssl: true,
      hostname: 'nas.local',
      folders: [],
    });

    expect(droppedKeys).toEqual([]);
    expect(config).toEqual({ port: 9091, ssl: true, hostname: 'nas.local', folders: [] });
  });

  it('drops a transient background key even though it is also off the allowlist', () => {
    const { config, droppedKeys } = sanitizeRestoreConfig({ _notifiedState: { known: [] } });

    expect(config._notifiedState).toBeUndefined();
    expect(droppedKeys).toContain('_notifiedState');
  });
});

describe('sanitizeRestoreConfig — numbers', () => {
  it('drops a port no address can hold, and reports it', () => {
    for (const port of [0, 70000, 90.5]) {
      const { config, droppedKeys } = sanitizeRestoreConfig({ port });
      expect(config).toEqual({});
      expect(droppedKeys).toEqual(['port']);
    }
    expect(sanitizeRestoreConfig({ port: 443 }).config).toEqual({ port: 443 });
  });

  it('brings a number within what the settings page accepts', () => {
    const { config, droppedKeys } = sanitizeRestoreConfig({
      uiUpdateInterval: 0,
      backgroundUpdateInterval: 10 * 24 * 3600 * 1000,
      diskLowPercent: 150,
      diskCriticalPercent: 2,
    });
    expect(config).toEqual({
      uiUpdateInterval: 100,
      backgroundUpdateInterval: 1440 * 60000,
      diskLowPercent: 99,
      diskCriticalPercent: 2,
    });
    expect(droppedKeys).toEqual([]);
  });
});
