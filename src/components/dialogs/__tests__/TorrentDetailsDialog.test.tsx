import { describe, it, expect, vi, afterEach } from 'vitest';
import React from 'react';
import { render, screen, cleanup, fireEvent, act } from '@testing-library/react';
import TorrentDetailsDialog from '../TorrentDetailsDialog';
import RootStoreCtx from '../../../tools/rootStoreCtx';

/**
 * The tabs are covered on their own. What this pins is the wiring they cannot
 * see: that the fields are seeded from the torrent's OWN limits rather than
 * from defaults, that there is nothing to apply until something has changed,
 * and that only the request that changed is sent.
 *
 * Seeding is the part that silently misbehaves — a tab that opens on zeros and
 * is then applied would wipe a torrent's limits without the user typing
 * anything.
 */

afterEach(cleanup);

const DETAILS = {
  // The info tab renders first, so the fixture carries the fields it walks
  webseeds: [],
  labels: [],
  trackerList: 'udp://a',
  trackerStats: [],
  seedRatioMode: 0,
  seedRatioLimit: 2,
  seedIdleMode: 0,
  seedIdleLimit: 30,
  peersFrom: null,
  honorsSessionLimits: false,
  downloadLimited: true,
  downloadLimit: 750,
  uploadLimited: false,
  uploadLimit: 90,
  peerLimit: 45,
};

const TORRENT = {
  id: 7,
  name: 'ubuntu.iso',
  sizeStr: '1 GB',
  sizeWhenDoneStr: '1 GB',
  progressStr: '50%',
  downloadedStr: '500 MB',
  uploadedStr: '0 B',
  downloaded: 500,
  uploaded: 0,
  activeSeeds: 1,
  seeds: 2,
  activePeers: 1,
  peers: 2,
  downloadSpeedStr: '0 B/s',
  uploadSpeedStr: '0 B/s',
  etaStr: '',
  etaIdleStr: '',
  stateText: 'Downloading',
  addedTimeStr: '',
  completedTimeStr: '',
  activityDateStr: '',
  startDateStr: '',
  size: 1,
};

function makeRootStore() {
  return {
    client: {
      settings: { features: { trackerList: true } },
      getPeers: vi.fn().mockResolvedValue([]),
      getTorrentDetails: vi.fn().mockResolvedValue(DETAILS),
      setTrackerList: vi.fn().mockResolvedValue(undefined),
      setSeedLimits: vi.fn().mockResolvedValue(undefined),
      setTorrentLimits: vi.fn().mockResolvedValue(undefined),
    },
    config: {
      detailPeerWidths: {},
      setDetailPeerWidths: vi.fn(),
    },
  };
}

async function openTab(name: string | RegExp, torrent: object = TORRENT) {
  const rootStore = makeRootStore();
  await act(async () => {
    render(
      <RootStoreCtx.Provider value={rootStore as never}>
        <TorrentDetailsDialog dialogStore={{ close: vi.fn(), torrent } as never} />
      </RootStoreCtx.Provider>
    );
  });
  fireEvent.click(screen.getByRole('tab', { name }));
  return rootStore.client;
}

const numberFields = () =>
  Array.from(document.querySelectorAll<HTMLInputElement>('input[type="number"]'));
const type = (index: number, value: string) =>
  fireEvent.change(numberFields()[index], { target: { value } });

const applyButton = () => screen.getByText<HTMLButtonElement>('DLG_BTN_APPLY');
const apply = () =>
  act(async () => {
    fireEvent.click(applyButton());
  });

describe('TorrentDetailsDialog — its tabs', () => {
  it('offers nothing to apply where there is nothing to edit', async () => {
    await openTab('DT_TAB_INFO');
    expect(screen.queryByText('DLG_BTN_APPLY')).toBeNull();

    fireEvent.click(screen.getByRole('tab', { name: 'OV_COL_PEERS (0)' }));
    expect(screen.queryByText('DLG_BTN_APPLY')).toBeNull();
  });

  it('goes from one to the next with the arrow keys', async () => {
    await openTab('DT_TAB_INFO');

    fireEvent.keyDown(screen.getByRole('tab', { selected: true }), { key: 'ArrowLeft' });

    const last = screen.getByRole('tab', { name: 'panelLimits' });
    expect(last).toHaveAttribute('aria-selected', 'true');
    expect(document.activeElement).toBe(last);
  });
});

describe('TorrentDetailsDialog — the limits', () => {
  it('seeds the fields from the torrent, not from defaults', async () => {
    await openTab('panelLimits');

    expect(numberFields().map((input) => input.value)).toEqual(['750', '90', '45', '2', '30']);
    const checks = screen.getAllByRole<HTMLInputElement>('checkbox').map((box) => box.checked);
    expect(checks).toEqual([true, false, false]);
  });

  it('has nothing to apply until something has changed', async () => {
    await openTab('panelLimits');
    expect(applyButton()).toBeDisabled();

    type(0, '800');
    expect(applyButton()).toBeEnabled();

    fireEvent.click(screen.getByText('DLG_BTN_CANCEL'));
    expect(numberFields()[0].value).toBe('750');
    expect(applyButton()).toBeDisabled();
  });

  it('sends the six speed limits together, and leaves seeding alone', async () => {
    const client = await openTab('panelLimits');
    type(2, '60');
    await apply();

    expect(client.setTorrentLimits).toHaveBeenCalledTimes(1);
    expect(client.setTorrentLimits).toHaveBeenCalledWith([7], {
      honorsSessionLimits: false,
      downloadLimited: true,
      downloadLimit: 750,
      uploadLimited: false,
      uploadLimit: 90,
      peerLimit: 60,
    });
    expect(client.setSeedLimits).not.toHaveBeenCalled();
    // Sent: there is nothing more to apply
    expect(applyButton()).toBeDisabled();
  });

  it('sends the seeding limits alone when only they changed', async () => {
    const client = await openTab('panelLimits');
    fireEvent.change(document.querySelectorAll('select')[0], { target: { value: '1' } });
    await apply();

    expect(client.setSeedLimits).toHaveBeenCalledWith([7], 1, 2, 0, 30);
    expect(client.setTorrentLimits).not.toHaveBeenCalled();
  });

  it('offers again only what was refused', async () => {
    const client = await openTab('panelLimits');
    client.setSeedLimits.mockRejectedValueOnce(new Error('refused'));
    type(2, '60');
    fireEvent.change(document.querySelectorAll('select')[0], { target: { value: '2' } });
    await apply();
    expect(applyButton()).toBeEnabled();

    await apply();
    expect(client.setTorrentLimits).toHaveBeenCalledTimes(1);
    expect(client.setSeedLimits).toHaveBeenCalledTimes(2);
    expect(applyButton()).toBeDisabled();
  });
});

describe('TorrentDetailsDialog — the trackers', () => {
  it('applies an edited list once, then reads the trackers again', async () => {
    const client = await openTab('DT_TAB_TRACKERS (0)');
    expect(applyButton()).toBeDisabled();

    fireEvent.change(document.querySelector('textarea')!, { target: { value: 'udp://b' } });
    await apply();

    expect(client.setTrackerList).toHaveBeenCalledWith([7], 'udp://b');
    expect(client.getTorrentDetails).toHaveBeenCalledTimes(2);
    expect(applyButton()).toBeDisabled();
  });

  it('has nothing to apply on a daemon that does not let the list be edited', async () => {
    const client = await openTab('DT_TAB_INFO');
    client.settings.features.trackerList = false;
    fireEvent.click(screen.getByRole('tab', { name: 'DT_TAB_TRACKERS (0)' }));

    expect(screen.queryByText('DLG_BTN_APPLY')).toBeNull();
  });
});

describe('TorrentDetailsDialog — after a daemon restart while open', () => {
  /**
   * Numeric ids are session scoped. When id 7 comes back as another torrent,
   * the dialog used to show that one while its forms still held the first
   * one's limits — and Apply wrote them onto the wrong torrent.
   */
  function renderWith(torrent: object, close: () => void, rootStore: object) {
    return (
      <RootStoreCtx.Provider value={rootStore as never}>
        <TorrentDetailsDialog dialogStore={{ close, torrent } as never} />
      </RootStoreCtx.Provider>
    );
  }

  it('addresses writes by the hash captured at open', async () => {
    const client = await openTab('panelLimits', { ...TORRENT, hashString: 'aaa7' });
    type(0, '800');
    await apply();

    expect(client.setTorrentLimits).toHaveBeenCalledWith(['aaa7'], expect.any(Object));
  });

  it('closes when its id now belongs to a different torrent', async () => {
    const rootStore = makeRootStore();
    const close = vi.fn();
    let view!: ReturnType<typeof render>;
    await act(async () => {
      view = render(renderWith({ ...TORRENT, hashString: 'aaa7' }, close, rootStore));
    });
    expect(close).not.toHaveBeenCalled();

    await act(async () => {
      view.rerender(renderWith({ ...TORRENT, hashString: 'OTHER' }, close, rootStore));
    });

    expect(close).toHaveBeenCalled();
  });
});
