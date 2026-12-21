import { observer } from 'mobx-react';
import React from 'react';
import useRootStore from '../../hooks/useRootStore';
import TorrentContextMenu from '../menu/TorrentContextMenu';
import type { TorrentColumnCtx } from './torrentColumns';
import torrentColumnRenderers from './torrentColumns';
import { useTorrentRow } from '../../hooks/useTorrentRow';
import type { Torrent } from '../../types/stores';

interface TorrentListTableItemProps {
  torrent: Torrent;
  selected: boolean;
  /** Absolute-index striping: virtualization breaks :nth-child parity */
  even?: boolean;
  /** 1-based position in the FULL list, not in the rendered window */
  rowIndex?: number;
}

const TorrentListTableItem = observer(
  ({ torrent, selected, even, rowIndex }: TorrentListTableItemProps) => {
    const rootStore = useRootStore();
    const config = rootStore?.config;
    const { handleDoubleClick, ...actions } = useTorrentRow(torrent, selected);

    if (!config) return null;

    const visibleTorrentColumns = config.visibleTorrentColumns as unknown as Array<{
      column: string;
      width: number;
    }>;

    const ctx: TorrentColumnCtx = { torrent, selected, ...actions };

    const columns = visibleTorrentColumns.map((column) => {
      const name = column.column;
      const renderer = torrentColumnRenderers[name];
      if (!renderer) return null;
      // `column.width` is only READ for the name renderer, the only one that uses
      // it: destructuring it for every column subscribed each row to all ~14
      // width atoms, so one setWidth during a header drag re-rendered the whole
      // list (~60 times a second). The other columns are sized by the
      // --col-*-w CSS variables the table already publishes.
      return renderer(ctx, name === 'name' ? column.width : 0);
    });

    const classList: string[] = [];
    if (selected) {
      classList.push('selected');
    }
    if (even) {
      classList.push('even');
    }

    return (
      <TorrentContextMenu torrentId={torrent.id}>
        <tr
          className={classList.join(' ')}
          id={String(torrent.id)}
          aria-rowindex={rowIndex}
          onDoubleClick={handleDoubleClick}
        >
          {columns}
        </tr>
      </TorrentContextMenu>
    );
  }
);

export default TorrentListTableItem;
