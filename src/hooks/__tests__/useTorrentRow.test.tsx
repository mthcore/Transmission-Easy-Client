import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, renderHook } from '@testing-library/react';
import type { Torrent } from '../../types/stores';

const showError = vi.hoisted(() => vi.fn());
vi.mock('../../tools/showError', () => ({ default: showError }));
const store = vi.hoisted(() => ({ client: { torrentsStart: vi.fn(), torrentsStop: vi.fn() } }));
vi.mock('../useRootStore', () => ({ default: () => store }));

import { useTorrentRow } from '../useTorrentRow';

afterEach(() => {
  cleanup();
  showError.mockClear();
});

describe('useTorrentRow', () => {
  it.each(['handleStart', 'handleStop'] as const)(
    'says so when the server refuses %s, and frees the button',
    async (handler) => {
      const refuse = () => Promise.reject(new Error('daemon said 500'));
      store.client.torrentsStart.mockImplementation(refuse);
      store.client.torrentsStop.mockImplementation(refuse);
      const { result } = renderHook(() => useTorrentRow({ id: 1 } as Torrent, false));

      await act(async () => result.current[handler]());

      expect(showError).toHaveBeenCalledTimes(1);
      expect(result.current.isStarting || result.current.isStopping).toBe(false);
    }
  );

  it('starts and stops this torrent only', async () => {
    store.client.torrentsStart.mockReset();
    store.client.torrentsStop.mockReset();
    const { result } = renderHook(() => useTorrentRow({ id: 5 } as Torrent, false));

    await act(async () => result.current.handleStart());
    expect(store.client.torrentsStart).toHaveBeenCalledWith([5]);
    await act(async () => result.current.handleStop());
    expect(store.client.torrentsStop).toHaveBeenCalledWith([5]);
  });
});
