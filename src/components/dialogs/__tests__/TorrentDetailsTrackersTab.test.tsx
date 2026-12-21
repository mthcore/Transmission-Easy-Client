import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup, fireEvent } from '@testing-library/react';
import relativeTime from '../../../tools/relativeTime';
import TorrentDetailsTrackersTab from '../tabs/TorrentDetailsTrackersTab';

/**
 * The trackers come with numbers the daemon reports as -1 when it does not
 * know them — a tracker never announced to, or one that answered nothing. Shown
 * raw, "-1 seeds" reads as a real figure and a broken tracker looks populated.
 *
 * Announce URLs come from the torrent file, so they are not guaranteed to parse.
 * The hostname is shown because a full announce URL is far too wide, and a URL
 * that cannot be parsed has to fall back to its own text rather than take the
 * tab down.
 *
 * Editing the list needs Transmission 4.0: below that the daemon rejects it, so
 * the trackers stay and the editor does not appear at all.
 */

afterEach(cleanup);

function tracker(overrides: Record<string, unknown> = {}) {
  return {
    id: 1,
    announce: 'https://tracker.example.org:443/announce',
    tier: 0,
    seederCount: 12,
    leecherCount: 3,
    lastAnnounceResult: 'Success',
    lastAnnounceSucceeded: true,
    isBackup: false,
    downloadCount: 40,
    lastAnnounceTime: 0,
    nextAnnounceTime: 0,
    ...overrides,
  };
}

function draw(props: Record<string, unknown> = {}) {
  const onTrackerListChange = vi.fn();
  render(
    <TorrentDetailsTrackersTab
      trackers={[tracker()] as never}
      trackerListText="https://tracker.example.org/announce"
      onTrackerListChange={onTrackerListChange}
      canEditTrackers
      {...props}
    />
  );
  return { onTrackerListChange };
}

const item = () => document.querySelector('li');
const text = (selector: string) => item()?.querySelector(selector)?.textContent;
const editor = () => document.querySelector('textarea');

describe('TorrentDetailsTrackersTab — the trackers', () => {
  it('shows the hostname, and keeps the whole announce URL in the tooltip', () => {
    draw();

    expect(text('strong')).toBe('tracker.example.org');
    expect(item()?.querySelector('strong')?.title).toBe('https://tracker.example.org:443/announce');
  });

  it('falls back to the raw text for an announce URL that will not parse', () => {
    draw({ trackers: [tracker({ announce: 'not a url at all' })] });

    expect(text('strong')).toBe('not a url at all');
  });

  it('leaves out a count the daemon does not know', () => {
    // -1 means "not known yet". Printed raw it reads as a real figure.
    draw({ trackers: [tracker({ seederCount: -1, leecherCount: -1, downloadCount: -1 })] });

    expect(text('.tracker-counts')).toBe('DT_TRACKER_TIER: 0');
  });

  it('shows a genuine zero as zero, not as unknown', () => {
    // A tracker that answered with no peers is different from one that has not
    // answered
    draw({ trackers: [tracker({ seederCount: 0, leecherCount: 0 })] });

    expect(text('.tracker-counts')).toBe(
      'DT_TRACKER_TIER: 0, OV_COL_SEEDS: 0, OV_COL_PEERS: 0, DT_TRACKER_COMPLETED: 40'
    );
  });

  it('tells an answer from a failure, whatever the words', () => {
    draw();
    expect(text('.tracker-ok')).toBe('Success');

    cleanup();
    draw({
      trackers: [tracker({ lastAnnounceResult: 'Timed out', lastAnnounceSucceeded: false })],
    });
    expect(text('.tracker-failed')).toBe('Timed out');
  });

  it('says nothing of a tracker that has not answered yet', () => {
    draw({ trackers: [tracker({ lastAnnounceResult: '', lastAnnounceSucceeded: false })] });

    expect(text('.tracker-failed')).toBeUndefined();
  });

  it('shows when the tracker was and will be contacted', () => {
    const now = Math.floor(Date.now() / 1000);
    const times = { lastAnnounceTime: now - 300, nextAnnounceTime: now + 1500 + 30 };
    draw({ trackers: [tracker(times)] });

    expect(text('.tracker-contacts')).toBe(
      `DT_TRACKER_LAST: ${relativeTime(-300)}DT_TRACKER_NEXT: ${relativeTime(1500)}`
    );
  });

  it('never dates a past contact in the future when the clocks disagree', () => {
    const now = Math.floor(Date.now() / 1000);
    const times = { lastAnnounceTime: now + 120, nextAnnounceTime: now - 120 };
    draw({ trackers: [tracker(times)] });

    expect(text('.tracker-contacts')).toBe(
      `DT_TRACKER_LAST: ${relativeTime(0)}DT_TRACKER_NEXT: ${relativeTime(0)}`
    );
  });

  it('says nothing of a contact that never happened or is not planned', () => {
    draw();

    expect(text('.tracker-contacts')).toBeUndefined();
  });

  it('marks a backup tracker, which is not being announced to', () => {
    draw({ trackers: [tracker({ isBackup: true })] });

    expect(item()?.className).toContain('tracker-backup');
  });

  it('lists every tracker the torrent has', () => {
    draw({ trackers: [tracker(), tracker({ id: 2, announce: 'udp://other.example:80' })] });

    expect(document.querySelectorAll('li')).toHaveLength(2);
  });

  it('shows no list for a torrent with no trackers', () => {
    draw({ trackers: [] });

    expect(document.querySelector('ul')).toBeNull();
  });
});

describe('TorrentDetailsTrackersTab — editing the list', () => {
  it('hides the editor on a daemon older than 4.0, leaving the trackers readable', () => {
    // The daemon rejects the edit, so offering it would let the user type a
    // list and then be told no.
    draw({ canEditTrackers: false });

    expect(editor()).toBeNull();
    expect(item()).not.toBeNull();
  });

  it('reports what is typed rather than keeping its own copy', () => {
    const { onTrackerListChange } = draw();
    fireEvent.change(editor()!, { target: { value: 'udp://a\n\nudp://b' } });

    expect(onTrackerListChange).toHaveBeenCalledWith('udp://a\n\nudp://b');
  });
});
