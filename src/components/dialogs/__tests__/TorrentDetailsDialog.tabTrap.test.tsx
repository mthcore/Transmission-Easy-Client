import { describe, it, expect, vi, afterEach } from 'vitest';
import React from 'react';
import { render, screen, cleanup, fireEvent, act } from '@testing-library/react';
import TorrentDetailsDialog from '../TorrentDetailsDialog';
import RootStoreCtx from '../../../tools/rootStoreCtx';

/**
 * The focus trap of useDialog wraps Tab only when focus is on the LAST control
 * it counts. It counts every <button>, including the inactive tabs of the
 * roving tablist, which carry tabindex="-1" and are skipped by the browser.
 *
 * On the Peers tab there is nothing focusable below the tablist and no footer,
 * so the last control counted is the inactive "Limits" tab. Tab pressed on the
 * active "Peers" tab is therefore not trapped: the browser skips the -1 tabs
 * and focus leaves the modal for the page behind it.
 */

afterEach(cleanup);

const DETAILS = {
  webseeds: [],
  labels: [],
  trackerList: '',
  trackerStats: [],
  seedRatioMode: 0,
  seedRatioLimit: 2,
  seedIdleMode: 0,
  seedIdleLimit: 30,
  peersFrom: null,
  honorsSessionLimits: true,
  downloadLimited: false,
  downloadLimit: 0,
  uploadLimited: false,
  uploadLimit: 0,
  peerLimit: 50,
};

const TORRENT = {
  id: 7,
  name: 'ubuntu.iso',
  hashString: 'abc',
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

describe('TorrentDetailsDialog — keyboard focus stays inside', () => {
  it('wraps Tab from the active tab when nothing follows it', async () => {
    const rootStore = {
      client: {
        settings: { features: { trackerList: true } },
        getPeers: vi.fn().mockResolvedValue([]),
        getTorrentDetails: vi.fn().mockResolvedValue(DETAILS),
        setTrackerList: vi.fn(),
        setSeedLimits: vi.fn(),
        setTorrentLimits: vi.fn(),
      },
      config: { detailPeerWidths: {}, setDetailPeerWidths: vi.fn() },
    };
    await act(async () => {
      render(
        <RootStoreCtx.Provider value={rootStore as never}>
          <TorrentDetailsDialog dialogStore={{ close: vi.fn(), torrent: TORRENT } as never} />
        </RootStoreCtx.Provider>
      );
    });
    const peersTab = screen.getByRole('tab', { name: /OV_COL_PEERS/ });
    fireEvent.click(peersTab);
    peersTab.focus();
    // Nothing tabbable follows the active tab: the rest of the tablist is -1
    const tabbable = Array.from(
      document.querySelectorAll<HTMLElement>('[role="dialog"] button, [role="dialog"] input')
    ).filter((el) => el.tabIndex >= 0 && !el.hasAttribute('disabled'));
    expect(tabbable[tabbable.length - 1]).toBe(peersTab);

    const notPrevented = fireEvent.keyDown(peersTab, { key: 'Tab' });

    // Trapped: the handler takes the key and puts focus back at the start
    expect(notPrevented).toBe(false);
    expect(document.activeElement).not.toBe(peersTab);
  });
});
