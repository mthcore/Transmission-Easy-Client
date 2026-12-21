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
export function useTorrentRow({ id }: Torrent, selected: boolean) {
  const rootStore = useRootStore();
  const torrentListStore = rootStore?.torrentList as TorrentListStore | undefined;
  const { isLoading: isStarting, withLoading: withStartLoading } = useLoading();
  const { isLoading: isStopping, withLoading: withStopLoading } = useLoading();

  const handleSelect = useCallback(
    (e: ChangeEvent<HTMLInputElement>) => {
      if (!selected) {
        if (e.nativeEvent instanceof MouseEvent && (e.nativeEvent as MouseEvent).shiftKey) {
          torrentListStore?.addMultipleSelectedId(id);
        } else {
          torrentListStore?.addSelectedId(id);
        }
      } else {
        torrentListStore?.removeSelectedId(id);
      }
    },
    [id, selected, torrentListStore]
  );

  const handleStart = useCallback(() => {
    report(withStartLoading(() => Promise.resolve(rootStore.client?.torrentsStart([id]))));
  }, [rootStore, id, withStartLoading]);

  const handleStop = useCallback(() => {
    report(withStopLoading(() => Promise.resolve(rootStore.client?.torrentsStop([id]))));
  }, [rootStore, id, withStopLoading]);

  // Double-clicks bubbling from interactive cells must not open the file
  // list: double-clicking a row checkbox (or a start/stop button that
  // re-enabled between clicks) unexpectedly popped the file panel
  const handleDoubleClick = useCallback(
    (e: React.MouseEvent<HTMLElement>) => {
      const target = e.target as HTMLElement;
      if (target.closest('input, button, a, select, label')) return;
      e.preventDefault();
      rootStore?.createFileList(id);
    },
    [rootStore, id]
  );

  return { handleSelect, handleStart, handleStop, handleDoubleClick, isStarting, isStopping };
}
