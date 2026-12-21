import type { DragEvent, ChangeEvent } from 'react';
import React, { useCallback, useState, useRef, useEffect } from 'react';
import { observer } from 'mobx-react';
import showError from '../../tools/showError';
import report from '../../tools/reportAction';
import VisiblePage from '../VisiblePage';
import useRootStore from '../../hooks/useRootStore';
import isTextEntry from '../../tools/isTextEntry';
import SearchBox from '../SearchBox';
import SortMenu from '../SortMenu';
import LabelSelect from '../LabelSelect';
import logo from '../../assets/icons/icon_128.png';
import { getMessage } from '../../tools/i18n';

/** The graph and its canvas code load only when the setting shows it */
const Graph = React.lazy(() => import('../Graph'));
const Menu = observer(() => {
  const rootStore = useRootStore();
  const [showDropLayer, setShowDropLayer] = useState(false);
  const [isDropped, setIsDropped] = useState(false);
  const refFileInput = useRef<HTMLInputElement>(null);
  const dropTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const client = rootStore?.client;
  const config = rootStore?.config;
  const isRefreshing = rootStore?.isRefreshing ?? false;

  const onPutFiles = useCallback(
    (files: FileList) => {
      if (!files.length || !rootStore) return;

      const dialog = rootStore.createDialog({
        type: 'putFiles',
      }) as unknown as { setFiles: (files: File[]) => void; setReady: (ready: boolean) => void };

      dialog.setFiles(Array.from(files));
      dialog.setReady(true);
    },
    [rootStore]
  );

  const handleDropOver = useCallback((e: DragEvent<HTMLBodyElement> | globalThis.DragEvent) => {
    // Accept only real OS file drags. The old guard ("exactly 2 types" meant a
    // column-header drag) broke Firefox — its file drags carry
    // ['application/x-moz-file','Files'], length 2 — so drops navigated the
    // page to the file; and a text-selection drag (no 'Files') flashed the
    // full-screen drop layer for nothing.
    if (!e.dataTransfer?.types.includes('Files')) return;
    e.preventDefault();

    setShowDropLayer(true);

    if (dropTimerRef.current) {
      clearTimeout(dropTimerRef.current);
    }
    dropTimerRef.current = setTimeout(() => {
      if (!refFileInput.current) return;
      setShowDropLayer(false);
      setIsDropped(false);
    }, 300);
  }, []);

  const handleDrop = useCallback(
    (e: DragEvent<HTMLBodyElement> | globalThis.DragEvent) => {
      // Same guard as handleDropOver. Without it a column-header drag (whose
      // th calls preventDefault, so a drop really is delivered here) latched
      // isDropped — and only handleDropOver schedules the timer that clears
      // it, so the next genuine file drag opened already in its dropped state.
      if (!e.dataTransfer?.types.includes('Files')) return;
      e.preventDefault();
      setIsDropped(true);
      if (e.dataTransfer?.files) {
        onPutFiles(e.dataTransfer.files);
      }
    },
    [onPutFiles]
  );

  useEffect(() => {
    const dropOverHandler = (e: globalThis.DragEvent) => handleDropOver(e);
    const dropHandler = (e: globalThis.DragEvent) => handleDrop(e);

    document.body.addEventListener('dragover', dropOverHandler);
    document.body.addEventListener('drop', dropHandler);

    return () => {
      document.body.removeEventListener('dragover', dropOverHandler);
      document.body.removeEventListener('drop', dropHandler);
      if (dropTimerRef.current) {
        clearTimeout(dropTimerRef.current);
      }
    };
  }, [handleDropOver, handleDrop]);

  const handleRefresh = useCallback(async () => {
    if (!rootStore || isRefreshing) return;
    rootStore.setRefreshing(true);
    try {
      await Promise.all([
        client?.updateTorrentList(true).catch((err) => {
          showError(getMessage('OV_FL_ERROR') || 'Failed to refresh', err);
        }),
        client?.updateSettings().catch((err) => {
          showError(getMessage('OV_FL_ERROR') || 'Failed to update settings', err);
        }),
      ]);
    } finally {
      rootStore.setRefreshing(false);
    }
  }, [client, rootStore, isRefreshing]);

  const handleAddFile = useCallback(() => {
    refFileInput.current?.dispatchEvent(new MouseEvent('click'));
  }, []);

  // Ctrl+O lives here, next to the hidden file input: creating a bare
  // 'putFiles' dialog from the page shortcut handler produced an invisible
  // never-ready dialog (the renderer waits for isReady) instead of a picker
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      // Text entry only, same rule as the page-level shortcuts: a focused
      // checkbox is an INPUT too, and clicking a row checkbox leaves focus on
      // it — the coarse tagName test killed this shortcut for the rest of the
      // session
      if (isTextEntry(target)) return;
      // Auto-repeat would re-open the file picker once per repeat
      if (e.repeat) return;
      // Same guard as the page-level shortcuts: opening a file picker on top of
      // a modal (and stacking a second dialog behind it) is never wanted
      if (rootStore?.dialogs.size) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'o') {
        e.preventDefault();
        handleAddFile();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [handleAddFile, rootStore]);

  const handleAddUrl = useCallback(() => {
    rootStore?.createDialog({
      type: 'putUrl',
    });
  }, [rootStore]);

  // These three dispatch RPCs nobody awaits. Without report() a daemon failure
  // was an unhandled rejection and the toolbar simply did nothing — the same
  // defect the context menus were fixed for, missed here because this file
  // already imported showError for its refresh handler.
  //
  // Under a category or a search they act on what is listed, no more. Without
  // one, "all" means all: also the torrents the settings keep out of the list.
  const listedIds = rootStore?.torrentList.isNarrowed
    ? rootStore.torrentList.sortedTorrentIds
    : null;

  const handleStartAll = useCallback(() => {
    const ids = listedIds ?? client?.torrentIds;
    if (ids && client) {
      report(client.torrentsStart(ids));
    }
  }, [client, listedIds]);

  const handleStopAll = useCallback(() => {
    const ids = listedIds ?? client?.torrentIds;
    if (ids && client) {
      report(client.torrentsStop(ids));
    }
  }, [client, listedIds]);

  const handleToggleAltSpeed = useCallback(() => {
    if (client?.settings) {
      report(client.setAltSpeedEnabled(!client.settings.altSpeedEnabled));
    }
  }, [client]);

  const handleFileChange = useCallback(
    (e: ChangeEvent<HTMLInputElement>) => {
      if (refFileInput.current?.files) {
        onPutFiles(refFileInput.current.files);
      }
      e.currentTarget.value = '';
    },
    [onPutFiles]
  );

  if (!config) return null;

  let dropLayer: React.ReactNode = null;
  if (showDropLayer) {
    const classList = ['drop_layer'];
    if (isDropped) {
      classList.push('dropped');
    }
    dropLayer = <div className={classList.join(' ')} />;
  }

  let graph: React.ReactNode = null;
  if (config.showSpeedGraph && client) {
    graph = (
      <VisiblePage>
        <React.Suspense fallback={null}>
          <Graph />
        </React.Suspense>
      </VisiblePage>
    );
  }

  const isModern = config.layout === 'modern';

  const listedCount = [String(listedIds?.length ?? 0)];
  const startAllText = listedIds
    ? getMessage('startListed', listedCount)
    : getMessage('STM_TORRENTS_RESUMEALL');
  const stopAllText = listedIds
    ? getMessage('stopListed', listedCount)
    : getMessage('STM_TORRENTS_PAUSEALL');

  const altSpeedClassList = ['btn alt_speed'];
  if (client && client.settings) {
    if (client.settings.altSpeedEnabled) {
      altSpeedClassList.push('active');
    }
  }

  return (
    <>
      <ul className={isModern ? 'menu modern' : 'menu'}>
        {isModern && (
          <li className="logo">
            <img src={logo} alt="" />
          </li>
        )}
        <li>
          <button
            onClick={handleRefresh}
            title={getMessage('refresh')}
            className="btn refresh"
            aria-label={getMessage('refresh')}
            type="button"
            disabled={isRefreshing}
          />
        </li>
        <li>
          <a
            href={config.webUiUrl}
            target="_blank"
            rel="noopener noreferrer"
            title={getMessage('ST_CAPT_WEBUI')}
            aria-label={getMessage('ST_CAPT_WEBUI')}
            className="btn wui"
          />
        </li>
        <li className="separate" />
        <li>
          <button
            onClick={handleAddFile}
            title={getMessage('Open_file')}
            className="btn add_file"
            aria-label={getMessage('Open_file')}
            type="button"
          />
          {/* The .torrent fallback in accept matters: without a desktop
              torrent client, Windows has no MIME registration for .torrent
              and a MIME-only filter hid every torrent file in the picker */}
          <input
            ref={refFileInput}
            onChange={handleFileChange}
            type="file"
            accept=".torrent,application/x-bittorrent"
            multiple
            style={{ display: 'none' }}
          />
        </li>
        <li>
          <button
            onClick={handleAddUrl}
            title={getMessage('MM_FILE_ADD_URL')}
            aria-label={getMessage('MM_FILE_ADD_URL')}
            className="btn add_magnet"
            type="button"
          />
        </li>
        <li className="separate" />
        <li>
          <button
            onClick={handleToggleAltSpeed}
            title={getMessage('altSpeedEnable')}
            aria-label={getMessage('altSpeedEnable')}
            aria-pressed={!!client?.settings?.altSpeedEnabled}
            className={altSpeedClassList.join(' ')}
            type="button"
          />
        </li>
        <li className="separate" />
        <li>
          <button
            onClick={handleStartAll}
            title={startAllText}
            aria-label={startAllText}
            disabled={listedIds?.length === 0}
            className="btn start_all"
            type="button"
          />
        </li>
        <li>
          <button
            onClick={handleStopAll}
            title={stopAllText}
            aria-label={stopAllText}
            disabled={listedIds?.length === 0}
            className="btn pause_all"
            type="button"
          />
        </li>
        <li className="graph">{graph}</li>
        {/* Keyed: the field folds in one layout and not in the other */}
        <SearchBox key={config.layout} pinned={isModern} />
        {!isModern && (
          <li>
            <SortMenu />
          </li>
        )}
        <LabelSelect />
      </ul>

      {dropLayer}
    </>
  );
});

export default Menu;
