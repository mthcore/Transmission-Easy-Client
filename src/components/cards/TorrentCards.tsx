import React, { useEffect, useRef } from 'react';
import { observer } from 'mobx-react';
import ListBar from './ListBar';
import TorrentCard from './TorrentCard';
import NoMatch from '../NoMatch';
import useRootStore from '../../hooks/useRootStore';
import { useVirtualRows } from '../../hooks/useVirtualRows';

/** The modern layout of the torrent list: two lines per torrent, no columns */
const TorrentCards = observer(() => {
  const rootStore = useRootStore();
  const refLayer = useRef<HTMLDivElement>(null);
  const { sortedTorrents: torrents, _selectedIdsSet: selectedIds } = rootStore.torrentList;
  const { start, end, padTop, padBottom, onScroll, bodyRef } = useVirtualRows<HTMLDivElement>(
    refLayer,
    torrents.length
  );

  useEffect(() => {
    rootStore.flushTorrentList();
  }, [rootStore]);

  return (
    <>
      <ListBar />
      <div ref={refLayer} onScroll={onScroll} className="torrent-cards">
        {rootStore.isRefreshing && (
          <div className="torrent-list-loading">
            <div className="spinner spinner--large" />
          </div>
        )}
        <div ref={bodyRef} role="list">
          {padTop > 0 && <div data-virtual-spacer aria-hidden="true" style={{ height: padTop }} />}
          {torrents.slice(start, end).map((torrent, index) => (
            <TorrentCard
              key={torrent.id}
              torrent={torrent}
              selected={selectedIds.has(torrent.id)}
              position={start + index + 1}
              total={torrents.length}
            />
          ))}
          {padBottom > 0 && (
            <div data-virtual-spacer aria-hidden="true" style={{ height: padBottom }} />
          )}
        </div>
        <NoMatch />
      </div>
    </>
  );
});

export default TorrentCards;
