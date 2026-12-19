import type { MouseEvent } from 'react';
import React, { useCallback } from 'react';
import { observer } from 'mobx-react';
import SpeedContextMenu from './menu/SpeedMenu';
import SpaceWatcher from './SpaceWatcher';
import useRootStore from '../hooks/useRootStore';
import report from '../tools/reportAction';
import { getMessage } from '../tools/i18n';

// A plain click opens the menu of the speed limits. It is a context menu, so the
// click is passed on as the one it listens to, from the top of the bar: the menu
// stays attached to that point, and would cover the speeds from any lower.
const openLimits = (e: MouseEvent<HTMLButtonElement>) => {
  const { left, top } = e.currentTarget.getBoundingClientRect();
  const bar = e.currentTarget.closest('.status-panel');
  e.currentTarget.dispatchEvent(
    new window.MouseEvent('contextmenu', {
      bubbles: true,
      cancelable: true,
      clientX: left,
      clientY: bar ? bar.getBoundingClientRect().top : top,
    })
  );
};

const SpeedButton = ({ idle, children }: { idle: boolean; children: React.ReactNode }) => (
  <button
    type="button"
    className={idle ? 'speed-value idle' : 'speed-value'}
    title={getMessage('setSpeedLimit')}
    aria-haspopup="menu"
    onClick={openLimits}
  >
    <bdi>{children}</bdi>
  </button>
);

interface LimitBadgeProps {
  type: 'dl' | 'up';
  alt: boolean;
  onRemove: (e: MouseEvent<HTMLButtonElement>) => void;
  children: React.ReactNode;
}

const LimitBadge = ({ type, alt, onRemove, children }: LimitBadgeProps) => (
  <button
    type="button"
    className={`limit ${type}${alt ? ' alt' : ''}`}
    title={getMessage(alt ? 'altSpeedDisable' : 'removeSpeedLimit')}
    onClick={onRemove}
  >
    <bdi>{children}</bdi>
  </button>
);

const Footer = observer(() => {
  const rootStore = useRootStore();

  const handleResetDownloadSpeed = useCallback(
    (e: MouseEvent<HTMLButtonElement>) => {
      e.preventDefault();
      const client = rootStore?.client;
      if (!client) return;
      // Fire and forget: without report() a refusal left the limit in place,
      // the badge in place, and nothing to say the click had not worked.
      if (client.settings?.altSpeedEnabled) {
        report(client.setAltSpeedEnabled(false));
      } else {
        report(client.setDownloadSpeedLimitEnabled(false));
      }
    },
    [rootStore]
  );

  const handleResetUploadSpeed = useCallback(
    (e: MouseEvent<HTMLButtonElement>) => {
      e.preventDefault();
      const client = rootStore?.client;
      if (!client) return;
      if (client.settings?.altSpeedEnabled) {
        report(client.setAltSpeedEnabled(false));
      } else {
        report(client.setUploadSpeedLimitEnabled(false));
      }
    },
    [rootStore]
  );

  const handleOpenTab = useCallback((e: MouseEvent<HTMLButtonElement>) => {
    e.preventDefault();
    chrome.tabs.create({ url: `${location.origin}${location.pathname}` });
  }, []);

  if (!rootStore.client || !rootStore.config) return null;

  const client = rootStore.client;
  const config = rootStore.config;

  const { downloadSpeedStr, uploadSpeedStr } = client.currentSpeedStr ?? {
    downloadSpeedStr: '',
    uploadSpeedStr: '',
  };
  const { downloadedStr, uploadedStr } = client.sessionTotalsStr ?? {
    downloadedStr: '',
    uploadedStr: '',
  };

  let downloadLimit: React.ReactNode = null;
  let uploadLimit: React.ReactNode = null;
  const settings = client.settings;
  const altSpeed = !!settings?.altSpeedEnabled;

  if (settings) {
    if (settings.altSpeedEnabled || settings.downloadSpeedLimitEnabled) {
      const speedStr = settings.altSpeedEnabled
        ? settings.altDownloadSpeedLimitStr
        : settings.downloadSpeedLimitStr;
      downloadLimit = (
        <LimitBadge type="dl" alt={altSpeed} onRemove={handleResetDownloadSpeed}>
          {speedStr}
        </LimitBadge>
      );
    }
    if (settings.altSpeedEnabled || settings.uploadSpeedLimitEnabled) {
      const speedStr = settings.altSpeedEnabled
        ? settings.altUploadSpeedLimitStr
        : settings.uploadSpeedLimitStr;
      uploadLimit = (
        <LimitBadge type="up" alt={altSpeed} onRemove={handleResetUploadSpeed}>
          {speedStr}
        </LimitBadge>
      );
    }
  }

  let openInTab: React.ReactNode = null;
  if (rootStore.isPopup) {
    openInTab = (
      <button
        type="button"
        onClick={handleOpenTab}
        className="openInTab"
        title={getMessage('openInTab')}
        aria-label={getMessage('openInTab')}
      />
    );
  }

  let spaceWatcher: React.ReactNode = null;
  if (config.showFreeSpace) {
    spaceWatcher = <SpaceWatcher />;
  }

  const torrentCounts = client.torrentCountsStr;

  const modern = config.layout === 'modern';

  const counts = torrentCounts && (
    <span className="torrent-counts" title={torrentCounts}>
      {torrentCounts}
    </span>
  );

  const totals = (
    <span className="session-totals" title={getMessage('sessionTotals')}>
      {modern && <span>{getMessage('sessionShort')}</span>}
      <span className="total-dl">
        <bdi>{downloadedStr}</bdi>
      </span>
      <span className="total-up">
        <bdi>{uploadedStr}</bdi>
      </span>
    </span>
  );

  return (
    <div className="status-panel" role="contentinfo">
      {!modern && (
        <>
          {spaceWatcher}
          {counts}
          {totals}
        </>
      )}
      <SpeedContextMenu type="download">
        <span className="speed download" aria-live="polite">
          <SpeedButton idle={!client.currentSpeed?.downloadSpeed}>{downloadSpeedStr}</SpeedButton>
          {downloadLimit}
        </span>
      </SpeedContextMenu>
      <SpeedContextMenu type="upload">
        <span className="speed upload" aria-live="polite">
          <SpeedButton idle={!client.currentSpeed?.uploadSpeed}>{uploadSpeedStr}</SpeedButton>
          {uploadLimit}
        </span>
      </SpeedContextMenu>
      {client.lastErrorMessage && (
        <span
          className="status"
          role="status"
          aria-live="assertive"
          title={client.lastErrorMessage}
        >
          {client.lastErrorMessage}
        </span>
      )}
      {/* The speeds come first there, and the rest keeps to the other end */}
      {modern && (
        <div className="details">
          {counts}
          {totals}
          {spaceWatcher}
        </div>
      )}
      {openInTab}
    </div>
  );
});

export default Footer;
