import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderHook } from '@testing-library/react';

const showError = vi.hoisted(() => vi.fn());
vi.mock('../../tools/showError', () => ({ default: showError }));

const calls: unknown[][] = [];
const record =
  (name: string) =>
  (...args: unknown[]) => {
    calls.push([name, ...args]);
    return Promise.resolve();
  };

const store = vi.hoisted(() => ({ client: undefined as unknown, fileList: undefined as unknown }));
vi.mock('../useRootStore', () => ({ default: () => store }));

import { useFileActions } from '../useFileActions';

beforeEach(() => {
  calls.length = 0;
  showError.mockClear();
  store.client = { filesSetPriority: record('priority'), filesSetWanted: record('wanted') };
  store.fileList = { id: 7, fetchFiles: record('fetch') };
});

const actions = () => renderHook(() => useFileActions()).result.current;

describe('useFileActions — the choice of the priority column', () => {
  it('asks for the file again when a priority replaces "do not download"', async () => {
    actions().setLevel([1, 2], 3);
    await vi.waitFor(() =>
      expect(calls).toEqual([['wanted', 7, [1, 2], true], ['priority', 7, [1, 2], 3], ['fetch']])
    );
  });

  it('keeps the priority of a file that is no longer wanted', async () => {
    actions().setLevel([1], 0);
    await vi.waitFor(() => expect(calls).toEqual([['wanted', 7, [1], false], ['fetch']]));
  });

  it('reports a refusal, and goes no further', async () => {
    store.client = {
      filesSetPriority: record('priority'),
      filesSetWanted: () => Promise.reject(new Error('refused')),
    };
    actions().setLevel([1], 3);
    await vi.waitFor(() => expect(showError).toHaveBeenCalledTimes(1));
    expect(calls).toEqual([]);
  });

  it('does nothing once the list is closed', () => {
    store.fileList = undefined;
    expect(() => actions().setPriority([1], 3)).not.toThrow();
    expect(calls).toEqual([]);
  });
});
