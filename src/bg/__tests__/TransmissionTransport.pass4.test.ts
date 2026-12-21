import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import TransmissionTransport from '../TransmissionTransport';

const conflict = (token: string | null) => ({
  ok: false,
  status: 409,
  statusText: 'Conflict',
  headers: { get: () => token },
});
const success = () => ({
  ok: true,
  json: () => Promise.resolve({ result: 'success', arguments: {} }),
});

describe('TransmissionTransport (pass 4)', () => {
  let config = { authenticationRequired: false, login: '', password: '' };
  const onConnected = vi.fn();
  let transport: TransmissionTransport;

  beforeEach(() => {
    vi.clearAllMocks();
    config = { authenticationRequired: false, login: '', password: '' };
    transport = new TransmissionTransport({
      url: 'http://localhost:9091/transmission/rpc',
      getConfig: () => config,
      onConnected,
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('gives up after one replay when the daemon keeps answering 409', async () => {
    const fetchMock = vi.fn().mockResolvedValue(conflict('t'));
    vi.stubGlobal('fetch', fetchMock);
    await expect(transport.sendAction({ method: 'torrent-get' })).rejects.toMatchObject({
      code: 'INVALID_TOKEN',
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('replays a torrent-add once with the new session id after a 409', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(conflict('new')).mockResolvedValue(success());
    vi.stubGlobal('fetch', fetchMock);
    await transport.sendAction({ method: 'torrent-add', arguments: { filename: 'x' } });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const headers = fetchMock.mock.calls[1][1].headers as Record<string, string>;
    expect(headers['X-Transmission-Session-Id']).toBe('new');
  });

  it('never sends a torrent-add again after a network failure', async () => {
    const fetchMock = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'));
    vi.stubGlobal('fetch', fetchMock);
    await expect(transport.sendAction({ method: 'torrent-add' })).rejects.toBeInstanceOf(TypeError);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('retries a read after a network failure', async () => {
    vi.useFakeTimers();
    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValue(success());
    vi.stubGlobal('fetch', fetchMock);
    const done = transport.sendAction({ method: 'torrent-get' });
    await vi.advanceTimersByTimeAsync(1500);
    await expect(done).resolves.toMatchObject({ result: 'success' });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('encodes credentials beyond Latin-1 as UTF-8 instead of throwing', async () => {
    config = { authenticationRequired: true, login: 'José', password: 'пароль€' };
    const fetchMock = vi.fn().mockResolvedValue(success());
    vi.stubGlobal('fetch', fetchMock);
    await transport.sendAction({ method: 'session-get' });
    const headers = fetchMock.mock.calls[0][1].headers as Record<string, string>;
    const bytes = Uint8Array.from(atob(headers.Authorization.slice(6)), (c) => c.charCodeAt(0));
    expect(new TextDecoder().decode(bytes)).toBe('José:пароль€');
  });

  it('reads the credentials at send time, so a password change applies at once', async () => {
    const fetchMock = vi.fn().mockResolvedValue(success());
    vi.stubGlobal('fetch', fetchMock);
    config = { authenticationRequired: true, login: 'a', password: 'b' };
    await transport.sendAction({ method: 'session-get' });
    config = { authenticationRequired: true, login: 'a', password: 'c' };
    await transport.sendAction({ method: 'session-get' });
    const auth = (i: number) =>
      (fetchMock.mock.calls[i][1].headers as Record<string, string>).Authorization;
    expect(auth(0)).toBe('Basic ' + btoa('a:b'));
    expect(auth(1)).toBe('Basic ' + btoa('a:c'));
  });

  it('turns a daemon error result into TRANSMISSION_ERROR', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: () => Promise.resolve({ result: 'duplicate torrent', arguments: {} }),
      })
    );
    await expect(transport.sendAction({ method: 'torrent-get' })).rejects.toMatchObject({
      code: 'TRANSMISSION_ERROR',
      message: 'duplicate torrent',
    });
  });

  it('does not retry a 401', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      status: 401,
      statusText: 'Unauthorized',
      headers: { get: () => null },
    });
    vi.stubGlobal('fetch', fetchMock);
    await expect(transport.sendAction({ method: 'torrent-get' })).rejects.toMatchObject({
      code: 'RESPONSE_IS_NOT_OK',
      status: 401,
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
