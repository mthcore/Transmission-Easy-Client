import { observable, runInAction } from 'mobx';
import { vi } from 'vitest';
import type { IRootStore } from '../../../../stores/RootStore';
import { DAEMON_KEYS } from '../settingKeys';

const CONFIG = {
  hostname: 'nas.local',
  port: 9091,
  ssl: true,
  pathname: '/transmission/rpc',
  webPathname: '',
  authenticationRequired: true,
  login: 'user',
  password: 'secret',
  theme: 'system',
  layout: 'classic',
  language: '',
  showSpeedGraph: true,
  showFreeSpace: true,
  hideSeedingTorrents: false,
  hideFinishedTorrents: false,
  uiUpdateInterval: 1000,
  showDownloadCompleteNotifications: true,
  diskSpaceNotification: false,
  diskLowPercent: 5,
  diskCriticalPercent: 1,
  backgroundUpdateInterval: 120000,
  showActiveCountBadge: true,
  badgeColor: '0,0,0,0.40',
  folders: [
    { name: 'Films', path: '/data/films' },
    { name: '', path: '/data/series' },
  ],
  treeViewContextMenu: true,
  putDefaultPathInContextMenu: true,
  selectDownloadCategoryAfterPutTorrentFromContextMenu: false,
  seedTimeLimits: [{ tracker: 'example.org', hours: 48, enabled: true }],
};

const SETTINGS = {
  daemonVersionStr: 'Transmission 4.1.0 (RPC 18)',
  features: {
    defaultTrackers: true,
    scriptTorrentAdded: true,
    groups: true,
    sequentialDownload: true,
    portTestIpProtocol: true,
    preferredTransports: true,
  },
  blocklistSize: 12,
  startAddedTorrents: true,
  sequentialDownloadDefault: false,
  trashOriginalTorrentFiles: false,
  incompleteDir: '/incomplete',
  incompleteDirEnabled: true,
  renamePartialFiles: true,
  downloadQueueSize: 5,
  downloadQueueEnabled: true,
  seedQueueSize: 10,
  seedQueueEnabled: false,
  queueStalledMinutes: 30,
  queueStalledEnabled: true,
  defaultTrackers: '',
  seedRatioLimit: 2,
  seedRatioLimited: true,
  idleSeedingLimit: 30,
  idleSeedingLimitEnabled: false,
  peerPort: 51413,
  peerPortRandomOnStart: false,
  portForwardingEnabled: true,
  utpEnabled: true,
  preferredTransports: 'utp,tcp',
  peerLimitGlobal: 200,
  peerLimitPerTorrent: 50,
  encryption: 'preferred',
  dhtEnabled: true,
  pexEnabled: true,
  lpdEnabled: false,
  blocklistUrl: 'https://example.org/list',
  blocklistEnabled: true,
  altSpeedTimeBegin: 1380,
  altSpeedTimeEnd: 420,
  altSpeedTimeDay: 62,
  altSpeedTimeEnabled: true,
  scriptTorrentAddedFilename: '',
  scriptTorrentAddedEnabled: false,
  scriptTorrentDoneFilename: '/done.sh',
  scriptTorrentDoneEnabled: true,
  scriptTorrentDoneSeedingFilename: '',
  scriptTorrentDoneSeedingEnabled: false,
};

const GROUP = {
  name: 'slow',
  honorsSessionLimits: true,
  speedLimitDown: 100,
  speedLimitDownEnabled: true,
  speedLimitUp: 50,
  speedLimitUpEnabled: false,
};

type Setter = (value: unknown) => Promise<unknown>;

interface Overrides {
  config?: Partial<typeof CONFIG>;
  settings?: Partial<typeof SETTINGS> | null;
}

/**
 * The two stores the settings page writes to. A write is applied, as the real
 * ones do, so a saved edit stops being one; every daemon write is logged in
 * order, as [key, value].
 */
export default function fakeStore({ config = {}, settings = {} }: Overrides = {}) {
  const sent: [string, unknown][] = [];
  const setters: Record<string, Setter> = {};
  const configStore = observable({ ...CONFIG, ...config });
  const daemon = observable({
    settings: settings === null ? undefined : { ...SETTINGS, ...settings },
  });
  const groups = [{ ...GROUP }];

  for (const key of DAEMON_KEYS) {
    setters[`set${key[0].toUpperCase()}${key.slice(1)}`] = vi.fn((value: unknown) => {
      sent.push([key, value]);
      runInAction(() => Object.assign(daemon.settings!, { [key]: value }));
      return Promise.resolve();
    });
  }

  const setOptions = vi.fn((patch: Record<string, unknown>) => {
    runInAction(() => Object.assign(configStore, patch));
    return Promise.resolve();
  });
  const client = Object.assign(setters, {
    updateSettings: vi.fn(() => Promise.resolve()),
    portTest: vi.fn((_ipProtocol?: 'ipv4' | 'ipv6') => Promise.resolve(true)),
    blocklistUpdate: vi.fn(() => Promise.resolve({ blocklistSize: 12 })),
    getGroups: vi.fn(() => Promise.resolve(groups.map((group) => ({ ...group })))),
    setSessionGroup: vi.fn((name: string, options: object) => {
      const group = groups.find((other) => other.name === name);
      if (group) Object.assign(group, options);
      else groups.push({ ...GROUP, speedLimitDownEnabled: false, name, ...options });
      return Promise.resolve();
    }),
  });
  Object.defineProperty(client, 'settings', { get: () => daemon.settings });

  const syncClient = vi.fn(() => Promise.resolve());
  return {
    rootStore: {
      config: Object.assign(configStore, { setOptions }),
      client,
      syncClient,
    } as unknown as IRootStore,
    config: configStore,
    daemon,
    client: client as typeof client & Record<string, ReturnType<typeof vi.fn>>,
    sent,
    setOptions,
    syncClient,
  };
}
