import { describe, it, expect } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { useLoading } from '../useLoading';

/**
 * The per-row start/stop buttons disable themselves while their request is in
 * flight, which is the only thing stopping a double click from sending the same
 * action twice.
 */
describe('useLoading', () => {
  it('is not loading before anything has been asked for', () => {
    const { result } = renderHook(() => useLoading());

    expect(result.current.isLoading).toBe(false);
  });

  it('reports loading while the action is in flight', async () => {
    const { result } = renderHook(() => useLoading());
    let settle!: () => void;

    await act(async () => {
      result.current.withLoading(() => new Promise<void>((resolve) => (settle = resolve)));
    });
    expect(result.current.isLoading).toBe(true);

    await act(async () => settle());
    expect(result.current.isLoading).toBe(false);
  });

  it('clears the flag when the action fails', async () => {
    // Left set, the button stays disabled for the rest of the session and the
    // row can never be started again.
    const { result } = renderHook(() => useLoading());

    await act(async () => {
      await result.current
        .withLoading(() => Promise.reject(new Error('daemon said 500')))
        .catch(() => undefined);
    });

    expect(result.current.isLoading).toBe(false);
  });

  it('passes the action’s result back to the caller', async () => {
    const { result } = renderHook(() => useLoading());
    let value: unknown;

    await act(async () => {
      value = await result.current.withLoading(() => Promise.resolve('done'));
    });

    expect(value).toBe('done');
  });

  it('rethrows rather than swallowing the failure', async () => {
    // The caller decides whether a failure is worth reporting; hiding it here
    // would make every failed start look like a successful one.
    const { result } = renderHook(() => useLoading());

    await expect(
      act(async () => {
        await result.current.withLoading(() => Promise.reject(new Error('nope')));
      })
    ).rejects.toThrow('nope');
  });
});
