import React, { useCallback } from 'react';
import { observer } from 'mobx-react';
import SortMenu from '../SortMenu';
import useRootStore from '../../hooks/useRootStore';
import report from '../../tools/reportAction';
import { getMessage } from '../../tools/i18n';

/** Over the cards: what the table keeps in its headings, and what to do with a selection */
const ListBar = observer(() => {
  const rootStore = useRootStore();
  const { torrentList, client } = rootStore;
  const count = torrentList.selectedIds.length;

  const handleStart = useCallback(() => {
    if (client) report(client.torrentsStart(torrentList.selectedIds.slice(0)));
  }, [client, torrentList]);

  const handleStop = useCallback(() => {
    if (client) report(client.torrentsStop(torrentList.selectedIds.slice(0)));
  }, [client, torrentList]);

  const handleRemove = useCallback(() => {
    rootStore.createDialog({
      type: 'removeConfirm',
      torrentIds: torrentList.selectedIds.slice(0),
    });
  }, [rootStore, torrentList]);

  return (
    <div className="list-bar">
      <label>
        <input
          type="checkbox"
          checked={torrentList.isSelectedAll}
          onChange={() => torrentList.toggleSelectAll()}
          aria-label={getMessage('selectAll')}
        />
        {count ? getMessage('selectedCount', [String(count)]) : getMessage('selectAll')}
      </label>
      {count > 0 && (
        <div className="selection">
          <button type="button" onClick={handleStart}>
            {getMessage('ML_START')}
          </button>
          <button type="button" onClick={handleStop}>
            {getMessage('ML_STOP')}
          </button>
          <button type="button" className="remove" onClick={handleRemove}>
            {getMessage('ML_REMOVE')}
          </button>
        </div>
      )}
      <SortMenu labelled />
    </div>
  );
});

export default ListBar;
