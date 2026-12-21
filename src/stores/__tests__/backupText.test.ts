import { describe, it, expect, vi, beforeEach } from 'vitest';
import loadConfig from '../../tools/loadConfig';
import { configKeys } from '../ConfigStore';
import { parseBackup, readBackup } from '../backupText';

/**
 * A backup is what is in storage, and storage still carries the traces of
 * the move to version 2: switches stored as 0 and 1, and the old names next to
 * the new ones. Restored, such a backup lost the switches the user had turned
 * off, and listed the old names as settings it had to skip.
 */

let local: Record<string, unknown>;

beforeEach(() => {
  local = {};
  vi.mocked(chrome.storage.local.get).mockImplementation(((
    keys: string | string[] | null,
    cb: (items: Record<string, unknown>) => void
  ) => {
    const wanted = keys === null ? Object.keys(local) : ([] as string[]).concat(keys);
    cb(Object.fromEntries(wanted.filter((key) => key in local).map((key) => [key, local[key]])));
  }) as never);
  vi.mocked(chrome.storage.local.set).mockImplementation(((
    items: Record<string, unknown>,
    cb: () => void
  ) => {
    Object.assign(local, structuredClone(items));
    cb();
  }) as never);
});

describe('a backup made after an old install was upgraded', () => {
  it('gives back the switches it had turned off', async () => {
    local = {
      useSSL: 0,
      ip: 'nas',
      requireAuthentication: 0,
      guiPath: '/transmission/web/',
      showSpeedGraph: 0,
      treeViewContextMenu: 0,
      showFreeSpace: 0,
    };
    await loadConfig(configKeys);

    const { config, droppedKeys } = parseBackup(await readBackup());

    expect(config).toMatchObject({
      hostname: 'nas',
      ssl: false,
      authenticationRequired: false,
      webPathname: '/transmission/web/',
      showSpeedGraph: false,
      treeViewContextMenu: false,
      showFreeSpace: false,
    });
    expect(droppedKeys).toEqual([]);
  });

  it('stores the switches as switches once upgraded', async () => {
    local = { ip: 'nas', treeViewContextMenu: 0 };
    await loadConfig(configKeys);
    expect(local.treeViewContextMenu).toBe(false);
  });

  it('still reads one made before that, with 0 and 1 under version 2', () => {
    const { config, droppedKeys } = parseBackup(
      JSON.stringify({ configVersion: 2, hostname: 'nas', showFreeSpace: 1, useSSL: 1 })
    );
    expect(config).toMatchObject({ hostname: 'nas', showFreeSpace: true });
    expect(droppedKeys).toEqual([]);
  });

  it('migrates a version 1 backup without reporting its old names', () => {
    const { config, droppedKeys } = parseBackup(
      JSON.stringify({ ip: 'nas', useSSL: 1, requireAuthentication: 1, folderList: [] })
    );
    expect(config).toMatchObject({ hostname: 'nas', ssl: true, authenticationRequired: true });
    expect(droppedKeys).toEqual([]);
  });
});
