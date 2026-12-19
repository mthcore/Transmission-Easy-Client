import type { ChangeEvent } from 'react';
import type React from 'react';
import { useCallback } from 'react';
import useRootStore from './useRootStore';
import { useLoading } from './useLoading';
import report from '../tools/reportAction';
import type { Torrent } from '../types/stores';

interface TorrentListStore {
  addMultipleSelectedId: (id: number) => void;
  addSelectedId: (id: number) => void;
  removeSelectedId: (id: number) => void;
}

/** What one torrent of the list answers to, whichever layout draws it */
export function useTorrentRow(torrent: Torrent) {
  const rootStore = useRootStore();
  const torrentListStore = rootStore?.torrentList as TorrentListStore | undefined;
  const { isLoading: isStarting, withLoading: withStartLoading } = useLoading();
  const { isLoading: isStopping, withLoading: withStopLoading } = useLoading();

  const handleSelect = useCallback(
    (e: ChangeEvent<HTMLInputElement>) => {
      if (!torrent.selected) {
        if (e.nativeEvent instanceof MouseEvent && (e.nativeEvent as MouseEvent).shiftKey) {
          torrentListStore?.addMultipleSelectedId(torrent.id);
        } else {
          torrentListStore?.addSelectedId(torrent.id);
        }
      } else {
        torrentListStore?.removeSelectedId(torrent.id);
      }
    },
    [torrent, torrentListStore]
  );

  const handleStart = useCallback(() => {
    report(withStartLoading(() => torrent.start()));
  }, [torrent, withStartLoading]);

  const handleStop = useCallback(() => {
    report(withStopLoading(() => torrent.stop()));
  }, [torrent, withStopLoading]);

  // Double-clicks bubbling from interactive cells must not open the file
  // list: double-clicking a row checkbox (or a start/stop button that
  // re-enabled between clicks) unexpectedly popped the file panel
  const handleDoubleClick = useCallback(
    (e: React.MouseEvent<HTMLElement>) => {
      const target = e.target as HTMLElement;
      if (target.closest('input, button, a, select, label')) return;
      e.preventDefault();
      rootStore?.createFileList(torrent.id);
    },
    [rootStore, torrent.id]
  );

  return { handleSelect, handleStart, handleStop, handleDoubleClick, isStarting, isStopping };
}
