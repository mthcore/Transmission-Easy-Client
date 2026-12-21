import { describe, it, expect, vi, beforeEach } from 'vitest';
import loadConfig, { LEGACY_KEYS } from '../loadConfig';

/**
 * The whole upgrade, through a storage that keeps what is written: what an
 * install of the old extension left behind must come out as the settings of
 * this one, and only once.
 */

let storage: Record<string, unknown>;

/** The keys of ConfigStore that matter here, as BgStore asks for them */
const configKeys = [
  'hostname',
  'ssl',
  'port',
  'pathname',
  'webPathname',
  'authenticationRequired',
  'login',
  'password',
  'showActiveCountBadge',
  'showDownloadCompleteNotifications',
  'backgroundUpdateInterval',
  'uiUpdateInterval',
  'hideSeedingTorrents',
  'hideFinishedTorrents',
  'showSpeedGraph',
  'selectDownloadCategoryAfterPutTorrentFromContextMenu',
  'treeViewContextMenu',
  'putDefaultPathInContextMenu',
  'badgeColor',
  'showFreeSpace',
  'folders',
  'selectedLabel',
  'configVersion',
];

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(chrome.storage.local.get).mockImplementation(((
    query: string | string[] | null,
    cb: (items: Record<string, unknown>) => void
  ) => {
    const keys =
      query === null ? Object.keys(storage) : typeof query === 'string' ? [query] : query;
    const result: Record<string, unknown> = {};
    for (const key of keys) if (key in storage) result[key] = structuredClone(storage[key]);
    cb(result);
  }) as never);
  vi.mocked(chrome.storage.local.set).mockImplementation(((
    items: Record<string, unknown>,
    cb?: () => void
  ) => {
    Object.assign(storage, structuredClone(items));
    cb?.();
  }) as never);
});

/** What the 2015-2019 extension wrote, with its own defaults */
const LEGACY = {
  useSSL: 1,
  ip: '192.168.1.2',
  port: 9091,
  path: 'transmission/rpc',
  guiPath: 'transmission/web/',
  requireAuthentication: 0,
  displayActiveTorrentCountIcon: 0,
  showNotificationOnDownloadCompleate: 1,
  backgroundUpdateInterval: 120000,
  popupUpdateInterval: 2000,
  hideSeedStatusItem: 1,
  hideFnishStatusItem: 0,
  showSpeedGraph: 0,
  selectDownloadCategoryOnAddItemFromContextMenu: 1,
  treeViewContextMenu: 1,
  showDefaultFolderContextMenuItem: 0,
  badgeColor: '255,0,0,1',
  showFreeSpace: 0,
  login: 'admin',
  password: 'pw',
  folderList: [
    ['0', '/data/films', 'Films'],
    ['0', '/data/series', ''],
  ],
  selectedLabel: { label: 'ALL', custom: 1 },
};

describe('loadConfig — from the old extension', () => {
  it('renames and retypes every setting', async () => {
    storage = structuredClone(LEGACY);
    const config = await loadConfig(configKeys);

    expect(config).toMatchObject({
      configVersion: 2,
      ssl: true,
      hostname: '192.168.1.2',
      port: 9091,
      pathname: 'transmission/rpc',
      webPathname: 'transmission/web/',
      authenticationRequired: false,
      showActiveCountBadge: false,
      showDownloadCompleteNotifications: true,
      backgroundUpdateInterval: 120000,
      uiUpdateInterval: 2000,
      hideSeedingTorrents: true,
      hideFinishedTorrents: false,
      showSpeedGraph: false,
      selectDownloadCategoryAfterPutTorrentFromContextMenu: true,
      treeViewContextMenu: true,
      putDefaultPathInContextMenu: false,
      badgeColor: '255,0,0,1',
      showFreeSpace: false,
      login: 'admin',
      password: 'pw',
      folders: [
        { path: '/data/films', name: 'Films' },
        { path: '/data/series', name: '' },
      ],
      selectedLabel: { label: 'ALL', custom: true },
    });
  });

  it('stores the result, so it runs once', async () => {
    storage = structuredClone(LEGACY);
    await loadConfig(configKeys);
    expect(storage.configVersion).toBe(2);
    expect(storage.hostname).toBe('192.168.1.2');

    vi.mocked(chrome.storage.local.set).mockClear();
    storage.ip = 'changed-by-nobody';
    const again = await loadConfig(configKeys);
    expect(chrome.storage.local.set).not.toHaveBeenCalled();
    expect(again.hostname).toBe('192.168.1.2');
  });

  it('only gives back the keys asked for, old names left out', async () => {
    storage = structuredClone(LEGACY);
    const config = await loadConfig(configKeys);
    for (const key of LEGACY_KEYS) {
      if (!configKeys.includes(key)) expect(config).not.toHaveProperty(key);
    }
  });

  it('leaves a new install with nothing but its version', async () => {
    storage = {};
    const config = await loadConfig(configKeys);
    expect(config).toEqual({ configVersion: 2 });
  });

  it('keeps going past a folder list of the wrong shape', async () => {
    storage = { ip: 'nas', folderList: 'oops' };
    const config = await loadConfig(configKeys);
    expect(config.hostname).toBe('nas');
    expect(config).not.toHaveProperty('folders');
  });

  it('turns the 0 and 1 of a migrated install into switches, even at version 2', async () => {
    storage = { configVersion: 2, showSpeedGraph: 1, treeViewContextMenu: 0, showFreeSpace: 1 };
    const config = await loadConfig(configKeys);
    expect(config).toMatchObject({
      showSpeedGraph: true,
      treeViewContextMenu: false,
      showFreeSpace: true,
    });
  });
});
