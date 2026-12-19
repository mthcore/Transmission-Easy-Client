import React, { useRef, useEffect, useCallback, useMemo } from 'react';
import { observer } from 'mobx-react';
import type { Column } from './TableHeadColumn';
import FileListTableItem from './FileListTableItem';
import ColumnContextMenu from './ColumnContextMenu';
import TableHeadColumnRenderer from './TableHeadColumnRenderer';
import Interval from '../Interval';
import VisiblePage from '../VisiblePage';
import getLogger from '../../tools/getLogger';
import useRootStore from '../../hooks/useRootStore';
import { useScrollSync } from '../../hooks/useScrollSync';
import { useVirtualRows, type VirtualRows } from '../../hooks/useVirtualRows';
import type { FileEntry } from '../../types/stores';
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
  const refFixedHead = useRef<HTMLTableElement>(null);
  const refLayer = useRef<HTMLDivElement>(null);
  const scrollSyncOptions = useMemo(() => ({ withWidthCheck: true }), []);
  const handleScrollSync = useScrollSync(
    refFixedHead as React.RefObject<HTMLElement>,
    scrollSyncOptions
  );

  // Windowing, as the torrent list already does: a season pack or a distro set
  // runs to thousands of files, and rendering them all made every sort and
  // select-all walk the whole list.
  const rowCount = fileListStore?.sortedFiles.length ?? 0;
  const virtual = useVirtualRows(refLayer, rowCount);

  const { onScroll: onVirtualScroll } = virtual;
  const handleScroll = useCallback(
    (e: React.UIEvent<HTMLDivElement>) => {
      handleScrollSync(e);
      onVirtualScroll();
    },
    [handleScrollSync, onVirtualScroll]
  );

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

  let spinner: React.ReactNode = null;
  if (fileListStore.isLoading) {
    spinner = <div className="loading" />;
  }

  let directory: React.ReactNode = null;
  if (fileListStore.joinedDirectory) {
    directory = <input type="text" value={fileListStore.joinedDirectory} readOnly />;
  }

  const uiUpdateInterval = config.uiUpdateInterval;

  const columnVars: Record<string, string> = {};
  asColumns(config.visibleFileColumns)
    .filter((col) => col.display)
    .forEach((col) => {
      columnVars[`--col-${col.column}-w`] = `${col.width}px`;
    });

  return (
    <>
      <div className="file-list-warpper">
        <div className="file-list">
          {/* Gated on visibility: a hidden tab kept refetching every file path
              once a second for as long as the tab existed */}
          <VisiblePage>
            <Interval interval={uiUpdateInterval} onFire={onIntervalFire} />
          </VisiblePage>
          <div ref={refLayer} onScroll={handleScroll} className="fl-layer" style={columnVars}>
            {spinner}
            <ColumnContextMenu
              columns={asColumns(config.filesColumns)}
              onSave={() => config.saveFilesColumns()}
            >
              <table
                ref={refFixedHead}
                className="fl-table-head"
                border={0}
                cellSpacing={0}
                cellPadding={0}
              >
                <FileListTableHead />
              </table>
            </ColumnContextMenu>
            <table className="fl-table-body" border={0} cellSpacing={0} cellPadding={0}>
              <FileListTableHead />
              <FileListTableFiles virtual={virtual} />
            </table>
          </div>
          <div className="bottom-menu">
            <input
              type="search"
              className="fl-search"
              value={fileListStore.nameQuery}
              onChange={(e) => fileListStore.setNameQuery(e.target.value)}
              placeholder={getMessage('search')}
              aria-label={getMessage('search')}
            />
            {directory}
            <div className="space" />
            <button
              type="button"
              onClick={handleUpdate}
              className="update"
              title={getMessage('refresh')}
              aria-label={getMessage('refresh')}
            />
            <button
              type="button"
              onClick={handleClose}
              className="close"
              title={getMessage('DLG_BTN_CLOSE')}
              aria-label={getMessage('DLG_BTN_CLOSE')}
            />
          </div>
        </div>
      </div>
      {/* For the pointer only: Escape and the close button do it from the keyboard */}
      <div aria-hidden="true" onClick={handleClose} className="file-list-layer-temp" />
    </>
  );
});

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

const FileListTableHead = observer(() => {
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
    <thead>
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

  const slice = fileListStore.sortedFiles.slice(start, end);

  return (
    <tbody ref={bodyRef}>
      {padTop > 0 && (
        <tr data-virtual-spacer aria-hidden="true" style={{ height: padTop }}>
          <td colSpan={columnCount} style={{ padding: 0, border: 0 }} />
        </tr>
      )}
      {slice.map((file) => (
        <FileListTableItem key={file.name} file={file as unknown as FileEntry} />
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
