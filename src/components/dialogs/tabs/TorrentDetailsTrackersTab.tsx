import React from 'react';
import type { TrackerStat } from '../../../bg/TorrentService';
import { getLocale, getMessage } from '../../../tools/i18n';
import relativeTime from '../../../tools/relativeTime';

interface TorrentDetailsTrackersTabProps {
  trackers: TrackerStat[];
  trackerListText: string;
  onTrackerListChange: (text: string) => void;
  /** trackerList editing needs Transmission 4.0+ (rpc 17); read-only below that */
  canEditTrackers: boolean;
}

function trackerHostname(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return url;
  }
}

const fromNow = (time: number): number => time - Math.floor(Date.now() / 1000);

// The server's clock can be ahead of this one: a past contact never reads as
// one to come, nor the other way round
const since = (time: number): string => relativeTime(Math.min(0, fromNow(time)));
const until = (time: number): string => relativeTime(Math.max(0, fromNow(time)));

const exactTime = (time: number): string => new Date(time * 1000).toLocaleString(getLocale());

/** What the tracker counts, without what it did not say (reported as -1) */
const counts = (tracker: TrackerStat): string =>
  (
    [
      ['DT_TRACKER_TIER', tracker.tier],
      ['OV_COL_SEEDS', tracker.seederCount],
      ['OV_COL_PEERS', tracker.leecherCount],
      ['DT_TRACKER_COMPLETED', tracker.downloadCount],
    ] as [string, number][]
  )
    .filter(([, count]) => count >= 0)
    .map(([key, count]) => `${getMessage(key)}: ${count}`)
    .join(', ');

const TorrentDetailsTrackersTab = ({
  trackers,
  trackerListText,
  onTrackerListChange,
  canEditTrackers,
}: TorrentDetailsTrackersTabProps) => (
  <>
    {trackers.length > 0 && (
      <ul className="tracker-list">
        {trackers.map((tracker) => (
          <li key={tracker.id} className={tracker.isBackup ? 'tracker-backup' : ''}>
            <strong title={tracker.announce}>{trackerHostname(tracker.announce)}</strong>
            {tracker.lastAnnounceResult && (
              <span className={tracker.lastAnnounceSucceeded ? 'tracker-ok' : 'tracker-failed'}>
                {tracker.lastAnnounceResult}
              </span>
            )}
            <span className="tracker-counts">{counts(tracker)}</span>
            {(tracker.lastAnnounceTime > 0 || tracker.nextAnnounceTime > 0) && (
              <span className="tracker-contacts">
                {tracker.lastAnnounceTime > 0 && (
                  <span title={exactTime(tracker.lastAnnounceTime)}>
                    {getMessage('DT_TRACKER_LAST')}: {since(tracker.lastAnnounceTime)}
                  </span>
                )}
                {tracker.nextAnnounceTime > 0 && (
                  <span title={exactTime(tracker.nextAnnounceTime)}>
                    {getMessage('DT_TRACKER_NEXT')}: {until(tracker.nextAnnounceTime)}
                  </span>
                )}
              </span>
            )}
          </li>
        ))}
      </ul>
    )}

    {canEditTrackers && (
      <label className="tracker-list-edit">
        <strong>{getMessage('DT_TRACKER_LIST')}</strong>
        <span>{getMessage('DT_TRACKER_LIST_HELP')}</span>
        <textarea
          dir="ltr"
          spellCheck={false}
          value={trackerListText}
          onChange={(e) => onTrackerListChange(e.target.value)}
        />
      </label>
    )}
  </>
);

export default TorrentDetailsTrackersTab;
