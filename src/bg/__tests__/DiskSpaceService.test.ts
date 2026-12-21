import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import DiskSpaceService from '../DiskSpaceService';
import { DISK_SPACE_CHECK_INTERVAL } from '../../constants';

/**
 * A warning is only useful while it is rare. The worker is restarted every few
 * minutes and the space hovers around a limit, and neither may repeat it.
 */

let storage: Record<string, unknown>;
let config: { diskSpaceNotification: boolean; diskLowPercent: number; diskCriticalPercent: number };
let space: { sizeBytes: number; totalSize?: number };
let dir: string | undefined;
const getFreeSpace = vi.fn(async (_path: string) => space);
const notify = vi.fn();

/** A new one each time stands for a worker that was restarted */
const build = (url = 'http://nas.local/rpc') =>
  new DiskSpaceService({
    url,
    getConfig: () => config,
    getDownloadDir: () => dir,
    getFreeSpace,
    notifier: { diskSpaceNotify: notify },
  });

const checkWith = (percent: number, url?: string) => {
  space = { sizeBytes: percent * 10, totalSize: 1000 };
  return build(url).check();
};
const levels = () => notify.mock.calls.map(([warning]) => warning.level);

beforeEach(() => {
  vi.useFakeTimers();
  storage = {};
  config = { diskSpaceNotification: true, diskLowPercent: 5, diskCriticalPercent: 1 };
  dir = '/data';
  notify.mockClear();
  getFreeSpace.mockClear();
  vi.mocked(chrome.storage.local.get).mockImplementation(((
    key: string,
    cb: (items: Record<string, unknown>) => void
  ) => cb(key in storage ? { [key]: storage[key] } : {})) as never);
  vi.mocked(chrome.storage.local.set).mockImplementation(((
    items: Record<string, unknown>,
    cb: () => void
  ) => {
    Object.assign(storage, items);
    cb();
  }) as never);
  vi.mocked(chrome.storage.local.remove).mockImplementation(((key: string, cb: () => void) => {
    delete storage[key];
    cb();
  }) as never);
});

afterEach(() => {
  vi.useRealTimers();
});

describe('DiskSpaceService', () => {
  it('says how much is left, and where', async () => {
    await checkWith(4);

    expect(notify).toHaveBeenCalledExactlyOnceWith({
      level: 'low',
      path: '/data',
      available: 40,
      percent: 4,
    });
  });

  it('keeps quiet while there is enough space', async () => {
    await checkWith(5);

    expect(notify).not.toHaveBeenCalled();
  });

  it('warns once per level, across restarts of the worker', async () => {
    for (const percent of [4, 3, 0.5, 0.4, 2, 0.5]) await checkWith(percent);

    expect(levels()).toEqual(['low', 'critical']);
  });

  it('does not warn again for a disk hovering around the limit', async () => {
    for (const percent of [4.9, 5.1, 4.9]) await checkWith(percent);
    expect(levels()).toEqual(['low']);

    for (const percent of [8, 4.9]) await checkWith(percent);
    expect(levels()).toEqual(['low', 'low']);
  });

  it('judges each server and each folder on its own', async () => {
    await checkWith(4);
    await checkWith(4, 'http://other.local/rpc');
    dir = '/other';
    await checkWith(4, 'http://other.local/rpc');

    expect(notify).toHaveBeenCalledTimes(3);
  });

  it('asks nothing of the server while it is switched off', async () => {
    config.diskSpaceNotification = false;
    await checkWith(0);

    expect(getFreeSpace).not.toHaveBeenCalled();
    expect(notify).not.toHaveBeenCalled();
  });

  it('warns again once switched off and back on', async () => {
    await checkWith(4);
    config.diskSpaceNotification = false;
    await checkWith(4);
    config.diskSpaceNotification = true;
    await checkWith(4);

    expect(levels()).toEqual(['low', 'low']);
  });

  it('waits between two checks, unless the limits have changed', async () => {
    space = { sizeBytes: 100, totalSize: 1000 };
    const service = build();
    await service.check();
    await service.check();
    expect(getFreeSpace).toHaveBeenCalledTimes(1);

    config.diskLowPercent = 20;
    await service.check();
    expect(levels()).toEqual(['low']);

    vi.advanceTimersByTime(DISK_SPACE_CHECK_INTERVAL);
    await service.check();
    expect(getFreeSpace).toHaveBeenCalledTimes(3);
  });

  it('tries again at the next poll after a check that failed', async () => {
    const service = build();
    getFreeSpace.mockRejectedValueOnce(new Error('down'));
    await expect(service.check()).rejects.toThrow('down');
    space = { sizeBytes: 40, totalSize: 1000 };
    await service.check();
    expect(levels()).toEqual(['low']);
  });

  it('keeps quiet when the size of the disk or the folder is not known', async () => {
    space = { sizeBytes: 0 };
    await build().check();
    dir = undefined;
    await build().check();

    expect(getFreeSpace).toHaveBeenCalledTimes(1);
    expect(notify).not.toHaveBeenCalled();
  });
});
