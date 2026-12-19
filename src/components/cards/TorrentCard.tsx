import React from 'react';
import { observer } from 'mobx-react';
import TorrentContextMenu from '../menu/TorrentContextMenu';
import { useTorrentRow } from '../../hooks/useTorrentRow';
import progressClass from '../../tools/progressClass';
import stripBidiControls from '../../tools/stripBidiControls';
import { getMessage } from '../../tools/i18n';
import type { Torrent } from '../../types/stores';

interface TorrentCardProps {
  torrent: Torrent;
  /** 1-based position in the FULL list, not in the rendered window */
  position: number;
  total: number;
}

/** What there is to know next to the state: an error, or the figures that matter now */
const details = (torrent: Torrent): string[] => {
  if (torrent.hasError) return [torrent.errorMessage];
  if (torrent.isChecking) return [torrent.sizeWhenDoneStr];
  if (torrent.isCompleted) {
    return [torrent.sizeWhenDoneStr, `${getMessage('OV_COL_SHARED')}: ${torrent.sharedStr}`];
  }
  const figures = [`${torrent.haveStr} / ${torrent.sizeWhenDoneStr}`];
  if (torrent.isDownloading && torrent.eta >= 0) {
    figures.push(`${getMessage('OV_COL_ETA')}: ${torrent.etaStr}`);
  }
  return figures;
};

const TorrentCard = observer(({ torrent, position, total }: TorrentCardProps) => {
  const { handleSelect, handleStart, handleStop, handleDoubleClick, isStarting, isStopping } =
    useTorrentRow(torrent);

  const name = stripBidiControls(torrent.name);
  const state = progressClass(torrent);
  const isBusy = isStarting || isStopping;
  const action = getMessage(torrent.isStopped ? 'ML_START' : 'ML_STOP');

  return (
    <TorrentContextMenu torrentId={torrent.id}>
      <div
        className={`torrent-card ${state}${torrent.selected ? ' selected' : ''}`}
        id={String(torrent.id)}
        role="listitem"
        aria-posinset={position}
        aria-setsize={total}
        onDoubleClick={handleDoubleClick}
      >
        <input
          type="checkbox"
          checked={torrent.selected}
          onChange={handleSelect}
          aria-label={name}
        />
        <div className="torrent-card-body">
          <div className="line">
            <span className="name" title={[name, torrent.directory].filter(Boolean).join('\n')}>
              {name}
            </span>
            <span className="percent">{torrent.progressStr}</span>
          </div>
          <div
            className="bar"
            role="progressbar"
            aria-label={name}
            aria-valuenow={parseFloat(torrent.progressStr) || 0}
            aria-valuemin={0}
            aria-valuemax={100}
          >
            <div style={{ width: torrent.progressStr }} />
          </div>
          <div className="line facts">
            <span className="state">{torrent.stateText}</span>
            {/* bdi: in a right-to-left page, "1 MB / 2 MB" would come out shuffled */}
            {/* A tracker's warning is no error: it stays in the tooltip */}
            <span className="details" title={torrent.errorMessage || undefined}>
              {details(torrent).map((text, i) => (
                <bdi key={i}>{text}</bdi>
              ))}
            </span>
            {torrent.downloadSpeedStr && (
              <span className="rate down">
                <bdi>{torrent.downloadSpeedStr}</bdi>
              </span>
            )}
            {torrent.uploadSpeedStr && (
              <span className="rate up">
                <bdi>{torrent.uploadSpeedStr}</bdi>
              </span>
            )}
          </div>
        </div>
        <button
          type="button"
          className={`toggle ${torrent.isStopped ? 'start' : 'pause'}${isBusy ? ' btn-loading' : ''}`}
          title={action}
          aria-label={`${action}: ${name}`}
          disabled={isBusy}
          onClick={torrent.isStopped ? handleStart : handleStop}
        />
      </div>
    </TorrentContextMenu>
  );
});

export default TorrentCard;
