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

/**
 * GroupSubMenu.handleOpenChange starts a load on every open while `groups` is
 * still null, and never ignores an older answer. Open the submenu, leave it
 * before the slow first request returns, open it again: the second request
 * brings the list, then the first one fails, and the menu shows the list AND
 * "unexpectedError" together.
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
