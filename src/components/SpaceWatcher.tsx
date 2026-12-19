import { observer } from 'mobx-react';
import type { MouseEvent } from 'react';
import React, { useEffect, useCallback } from 'react';
import Interval from './Interval';
import VisiblePage from './VisiblePage';
import useRootStore from '../hooks/useRootStore';
import { SPACE_WATCHER_INTERVAL } from '../constants';
import { getMessage } from '../tools/i18n';
import { diskSpaceLevel } from '../tools/diskSpace';

const SpaceWatcher = observer(() => {
  const rootStore = useRootStore();
  const spaceWatcherStore = rootStore?.spaceWatcher;

  useEffect(() => {
    rootStore?.createSpaceWatcher();
    return () => rootStore?.destroySpaceWatcher();
  }, [rootStore]);

  const onIntervalFire = useCallback(() => {
    spaceWatcherStore?.fetchDownloadDirs();
  }, [spaceWatcherStore]);

  const handleUpdate = useCallback(
    (e: MouseEvent<HTMLButtonElement>) => {
      e.preventDefault();
      onIntervalFire();
    },
    [onIntervalFire]
  );

  if (!spaceWatcherStore) return null;

  let title: string | null = null;
  let body: React.ReactNode = null;

  const { state, downloadDirs } = spaceWatcherStore;

  const config = rootStore.config;
  const levels =
    state === 'error' || !config
      ? []
      : downloadDirs.map((dir) => diskSpaceLevel(dir.available, dir.total, config));
  const level = (['critical', 'low'] as const).find((name) => levels.includes(name));

  // Only before the first answer: it polls every minute, and the bar would jump
  // each time the figure gave way to dots
  if (state === 'pending' && !downloadDirs.length) {
    title = 'Loading...';
    body = '...';
  } else if (state === 'error') {
    title = spaceWatcherStore.errorMessage;
    body = '-';
  } else if (state === 'done' || state === 'pending') {
    const status = [`${getMessage('freeSpace')}:`];
    body = downloadDirs.map((directory) => {
      status.push(`${directory.availableStr} (${directory.path})`);
      return <bdi key={directory.path}>{directory.availableStr} </bdi>;
    });
    title = status.join('\n');
  }

  return (
    <>
      <button
        type="button"
        className={['space', 'disk', level].filter(Boolean).join(' ')}
        onClick={handleUpdate}
        title={title || undefined}
      >
        {body}
      </button>
      {/* Gated on visibility: a backgrounded tab kept waking the service worker
          with a free-space RPC every minute, forever */}
      <VisiblePage>
        <Interval interval={SPACE_WATCHER_INTERVAL} onFire={onIntervalFire} />
      </VisiblePage>
    </>
  );
});

export default SpaceWatcher;
