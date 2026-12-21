import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent, act } from '@testing-library/react';

vi.mock('../../menu/TorrentContextMenu', () => ({
  default: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));
vi.mock('../../SortMenu', () => ({ default: () => null }));
vi.mock('../../../tools/i18n', () => ({
  getMessage: (key: string, values?: string[]) => [key, ...(values ?? [])].join(' '),
}));

const store = vi.hoisted(() => ({
  flushTorrentList: vi.fn(),
  createFileList: vi.fn(),
  createDialog: vi.fn(),
  isRefreshing: false,
  client: {
    torrents: new Map<number, unknown>(),
    torrentsStart: vi.fn((_ids: number[]) => Promise.resolve()),
    torrentsStop: vi.fn((_ids: number[]) => Promise.resolve()),
  },
  torrentList: {
    sortedTorrents: [] as unknown[],
    visibleCount: 0,
    _selectedIdsSet: new Set<number>(),
    selectedIds: [] as number[],
    isSelectedAll: false,
    toggleSelectAll: vi.fn(),
    addSelectedId: vi.fn(),
    addMultipleSelectedId: vi.fn(),
    removeSelectedId: vi.fn(),
  },
}));
vi.mock('../../../hooks/useRootStore', () => ({ default: () => store }));

import TorrentCards from '../TorrentCards';

const torrent = (state: Record<string, unknown> = {}) => ({
  id: 7,
  name: 'debian.iso',
  directory: '/data',
  hasError: false,
  errorMessage: '',
  isChecking: false,
  isCompleted: false,
  isSeeding: false,
  isStopped: false,
  isDownloading: true,
  progressStr: '64.0%',
  stateText: 'Downloading',
  haveStr: '506 MB',
  sizeWhenDoneStr: '790 MB',
  sharedStr: '0.10',
  eta: 46,
  etaStr: '46s',
  downloadSpeedStr: '6.2 MB/s',
  uploadSpeedStr: '',
  ...state,
});

const draw = (...list: ReturnType<typeof torrent>[]) => {
  store.torrentList.sortedTorrents = list;
  store.torrentList.visibleCount = list.length;
  store.client.torrents = new Map(list.map((one) => [one.id, one]));
  return render(<TorrentCards />);
};
const card = () => screen.getAllByRole('listitem')[0];

afterEach(cleanup);
beforeEach(() => {
  vi.clearAllMocks();
  store.torrentList.selectedIds = [];
});

describe('TorrentCard', () => {
  it('says how far a download is, how long is left and how fast it goes', () => {
    draw(torrent());

    expect(card().textContent).toContain('506 MB / 790 MB');
    expect(card().textContent).toContain('OV_COL_ETA: 46s');
    expect(card().querySelector('.rate.down')?.textContent).toBe('6.2 MB/s');
    expect(card().querySelector('.rate.up')).toBeNull();
  });

  it('leaves out an estimate the daemon does not have', () => {
    draw(torrent({ eta: -1, etaStr: '∞' }));

    expect(card().textContent).not.toContain('OV_COL_ETA');
  });

  it('gives the size and the ratio once complete', () => {
    draw(torrent({ isCompleted: true, isSeeding: true, isDownloading: false }));

    expect(card().textContent).toContain('OV_COL_SHARED: 0.10');
    expect(card().className).toContain('seeding');
  });

  it('spells an error out', () => {
    draw(torrent({ hasError: true, errorMessage: 'Error: no data', isStopped: true }));

    expect(card().textContent).toContain('Error: no data');
    expect(card().className).toContain('error');
  });

  it('keeps the warning of a tracker in the tooltip', () => {
    draw(torrent({ errorMessage: 'tracker says hello' }));

    expect(card().textContent).not.toContain('hello');
    expect(screen.getByTitle('tracker says hello')).toBeTruthy();
  });

  it('cannot be fooled by a name that hides its extension', () => {
    draw(torrent({ name: 'photo\u202Egnp.exe' }));

    expect(card().textContent).toContain('photognp.exe');
  });

  it('stops what runs and starts what is stopped', async () => {
    draw(torrent(), torrent({ id: 8, name: 'b.iso', isStopped: true }));
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'ML_STOP: debian.iso' }));
      fireEvent.click(screen.getByRole('button', { name: 'ML_START: b.iso' }));
    });

    expect(store.client.torrentsStop).toHaveBeenCalledExactlyOnceWith([7]);
    expect(store.client.torrentsStart).toHaveBeenCalledExactlyOnceWith([8]);
  });

  it('opens the files on a double click, but not from its controls', () => {
    draw(torrent());
    fireEvent.doubleClick(screen.getByRole('checkbox', { name: 'debian.iso' }));
    expect(store.createFileList).not.toHaveBeenCalled();
    fireEvent.doubleClick(card());

    expect(store.createFileList).toHaveBeenCalledExactlyOnceWith(7);
  });
});

describe('TorrentCards', () => {
  it('draws only what is in view, and states the real count', () => {
    draw(...Array.from({ length: 2000 }, (_, id) => torrent({ id, name: `t${id}` })));

    expect(screen.getAllByRole('listitem').length).toBeLessThan(100);
    expect(card().getAttribute('aria-setsize')).toBe('2000');
    expect(card().getAttribute('aria-posinset')).toBe('1');
  });

  it('says so when nothing matches, but not when there is nothing to match', () => {
    draw();
    expect(screen.queryByText('noMatchingTorrents')).toBeNull();
    cleanup();
    store.client.torrents = new Map([[1, {}]]);
    render(<TorrentCards />);

    expect(screen.getByText('noMatchingTorrents')).toBeTruthy();
  });
});

describe('ListBar', () => {
  it('offers nothing to do without a selection', () => {
    draw(torrent());

    expect(screen.queryByRole('button', { name: 'ML_REMOVE' })).toBeNull();
    fireEvent.click(screen.getByRole('checkbox', { name: 'selectAll' }));
    expect(store.torrentList.toggleSelectAll).toHaveBeenCalledOnce();
  });

  it('counts the selection and acts on it, asking before it removes', () => {
    store.torrentList.selectedIds = [7, 9];
    draw(torrent());

    expect(screen.getByText('selectedCount 2')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'ML_START' }));
    fireEvent.click(screen.getByRole('button', { name: 'ML_STOP' }));
    fireEvent.click(screen.getByRole('button', { name: 'ML_REMOVE' }));
    expect(store.client.torrentsStart).toHaveBeenCalledWith([7, 9]);
    expect(store.client.torrentsStop).toHaveBeenCalledWith([7, 9]);
    expect(store.createDialog).toHaveBeenCalledExactlyOnceWith({
      type: 'removeConfirm',
      torrentIds: [7, 9],
    });
  });
});
