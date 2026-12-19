import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, renderHook } from '@testing-library/react';
import type { Torrent } from '../../types/stores';

const showError = vi.hoisted(() => vi.fn());
vi.mock('../../tools/showError', () => ({ default: showError }));
vi.mock('../useRootStore', () => ({ default: () => ({}) }));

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
      const torrent = { id: 1, start: refuse, stop: refuse } as unknown as Torrent;
      const { result } = renderHook(() => useTorrentRow(torrent));

      await act(async () => result.current[handler]());

      expect(showError).toHaveBeenCalledTimes(1);
      expect(result.current.isStarting || result.current.isStopping).toBe(false);
    }
  );
});
