import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../TransmissionClient');

import bgSingleton from '../Bg';
import { ALARM_NAME } from '../Daemon';

/**
 * A new installation has no server yet. Its background used to ask an empty
 * address for the list, four times over, at every alarm.
 */
const bg = bgSingleton as unknown as {
  handleAlarm(alarm: { name: string }): void;
  bgStore: unknown;
  daemon: unknown;
  initPromise: Promise<void>;
};

const handleFire = vi.fn();
const { bgStore, daemon, initPromise } = bg;

beforeEach(() => {
  handleFire.mockClear();
  bg.daemon = { isActive: true, handleFire };
  bg.initPromise = Promise.resolve();
});
afterEach(() => Object.assign(bg, { bgStore, daemon, initPromise }));

describe('Bg — the background poll', () => {
  it.each([
    ['', 0],
    ['nas.local', 1],
  ])('with the server "%s" fires %i time(s)', async (hostname, times) => {
    bg.bgStore = { config: { hostname } };

    bg.handleAlarm({ name: ALARM_NAME });
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(handleFire).toHaveBeenCalledTimes(times);
  });
});
