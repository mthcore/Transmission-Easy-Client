import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent, act } from '@testing-library/react';

const showError = vi.hoisted(() => vi.fn());
vi.mock('../../../tools/showError', () => ({ default: showError }));

const store = vi.hoisted(() => ({
  createDialog: vi.fn(),
  createFileList: vi.fn(),
  torrentList: {
    selectedIds: [] as number[],
    resetSelectedIds: vi.fn(),
    addSelectedId: vi.fn(),
  },
  client: undefined as unknown,
}));
vi.mock('../../../hooks/useRootStore', () => ({ default: () => store }));

import TorrentContextMenu from '../TorrentContextMenu';

afterEach(cleanup);

const FEATURES = { labels: true, groups: true, sequentialDownload: true };

function torrent(overrides: Record<string, unknown> = {}) {
  return {
    name: 'ubuntu.iso',
    magnetLink: 'magnet:?xt=urn:btih:abc',
    hash: 'abc',
    directory: '/downloads',
    labelsStr: 'linux, iso',
    actions: ['start', 'stop', 'recheck', 'forcestart'],
    sequentialDownload: false,
    ...overrides,
  };
}

function makeClient(torrents: Record<number, ReturnType<typeof torrent>>, features = FEATURES) {
  return {
    settings: { features },
    torrents: new Map<number, unknown>(Object.entries(torrents).map(([id, t]) => [Number(id), t])),
    torrentsStart: vi.fn().mockResolvedValue(undefined),
    torrentsForceStart: vi.fn().mockResolvedValue(undefined),
    torrentsStop: vi.fn().mockResolvedValue(undefined),
    torrentsRecheck: vi.fn().mockResolvedValue(undefined),
    reannounce: vi.fn().mockResolvedValue(undefined),
    torrentsQueueTop: vi.fn().mockResolvedValue(undefined),
    torrentsQueueUp: vi.fn().mockResolvedValue(undefined),
    torrentsQueueDown: vi.fn().mockResolvedValue(undefined),
    torrentsQueueBottom: vi.fn().mockResolvedValue(undefined),
    setTorrentGroup: vi.fn().mockResolvedValue(undefined),
    setSequentialDownload: vi.fn().mockResolvedValue(undefined),
    setBandwidthPriority: vi.fn().mockResolvedValue(undefined),
    getGroups: vi.fn().mockResolvedValue([{ name: 'seedbox' }, { name: 'slow' }]),
  };
}

let client: ReturnType<typeof makeClient>;

beforeEach(() => {
  showError.mockClear();
  store.createDialog.mockClear();
  store.createFileList.mockClear();
  client = makeClient({ 1: torrent() });
  store.client = client;
  store.torrentList.selectedIds = [1];
});

function open() {
  render(
    <TorrentContextMenu torrentId={1}>
      <span data-testid="row">row</span>
    </TorrentContextMenu>
  );
  fireEvent.contextMenu(screen.getByTestId('row'));
}

function openSub(label: string) {
  const trigger = screen
    .getAllByRole('menuitem')
    .find((item) => item.textContent?.startsWith(label));
  if (!trigger) throw new Error(`No submenu trigger starting with "${label}"`);
  fireEvent.click(trigger);
  fireEvent.pointerDown(trigger);
  fireEvent.keyDown(trigger, { key: 'Enter' });
  return screen.getAllByRole('menuitem').map((item) => item.textContent ?? '');
}

const flush = () => act(() => new Promise((resolve) => setTimeout(resolve, 0)));

describe('TorrentContextMenu — run state entries act on the whole selection', () => {
  it.each([
    ['ML_START', 'torrentsStart'],
    ['startNow', 'torrentsForceStart'],
    ['ML_STOP', 'torrentsStop'],
    ['ML_FORCE_RECHECK', 'torrentsRecheck'],
  ] as const)('%s calls %s with every selected id', (label, method) => {
    client = makeClient({ 1: torrent(), 2: torrent({ name: 'b' }) });
    store.client = client;
    store.torrentList.selectedIds = [1, 2];
    open();
    fireEvent.click(screen.getByText(label));

    expect(client[method]).toHaveBeenCalledWith([1, 2]);
  });

  it('skips a selected id the client no longer knows when gathering actions', () => {
    store.torrentList.selectedIds = [1, 99];
    client = makeClient({ 1: torrent({ actions: ['stop'] }) });
    store.client = client;
    open();

    expect(screen.queryByText('ML_START')).toBeNull();
    expect(screen.getByText('ML_STOP')).toBeInTheDocument();
  });
});

describe('TorrentContextMenu — the extra submenu', () => {
  it('rename opens the dialog with the torrent name and a copy of the selection', () => {
    open();
    openSub('extra');
    fireEvent.click(screen.getByText('rename'));

    expect(store.createDialog).toHaveBeenCalledWith({
      type: 'rename',
      path: 'ubuntu.iso',
      torrentIds: [1],
    });
    const passed = store.createDialog.mock.calls[0][0].torrentIds;
    expect(passed).not.toBe(store.torrentList.selectedIds);
  });

  it('move opens the dialog on the first torrent directory', () => {
    open();
    openSub('extra');
    fireEvent.click(screen.getByText('move'));

    expect(store.createDialog).toHaveBeenCalledWith({
      type: 'move',
      directory: '/downloads',
      torrentIds: [1],
    });
  });

  it('move falls back to an empty directory when the daemon gave none', () => {
    client = makeClient({ 1: torrent({ directory: undefined }) });
    store.client = client;
    open();
    openSub('extra');
    fireEvent.click(screen.getByText('move'));

    expect(store.createDialog.mock.calls[0][0].directory).toBe('');
  });

  it('labels opens the dialog with the current labels', () => {
    open();
    openSub('extra');
    fireEvent.click(screen.getByText('OV_COL_LABEL'));

    expect(store.createDialog).toHaveBeenCalledWith({
      type: 'setLabels',
      currentLabels: 'linux, iso',
      torrentIds: [1],
    });
  });

  it('copy name writes the torrent name to the clipboard', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    try {
      open();
      openSub('extra');
      fireEvent.click(screen.getByText('copyName'));
      expect(writeText).toHaveBeenCalledWith('ubuntu.iso');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('copy hash writes the hash to the clipboard', () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    try {
      open();
      openSub('extra');
      fireEvent.click(screen.getByText('copyHash'));
      expect(writeText).toHaveBeenCalledWith('abc');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('reannounce goes to the whole selection', () => {
    store.torrentList.selectedIds = [1, 2];
    client = makeClient({ 1: torrent(), 2: torrent() });
    store.client = client;
    open();
    openSub('extra');
    fireEvent.click(screen.getByText('reannounce'));

    expect(client.reannounce).toHaveBeenCalledWith([1, 2]);
  });

  it('sequential download turns on when the first torrent has it off', () => {
    open();
    const items = openSub('extra');
    expect(items).toContain('sequentialDownload');
    fireEvent.click(screen.getByText('sequentialDownload'));

    expect(client.setSequentialDownload).toHaveBeenCalledWith([1], true);
  });

  it('sequential download shows a tick and turns off when it is on', () => {
    client = makeClient({ 1: torrent({ sequentialDownload: true }) });
    store.client = client;
    open();
    openSub('extra');
    fireEvent.click(screen.getByText('✓ sequentialDownload'));

    expect(client.setSequentialDownload).toHaveBeenCalledWith([1], false);
  });

  it('hides sequential download on a daemon that cannot do it', () => {
    client = makeClient({ 1: torrent() }, { ...FEATURES, sequentialDownload: false });
    store.client = client;
    open();

    expect(openSub('extra')).not.toContain('sequentialDownload');
  });

  it('hides the feature entries before the daemon settings are known', () => {
    client = makeClient({ 1: torrent() });
    (client as { settings?: unknown }).settings = undefined;
    store.client = client;
    open();
    const items = openSub('extra');

    expect(items).not.toContain('OV_COL_LABEL');
    expect(items).not.toContain('sequentialDownload');
    expect(items.some((text) => text.startsWith('bandwidthGroup'))).toBe(false);
  });

  it('picking a named group puts the whole selection in it', async () => {
    store.torrentList.selectedIds = [1, 2];
    client = makeClient({ 1: torrent(), 2: torrent() });
    store.client = client;
    open();
    openSub('extra');
    fireEvent.click(screen.getByText(/bandwidthGroup/));
    await flush();
    fireEvent.click(screen.getByText('slow'));

    expect(client.setTorrentGroup).toHaveBeenCalledWith([1, 2], 'slow');
  });

  it('shows loading while the group list is on its way', () => {
    client.getGroups.mockReturnValueOnce(new Promise(() => {}));
    open();
    openSub('extra');
    fireEvent.click(screen.getByText(/bandwidthGroup/));

    expect(screen.getByText('loading')).toBeInTheDocument();
  });

  it('does not fetch the groups again on a second open once they arrived', async () => {
    open();
    openSub('extra');
    const trigger = screen.getByText(/bandwidthGroup/);
    fireEvent.click(trigger);
    await flush();
    fireEvent.keyDown(screen.getByText('noBandwidthGroup'), { key: 'ArrowLeft' });
    fireEvent.click(trigger);
    await flush();

    expect(client.getGroups).toHaveBeenCalledTimes(1);
  });
});

describe('TorrentContextMenu — queue and priority', () => {
  it.each([
    ['queueTop', 'torrentsQueueTop'],
    ['up', 'torrentsQueueUp'],
    ['down', 'torrentsQueueDown'],
    ['queueBottom', 'torrentsQueueBottom'],
  ] as const)('%s calls %s', (label, method) => {
    open();
    openSub('OV_COL_ORDER');
    fireEvent.click(screen.getByText(label));

    expect(client[method]).toHaveBeenCalledWith([1]);
  });

  it.each([
    ['MF_HIGH', 1],
    ['MF_NORMAL', 0],
    ['MF_LOW', -1],
  ] as const)('%s sets bandwidth priority %s', (label, level) => {
    open();
    openSub('FI_COL_PRIO');
    fireEvent.click(screen.getByText(label));

    expect(client.setBandwidthPriority).toHaveBeenCalledWith([1], level);
  });
});

describe('TorrentContextMenu — single torrent views', () => {
  it('opens the file list of the torrent', () => {
    open();
    fireEvent.click(screen.getByText('showFileList'));

    expect(store.createFileList).toHaveBeenCalledWith(1);
  });

  it('opens the details dialog of the torrent', () => {
    open();
    fireEvent.click(screen.getByText('properties'));

    expect(store.createDialog).toHaveBeenCalledWith({ type: 'torrentDetails', torrentId: 1 });
  });

  it('offers neither for a multiple selection', () => {
    store.torrentList.selectedIds = [1, 2];
    client = makeClient({ 1: torrent(), 2: torrent() });
    store.client = client;
    open();

    expect(screen.queryByText('showFileList')).toBeNull();
    expect(screen.queryByText('properties')).toBeNull();
  });

  it.each(['rename', 'magnetUri', 'move', 'OV_COL_LABEL'])(
    '%s opens nothing when the selected torrent is gone from the client',
    (label) => {
      store.torrentList.selectedIds = [5];
      open();
      openSub('extra');
      fireEvent.click(screen.getByText(label));

      expect(store.createDialog).not.toHaveBeenCalled();
    }
  );
});

/**
 * Every open of the submenu loads the groups until they are known. Left before
 * a slow first request returned and opened again, it showed the list of the
 * second one, then "unexpectedError" beside it once the first one failed.
 */
describe('TorrentContextMenu — a stale group request', () => {
  it('cannot flag an error over a list that a later request brought', async () => {
    let rejectFirst!: (err: Error) => void;
    client.getGroups
      .mockImplementationOnce(
        () =>
          new Promise((_resolve, reject) => {
            rejectFirst = reject;
          })
      )
      .mockResolvedValueOnce([{ name: 'seedbox' }]);
    open();
    openSub('extra');
    const trigger = screen.getByText(/bandwidthGroup/);
    fireEvent.click(trigger);
    fireEvent.keyDown(screen.getByText('noBandwidthGroup'), { key: 'ArrowLeft' });
    fireEvent.click(trigger);
    await flush();
    expect(screen.getByText('seedbox')).toBeInTheDocument();

    rejectFirst(new Error('timed out'));
    await flush();

    expect(client.getGroups).toHaveBeenCalledTimes(2);
    expect(screen.queryByText('unexpectedError')).toBeNull();
  });
});
