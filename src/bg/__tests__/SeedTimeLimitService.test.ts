import { describe, it, expect, vi, beforeEach, afterEach, type Mock } from 'vitest';
import SeedTimeLimitService from '../SeedTimeLimitService';
import type TransmissionTransport from '../TransmissionTransport';
import type { SeedTimeRule } from '../../types/seedTimeLimit';
import { SEED_TIME_CHECK_INTERVAL } from '../../constants';

/**
 * Stopping torrents behind the user's back is only acceptable if it is
 * predictable: a torrent is stopped once its seeding time passes the rule for
 * its tracker, and never a second time. These tests pin the cases where that
 * could go wrong: a torrent still downloading, a tracker that merely looks
 * alike, a torrent the user restarted, and a check that runs too often.
 */

const URL = 'http://nas.local:9091/transmission/rpc';
const HOUR = 3600;

interface Torrent {
  hashString: string;
  name: string;
  status: number;
  secondsSeeding: number;
  trackers: { announce: string }[];
}

let storage: Record<string, unknown>;
let torrents: Torrent[];
let sendAction: Mock;
let notify: Mock<(names: string[]) => void>;
let rules: SeedTimeRule[];

function torrent(hash: string, overrides: Partial<Torrent> = {}): Torrent {
  return {
    hashString: hash,
    name: `Torrent ${hash}`,
    status: 6,
    secondsSeeding: 50 * HOUR,
    trackers: [{ announce: 'https://tracker.example.org/announce?passkey=x' }],
    ...overrides,
  };
}

function build() {
  const transport = { url: URL, sendAction } as unknown as TransmissionTransport;
  return new SeedTimeLimitService(transport, () => rules, { seedTimeLimitNotify: notify });
}

function stopCalls(): string[][] {
  return sendAction.mock.calls
    .filter(([body]) => body.method === 'torrent-stop')
    .map(([body]) => body.arguments.ids);
}

beforeEach(() => {
  storage = {};
  torrents = [];
  rules = [{ tracker: 'example.org', hours: 48, enabled: true }];
  notify = vi.fn();
  sendAction = vi.fn(async (body: { method: string }) => {
    if (body.method === 'torrent-get') return { result: 'success', arguments: { torrents } };
    return { result: 'success', arguments: {} };
  });
  vi.mocked(chrome.storage.local.get).mockImplementation(((
    query: string,
    cb: (items: Record<string, unknown>) => void
  ) => cb(query in storage ? { [query]: storage[query] } : {})) as never);
  vi.mocked(chrome.storage.local.set).mockImplementation(((
    items: Record<string, unknown>,
    cb: () => void
  ) => {
    Object.assign(storage, items);
    cb();
  }) as never);
});

afterEach(() => {
  vi.useRealTimers();
});

describe('SeedTimeLimitService — what it stops', () => {
  it('stops a seeding torrent past the limit, by hash, and says so', async () => {
    torrents = [torrent('aaa')];

    const stopped = await build().check();

    expect(stopped).toEqual(['Torrent aaa']);
    expect(stopCalls()).toEqual([['aaa']]);
    expect(notify).toHaveBeenCalledWith(['Torrent aaa']);
  });

  it('leaves a torrent that has not seeded long enough', async () => {
    torrents = [torrent('aaa', { secondsSeeding: 47 * HOUR })];

    await build().check();

    expect(stopCalls()).toEqual([]);
    expect(notify).not.toHaveBeenCalled();
  });

  it('leaves torrents that are not seeding: downloading, checking, stopped', async () => {
    torrents = [
      torrent('aaa', { status: 4 }),
      torrent('bbb', { status: 2 }),
      torrent('ccc', { status: 0 }),
    ];

    await build().check();

    expect(stopCalls()).toEqual([]);
  });

  it('counts a torrent waiting in the seed queue as seeding', async () => {
    torrents = [torrent('aaa', { status: 5 })];

    await build().check();

    expect(stopCalls()).toEqual([['aaa']]);
  });

  it('applies a rule to subdomains, not to look-alike hosts', async () => {
    torrents = [
      torrent('aaa', { trackers: [{ announce: 'udp://open.example.org:6969' }] }),
      torrent('bbb', { trackers: [{ announce: 'https://badexample.org/announce' }] }),
      torrent('ccc', { trackers: [] }),
    ];

    await build().check();

    expect(stopCalls()).toEqual([['aaa']]);
  });

  it('ignores disabled rules', async () => {
    rules = [{ tracker: 'example.org', hours: 1, enabled: false }];
    torrents = [torrent('aaa')];

    await build().check();

    expect(sendAction).not.toHaveBeenCalled();
  });

  it('ignores a malformed rule rather than applying it', async () => {
    rules = [{ tracker: 'example.org', hours: 0, enabled: true }];
    torrents = [torrent('aaa')];

    await build().check();

    expect(sendAction).not.toHaveBeenCalled();
  });

  it('skips a torrent whose fields are not what a daemon sends', async () => {
    torrents = [{ ...torrent('aaa'), secondsSeeding: undefined as unknown as number }];

    await build().check();

    expect(stopCalls()).toEqual([]);
  });
});

describe('SeedTimeLimitService — once only', () => {
  it('never stops the same torrent twice, even after the user restarts it', async () => {
    torrents = [torrent('aaa')];
    rules = [{ tracker: 'example.org', hours: 48, enabled: true }];
    await build().check();

    // A new service, as after a service-worker restart: the memory is storage
    await build().check();

    expect(stopCalls()).toEqual([['aaa']]);
  });

  it('remembers torrents per server', async () => {
    torrents = [torrent('aaa')];
    await build().check();

    expect(storage._seedTimeStopped).toEqual({ [URL]: ['aaa'] });
  });

  it('forgets torrents the daemon no longer has', async () => {
    storage._seedTimeStopped = { [URL]: ['gone', 'aaa'], other: ['x'] };
    torrents = [torrent('aaa', { secondsSeeding: 0 })];

    await build().check();

    expect(storage._seedTimeStopped).toEqual({ [URL]: ['aaa'], other: ['x'] });
  });
});

describe('SeedTimeLimitService — pacing', () => {
  it('checks at most once per interval while the rules stay the same', async () => {
    vi.useFakeTimers();
    const service = build();
    await service.check();
    await service.check();
    expect(sendAction).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(SEED_TIME_CHECK_INTERVAL);
    await service.check();
    expect(sendAction).toHaveBeenCalledTimes(2);
  });

  it('checks at once when the rules change', async () => {
    const service = build();
    await service.check();
    rules = [{ tracker: 'example.org', hours: 24, enabled: true }];

    await service.check();

    expect(sendAction).toHaveBeenCalledTimes(2);
  });

  it('asks the daemon nothing when no rule is on', async () => {
    rules = [];

    await build().check();

    expect(sendAction).not.toHaveBeenCalled();
  });
});

describe('SeedTimeLimitService — for the options page', () => {
  it('counts the torrents a rule would stop now, without stopping them', async () => {
    rules = [];
    torrents = [torrent('aaa'), torrent('bbb', { secondsSeeding: HOUR })];

    const count = await build().preview({ tracker: 'example.org', hours: 48, enabled: false });

    expect(count).toBe(1);
    expect(stopCalls()).toEqual([]);
  });

  it('does not count torrents already stopped once', async () => {
    storage._seedTimeStopped = { [URL]: ['aaa'] };
    torrents = [torrent('aaa')];

    const count = await build().preview({ tracker: 'example.org', hours: 1, enabled: true });

    expect(count).toBe(0);
  });

  it('refuses a malformed rule', async () => {
    await expect(
      build().preview({ tracker: 'not a host', hours: 1, enabled: true })
    ).rejects.toThrow();
  });

  it('lists the tracker hosts in use, once each, sorted', async () => {
    torrents = [
      torrent('aaa', { trackers: [{ announce: 'https://b.example.org/a' }] }),
      torrent('bbb', {
        trackers: [
          { announce: 'https://a.example.net/a' },
          { announce: 'https://b.example.org/x' },
        ],
      }),
    ];

    expect(await build().getTrackerHosts()).toEqual(['a.example.net', 'b.example.org']);
  });
});

describe('SeedTimeLimitService — after a failure', () => {
  it('tries again at the next poll, not one interval later', async () => {
    torrents = [torrent('a')];
    const service = build();
    sendAction.mockRejectedValueOnce(new Error('down'));
    await expect(service.check()).rejects.toThrow('down');
    expect(await service.check()).toEqual(['Torrent a']);
  });
});
