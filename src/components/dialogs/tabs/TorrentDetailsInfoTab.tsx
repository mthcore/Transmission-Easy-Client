import React, { useState } from 'react';
import { observer } from 'mobx-react';
import { formatBytes } from '../../../tools/format';
import type { TorrentDetailData } from '../../../bg/TorrentService';
import { timeUnits } from '../../../tools/getEta';
import progressClass from '../../../tools/progressClass';
import showError from '../../../tools/showError';
import withoutEllipsis from '../../../tools/withoutEllipsis';
import { getLocale, getMessage } from '../../../tools/i18n';
import type { Torrent } from '../../../types/stores';

interface TorrentDetailsInfoTabProps {
  torrent: Torrent;
  details: TorrentDetailData | null;
}

function formatDuration(seconds: number): string {
  if (seconds <= 0) return '-';
  // The units of the ETA row, so that both read the same
  const units = timeUnits();
  const d = Math.floor(seconds / 86400);
  const h = Math.floor((seconds % 86400) / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const parts: string[] = [];
  if (d > 0) parts.push(`${d}${units[1]}`);
  if (h > 0) parts.push(`${h}${units[2]}`);
  if (m > 0) parts.push(`${m}${units[3]}`);
  return parts.length > 0 ? parts.join(' ') : `< 1${units[3]}`;
}

function formatDate(timestamp: number): string {
  if (timestamp <= 0) return '-';
  return new Date(timestamp * 1000).toLocaleDateString(getLocale());
}

const partOf = (part: string | number, whole: string | number): string =>
  getMessage('partOf', [String(part), String(whole)]);

/** A label and its value; nothing at all when there is no value to show */
const Row = ({
  label,
  value,
  wide,
  children,
}: {
  label: string;
  value?: string | number | null;
  wide?: boolean;
  children?: React.ReactNode;
}) =>
  value ? (
    <div className={wide ? 'wide' : undefined}>
      <dt>{label}</dt>
      <dd>
        {/* bdi: in a right-to-left page, "1 MB / 2 MB" would come out shuffled */}
        <bdi>{value}</bdi>
        {children}
      </dd>
    </div>
  ) : null;

const CopyHashButton = ({ hash }: { hash: string }) => {
  const [copied, setCopied] = useState(false);
  const handleClick = () => {
    const failed = (err: Error) => showError(getMessage('OV_FL_ERROR') || 'Copy failed', err);
    if (!navigator.clipboard) {
      failed(new Error('Clipboard unavailable'));
      return;
    }
    navigator.clipboard.writeText(hash).then(() => setCopied(true), failed);
  };
  return (
    <button type="button" onClick={handleClick}>
      {getMessage(copied ? 'diagnosticCopied' : 'copyHash')}
    </button>
  );
};

const TorrentDetailsInfoTab = observer(({ torrent, details }: TorrentDetailsInfoTabProps) => {
  const ratio =
    torrent.downloaded > 0
      ? (torrent.uploaded / torrent.downloaded).toFixed(3)
      : torrent.uploaded > 0
        ? '∞'
        : '0.000';

  // The list only carries seeds/peers while the Seeds/Peers columns are shown
  // — trackerStats is far too heavy to poll otherwise — so with the default
  // column set this dialog rendered "N / 0". The details request always asks
  // for trackerStats, which makes it the reliable source here. Same rule as
  // normalizeTorrent: every tracker scrapes the SAME swarm, so take the max.
  const swarm = details?.trackerStats?.length
    ? details.trackerStats.reduce(
        (acc, tracker) => ({
          seeds: Math.max(acc.seeds, tracker.seederCount),
          peers: Math.max(acc.peers, tracker.leecherCount),
        }),
        { seeds: 0, peers: 0 }
      )
    : { seeds: torrent.seeds, peers: torrent.peers };

  const isPartial = !!torrent.sizeWhenDone && torrent.sizeWhenDone !== torrent.size;
  const size = torrent.isCompleted
    ? torrent.sizeWhenDoneStr
    : partOf(torrent.haveStr, torrent.sizeWhenDoneStr);

  return (
    <>
      {torrent.errorMessage && <p className="props-error">{torrent.errorMessage}</p>}

      <div className={`props-summary ${progressClass(torrent)}`}>
        <div className="line">
          <strong>{torrent.stateText}</strong>
          <span className="figures">
            <bdi>{size}</bdi>
            {torrent.eta >= 0 && (
              <bdi>
                {getMessage('OV_COL_ETA')}: {torrent.etaStr}
              </bdi>
            )}
            {torrent.etaIdleStr && (
              <bdi>
                {getMessage('DT_ETA_IDLE')}: {torrent.etaIdleStr}
              </bdi>
            )}
          </span>
          {torrent.downloadSpeedStr && (
            <span className="rate down" title={getMessage('OV_COL_DOWNSPD')}>
              <bdi>{torrent.downloadSpeedStr}</bdi>
            </span>
          )}
          {torrent.uploadSpeedStr && (
            <span className="rate up" title={getMessage('OV_COL_UPSPD')}>
              <bdi>{torrent.uploadSpeedStr}</bdi>
            </span>
          )}
          <strong>{torrent.progressStr}</strong>
        </div>
        <div className="bar">
          <div style={{ width: torrent.progressStr }} />
        </div>
      </div>

      <div className="props-groups">
        <section>
          <h3>{getMessage('groupTransfer')}</h3>
          <dl>
            <Row label={getMessage('OV_COL_DOWNLOADED')} value={torrent.downloadedStr} />
            <Row label={getMessage('OV_COL_UPPED')} value={torrent.uploadedStr} />
            <Row label={getMessage('OV_COL_SHARED')} value={ratio} />
            <Row
              label={getMessage('OV_COL_SEEDS')}
              value={partOf(torrent.activeSeeds, swarm.seeds)}
            />
            <Row
              label={getMessage('OV_COL_PEERS')}
              value={
                partOf(torrent.activePeers, swarm.peers) +
                (torrent.peersConnected != null ? ` (${torrent.peersConnected})` : '')
              }
            />
            {details && details.corruptEver > 0 && (
              <Row label={getMessage('DT_CORRUPT')} value={formatBytes(details.corruptEver)} />
            )}
            {details && details.secondsDownloading > 0 && (
              <Row
                label={getMessage('DT_TIME_DOWNLOADING')}
                value={formatDuration(details.secondsDownloading)}
              />
            )}
            {details && details.secondsSeeding > 0 && (
              <Row
                label={getMessage('DT_TIME_SEEDING')}
                value={formatDuration(details.secondsSeeding)}
              />
            )}
          </dl>
        </section>
        <section>
          <h3>{getMessage('groupDates')}</h3>
          <dl>
            <Row label={getMessage('OV_COL_DATE_ADDED')} value={torrent.addedTimeStr} />
            {torrent.startDateStr !== '-' && (
              <Row label={getMessage('OV_COL_STARTED')} value={torrent.startDateStr} />
            )}
            <Row label={getMessage('OV_COL_ACTIVITY')} value={torrent.activityDateStr} />
            <Row
              label={withoutEllipsis(getMessage('OV_COL_DATE_COMPLETED'))}
              value={torrent.completedTimeStr}
            />
            {details && details.dateCreated > 0 && (
              <Row label={getMessage('DT_DATE_CREATED')} value={formatDate(details.dateCreated)} />
            )}
          </dl>
        </section>
      </div>

      <section>
        <h3>{getMessage('groupContent')}</h3>
        <dl className="props-content">
          <Row label={getMessage('OV_COL_SIZE')} value={torrent.sizeStr} />
          {isPartial && <Row label={getMessage('toDownload')} value={torrent.sizeWhenDoneStr} />}
          <Row label={getMessage('fileCount')} value={details?.fileCount} />
          {details && details.pieceCount > 0 && (
            <Row
              label={getMessage('DT_PIECES')}
              value={`${details.pieceCount} × ${formatBytes(details.pieceSize)}`}
            />
          )}
          <Row label={getMessage('primaryMimeType')} value={details?.primaryMimeType} />
          <Row label={getMessage('DT_CREATOR')} value={details?.creator} />
          <Row label={getMessage('OV_COL_LABEL')} value={torrent.labelsStr} />
          {torrent.isPrivate && (
            <Row label={getMessage('DT_PRIVATE')} value={getMessage('optionYes')} />
          )}
          <Row label={getMessage('DT_COMMENT')} value={details?.comment} wide />
          <Row label={getMessage('DT_WEBSEEDS')} value={details?.webseeds.join(', ')} wide />
          <Row label={getMessage('path')} value={torrent.directory} wide />
          <Row label="Hash" value={torrent.hash} wide>
            {torrent.hash && <CopyHashButton hash={torrent.hash} />}
          </Row>
        </dl>
      </section>
    </>
  );
});

export default TorrentDetailsInfoTab;
