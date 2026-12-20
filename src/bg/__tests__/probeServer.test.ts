import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import probeServer from '../probeServer';
import { toBasicAuthValue } from '../../tools/basicAuth';
import type { ServerConnection } from '../../tools/serverUrl';

const server = (hostname: string, ssl = false): ServerConnection => ({
  ssl,
  hostname,
  port: 9091,
  pathname: '/transmission/rpc',
});

type Answer = (init: RequestInit) => Response | Promise<Response>;

/** One answer per host, whatever is asked */
let hosts: Record<string, Answer>;

const header = (init: RequestInit, name: string) =>
  (init.headers as Record<string, string>)[name] ?? '';

const transmission: Answer = (init) =>
  header(init, 'X-Transmission-Session-Id') === 'id'
    ? new Response(JSON.stringify({ result: 'success', arguments: {} }))
    : new Response('', { status: 409, headers: { 'X-Transmission-Session-Id': 'id' } });

const says =
  (status: number, body = ''): Answer =>
  () =>
    new Response(body, { status });

const after =
  (ms: number, answer: Answer): Answer =>
  async (init) => {
    await new Promise((resolve) => setTimeout(resolve, ms));
    return answer(init);
  };

const fetchMock = vi.fn((url: string, init: RequestInit) => {
  const answer = hosts[new URL(url).hostname];
  return answer ? Promise.resolve(answer(init)) : Promise.reject(new TypeError('Failed to fetch'));
});

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('fetch', fetchMock);
  fetchMock.mockClear();
  hosts = {};
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('probeServer', () => {
  it('recognises a Transmission that gives its session id first', async () => {
    hosts = { nas: transmission };
    await expect(probeServer([server('nas')])).resolves.toEqual({
      status: 'ok',
      server: server('nas'),
    });
  });

  it.each([
    [401, 'auth'],
    [403, 'denied'],
    [421, 'host'],
    [404, 'notTransmission'],
    [409, 'notTransmission'],
    [500, 'notTransmission'],
  ])('reads a %i as %s', async (status, expected) => {
    hosts = { nas: says(status) };
    expect((await probeServer([server('nas')])).status).toBe(expected);
  });

  it.each(['<html>', '{"result":"no"}', 'null', ''])(
    'is not fooled by a page that answers %j',
    async (body) => {
      hosts = { nas: says(200, body) };
      expect((await probeServer([server('nas')])).status).toBe('notTransmission');
    }
  );

  it('says that nothing answers, for no candidate too', async () => {
    expect(await probeServer([server('gone')])).toEqual({ status: 'unreachable' });
    expect(await probeServer([])).toEqual({ status: 'unreachable' });
  });

  it('sends an account only when it is given one', async () => {
    hosts = { nas: transmission };
    await probeServer([server('nas')]);
    expect(fetchMock.mock.calls.every(([, init]) => !header(init, 'Authorization'))).toBe(true);

    fetchMock.mockClear();
    await probeServer([server('nas')], { login: 'me', password: 'pa€s' });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    for (const [, init] of fetchMock.mock.calls) {
      expect(header(init, 'Authorization')).toBe(toBasicAuthValue('me', 'pa€s'));
      // A redirect could take it to another host
      expect(init.redirect).toBe('manual');
    }
  });

  it('prefers the first of the list, even when it is slower', async () => {
    hosts = { first: after(500, transmission), second: transmission };
    const result = probeServer([server('first', true), server('second')]);
    await vi.advanceTimersByTimeAsync(1200);
    expect((await result).server?.hostname).toBe('first');
  });

  it('does not wait forever for a better one', async () => {
    hosts = { first: after(60_000, transmission), second: transmission };
    const result = probeServer([server('first', true), server('second')]);
    await vi.advanceTimersByTimeAsync(1600);
    expect((await result).server?.hostname).toBe('second');
  });

  it('tells the most useful of several failures', async () => {
    hosts = { page: says(200, '<html>'), closed: says(403) };
    const result = probeServer([server('gone'), server('page'), server('closed')]);
    expect(await result).toEqual({ status: 'denied' });
  });
});
