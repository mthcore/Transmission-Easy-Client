import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../TransmissionClient');
import bgSingleton from '../Bg';

/**
 * One notification for every torrent a seed time rule stopped in a check, not
 * one each: a first rule on a large library can stop dozens at once.
 */

const bg = bgSingleton as unknown as { seedTimeLimitNotify(names: string[]): void };

function lastNotification() {
  const calls = vi.mocked(chrome.notifications.create).mock.calls;
  return calls[calls.length - 1][1] as unknown as { title: string; message: string };
}

beforeEach(() => {
  vi.mocked(chrome.notifications.create).mockClear();
});

describe('seedTimeLimitNotify', () => {
  it('lists the stopped torrents under one title', () => {
    bg.seedTimeLimitNotify(['One', 'Two']);

    expect(chrome.notifications.create).toHaveBeenCalledTimes(1);
    expect(lastNotification()).toMatchObject({
      title: 'seedTimeLimitReached',
      message: 'One\nTwo',
    });
  });

  it('shortens a long list', () => {
    bg.seedTimeLimitNotify(['1', '2', '3', '4', '5']);

    expect(lastNotification().message).toBe('1\n2\n3\nandMore');
  });

  it('strips bidi controls from the names', () => {
    bg.seedTimeLimitNotify(['evil\u202Etxt.exe']);

    expect(lastNotification().message).toBe('eviltxt.exe');
  });
});
