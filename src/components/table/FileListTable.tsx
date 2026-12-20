import React, { useRef, useEffect, useCallback, useId } from 'react';
import { observer } from 'mobx-react';
import type { Column } from './TableHeadColumn';
import FileListTableItem from './FileListTableItem';
import ColumnContextMenu from './ColumnContextMenu';
import TableHeadColumnRenderer from './TableHeadColumnRenderer';
import Interval from '../Interval';
import VisiblePage from '../VisiblePage';
import getLogger from '../../tools/getLogger';
import useRootStore from '../../hooks/useRootStore';
import { useFileActions } from '../../hooks/useFileActions';
import { useVirtualRows, type VirtualRows } from '../../hooks/useVirtualRows';
import stripBidiControls from '../../tools/stripBidiControls';
import { FILE_PRIORITIES } from '../../tools/filePriorities';
import { getMessage } from '../../tools/i18n';

const logger = getLogger('FileListTable');

// Column's `display` is typed boolean here but the MST ColumnStore models it
// as number (0/1); this cast is a pre-existing, cross-cutting mismatch
// (also present in ColumnContextMenu/TableHeadColumnRenderer/useColumnToggle)
// left as-is — out of scope for this pass.
const asColumns = (cols: unknown): Column[] => cols as Column[];

const FileListTable = observer(() => {
  const rootStore = useRootStore();
  const config = rootStore.config;
  const fileListStore = rootStore.fileList;
  const refLayer = useRef<HTMLDivElement>(null);
  const titleId = useId();

  // Windowing, as the torrent list already does: a season pack or a distro set
  // runs to thousands of files, and rendering them all made every sort and
  // select-all walk the whole list.
  const rowCount = fileListStore?.rows.length ?? 0;
  const virtual = useVirtualRows(refLayer, rowCount);

  useEffect(() => {
    if (!fileListStore) return;
    if (!rootStore.torrentList.isSelectedId(fileListStore.id)) {
      fileListStore.setRemoveSelectOnHide(true);
    }
    rootStore.torrentList.addSelectedId(fileListStore.id, true);
  }, [rootStore, fileListStore]);

  const handleClose = useCallback(
    (e?: React.MouseEvent<HTMLElement>) => {
      e?.preventDefault();
      rootStore.destroyFileList();
    },
    [rootStore]
  );

  const handleUpdate = useCallback(
    (e: React.MouseEvent<HTMLElement>) => {
      e.preventDefault();
      fileListStore?.fetchFiles();
    },
    [fileListStore]
  );

  const onIntervalFire = useCallback(
    (isInit: boolean) => {
      // Nothing about the file list can change while the torrent is stopped or
      // finished, and refetching it costs the FULL path of every file each
      // second — hundreds of KB/s on a large torrent, forever. The Refresh
      // button stays available as the manual escape hatch.
      const torrent = fileListStore?.torrent;
      if (!isInit && torrent && (torrent.isStopped || torrent.isCompleted)) return;
      fileListStore?.fetchFiles().catch((err) => {
        logger.error('onIntervalFire fetchFiles error', err);
      });
    },
    [fileListStore]
  );

  if (!fileListStore || !config) return null;

  const torrent = fileListStore.torrent;

  if (!torrent) {
    return <DoCloseFileList onClose={handleClose} />;
  }

  const columnVars: Record<string, string> = {};
  let tableWidth = 0;
  for (const { column, width } of config.visibleFileColumns) {
    columnVars[`--col-${column}-w`] = `${width}px`;
    tableWidth += width;
  }

  const name = stripBidiControls(torrent.name);

  return (
    <>
      <div className="file-list-warpper">
        <div className="file-list" role="dialog" aria-labelledby={titleId}>
          {/* Gated on visibility: a hidden tab kept refetching every file path
              once a second for as long as the tab existed */}
          <VisiblePage>
            <Interval interval={config.uiUpdateInterval} onFire={onIntervalFire} />
          </VisiblePage>
          <div className="dialog-head">
            <h2 id={titleId} title={name}>
              {name}
            </h2>
            <button
              type="button"
              onClick={handleUpdate}
              className="dialog-close update"
              title={getMessage('refresh')}
              aria-label={getMessage('refresh')}
            />
            <button
              type="button"
              onClick={handleClose}
              className="dialog-close"
              title={getMessage('DLG_BTN_CLOSE')}
              aria-label={getMessage('DLG_BTN_CLOSE')}
            />
          </div>
          <FileListBar />
          <div ref={refLayer} onScroll={virtual.onScroll} className="fl-layer" style={columnVars}>
            {fileListStore.isLoading && <div className="loading" />}
            <table style={{ minWidth: tableWidth }}>
              <ColumnContextMenu
                columns={asColumns(config.filesColumns)}
                onSave={() => config.saveFilesColumns()}
              >
                <FileListTableHead />
              </ColumnContextMenu>
              <FileListTableFiles virtual={virtual} />
            </table>
            {fileListStore.nameQuery !== '' && rowCount === 0 && (
              <p className="fl-empty" role="status">
                {getMessage('noMatchingFiles')}
              </p>
            )}
          </div>
          <div className="fl-foot">
            <span className="path" title={fileListStore.joinedDirectory}>
              <bdi>{fileListStore.joinedDirectory}</bdi>
            </span>
            {!fileListStore.isLoading && (
              <>
                <span>{`${getMessage('fileCount')}: ${fileListStore.files.length}`}</span>
                <span>
                  {`${getMessage('toDownload')}: `}
                  <bdi dir="ltr">{fileListStore.wantedSizeStr}</bdi>
                </span>
              </>
            )}
          </div>
        </div>
      </div>
      {/* For the pointer only: Escape and the close button do it from the keyboard */}
      <div aria-hidden="true" onClick={handleClose} className="file-list-layer-temp" />
    </>
  );
});

/** The search, and what can be done to the files that are ticked */
const FileListBar = observer(() => {
  const { fileList } = useRootStore();
  const { setPriority, setWanted } = useFileActions();

  if (!fileList) return null;

  const selection = fileList.selectedIndexes;
  const isIdle = selection.length === 0;

  return (
    <div className="fl-bar">
      <label className="fl-search">
        <input
          type="search"
          value={fileList.nameQuery}
          onChange={(e) => fileList.setNameQuery(e.target.value)}
          placeholder={getMessage('search')}
          aria-label={getMessage('search')}
        />
      </label>
      <span className="fl-count" role="status">
        {!isIdle && getMessage('selectedCount', [String(selection.length)])}
      </span>
      <button type="button" disabled={isIdle} onClick={() => setWanted(selection, true)}>
        {getMessage('downloadFile')}
      </button>
      <button type="button" disabled={isIdle} onClick={() => setWanted(selection, false)}>
        {getMessage('MF_DONT')}
      </button>
      <select
        // Offers something to do rather than showing a value, so it goes back
        // to its title once that is done
        value=""
        disabled={isIdle}
        aria-label={getMessage('FI_COL_PRIO')}
        onChange={(e) => setPriority(selection, Number(e.target.value))}
        onKeyDown={openOnArrow}
      >
        <option value="" disabled hidden>
          {getMessage('FI_COL_PRIO')}
        </option>
        {FILE_PRIORITIES.map(({ level, lang }) => (
          <option key={level} value={level}>
            {getMessage(lang)}
          </option>
        ))}
      </select>
    </div>
  );
});

/**
 * On a closed list an arrow picks the next entry at once, which here would
 * apply the first priority and make the others out of reach of the keyboard
 */
function openOnArrow(e: React.KeyboardEvent<HTMLSelectElement>) {
  if (e.altKey || (e.key !== 'ArrowDown' && e.key !== 'ArrowUp')) return;
  e.preventDefault();
  e.currentTarget.showPicker?.();
}

interface DoCloseFileListProps {
  onClose: () => void;
}

const DoCloseFileList = React.memo<DoCloseFileListProps>(({ onClose }) => {
  React.useEffect(() => {
    onClose();
  }, [onClose]);
  return null;
});

const FILE_FIXED_COLUMNS = ['checkbox'];

// What the menu of the columns gives its trigger has to reach the element
const FileListTableHead = observer((props: React.ComponentProps<'thead'>) => {
  const rootStore = useRootStore();
  const config = rootStore.config;
  const fileListStore = rootStore.fileList;

  const handleSort = useCallback(
    (column: string, direction: number) => {
      config?.setFilesSort(column, direction);
    },
    [config]
  );

  const handleMoveColumn = useCallback(
    (from: string, to: string) => {
      config?.moveFilesColumn(from, to);
    },
    [config]
  );

  const handleSaveColumns = useCallback(() => {
    config?.saveFilesColumns();
  }, [config]);

  const handleToggleSelectAll = useCallback(() => {
    fileListStore?.toggleSelectAll();
  }, [fileListStore]);

  if (!fileListStore || !config) return null;

  const sort = config.filesSort;
  const fileColumns = asColumns(config.visibleFileColumns);

  return (
    <thead {...props}>
      <tr>
        {fileColumns
          .filter((column) => column.display)
          .map((column) => (
            <TableHeadColumnRenderer
              key={column.column}
              column={column}
              isSorted={sort.by === column.column}
              sortDirection={sort.direction}
              onMoveColumn={handleMoveColumn}
              onSort={handleSort}
              onSaveColumns={handleSaveColumns}
              type="fl"
              fixedColumns={FILE_FIXED_COLUMNS}
              isSelectedAll={fileListStore.isSelectedAll}
              onToggleSelectAll={handleToggleSelectAll}
            />
          ))}
      </tr>
    </thead>
  );
});

const FileListTableFiles = observer(({ virtual }: { virtual: VirtualRows }) => {
  const rootStore = useRootStore();
  const fileListStore = rootStore.fileList;
  const columnCount = rootStore.config?.visibleFileColumns.length ?? 1;

  const { start, end, padTop, padBottom, bodyRef } = virtual;

  if (!fileListStore) return null;

  const slice = fileListStore.rows.slice(start, end);

  return (
    <tbody ref={bodyRef}>
      {padTop > 0 && (
        <tr data-virtual-spacer aria-hidden="true" style={{ height: padTop }}>
          <td colSpan={columnCount} style={{ padding: 0, border: 0 }} />
        </tr>
      )}
      {slice.map((row) => (
        <FileListTableItem
          key={row.folder ? `folder:${row.folder.path}` : `file:${row.file.name}`}
          row={row}
        />
      ))}
      {padBottom > 0 && (
        <tr data-virtual-spacer aria-hidden="true" style={{ height: padBottom }}>
          <td colSpan={columnCount} style={{ padding: 0, border: 0 }} />
        </tr>
      )}
    </tbody>
  );
});

export default FileListTable;
