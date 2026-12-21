import { describe, it, expect, vi, beforeAll, beforeEach, afterEach } from 'vitest';
import { DOWNLOAD_TIMEOUT, MAX_FETCH_SIZE } from '../constants';

/**
 * The script injected into a page to download a torrent with the page's own
 * cookies. The background trusts what it sends back and hands the bytes to the
 * daemon, so the limits that protect the visitor's tab (size cap, timeout,
 * the leave-page guard) have to be enforced here: nothing upstream can stop a
 * read that is already running in the page.
 */

const TORRENT = 'd8:announce9:http://a/4:infod6:lengthi1e4:name1:aee';

type Answer = {
  result?: {
    response: { url: string; status: number; headers: [string, string][] };
    base64: string;
  };
  error?: { message?: string; code?: string; name?: string };
};
type Listener = (message: unknown, sender: unknown, respond: (a: Answer) => void) => unknown;

let listener: Listener;
let fetchMock: ReturnType<typeof vi.fn>;

function reply(
  body: string | Uint8Array[],
  init: { status?: number; headers?: Record<string, string>; url?: string } = {}
): Response {
  const status = init.status ?? 200;
  const chunks = typeof body === 'string' ? [new TextEncoder().encode(body)] : body;
  let i = 0;
  const cancel = vi.fn(() => Promise.resolve());
  return {
    ok: status >= 200 && status < 300,
    status,
    statusText: status === 200 ? 'OK' : 'Not Found',
    url: init.url ?? 'https://tracker.example/get?id=1',
    type: 'basic',
    redirected: false,
    headers: new Headers(init.headers ?? { 'Content-Type': 'application/x-bittorrent' }),
    body: {
      getReader: () => ({
        read: () =>
          Promise.resolve(i < chunks.length ? { done: false, value: chunks[i++] } : { done: true }),
        cancel,
        releaseLock: () => {},
      }),
    },
  } as unknown as Response;
}

function ask(message: unknown): Promise<Answer> {
  return new Promise((resolve) => {
    listener(message, {}, resolve);
  });
}

function decode(base64: string): string {
  return atob(base64);
}

beforeAll(async () => {
  await import('../tabUrlFetch');
  const addListener = chrome.runtime.onMessage.addListener as unknown as {
    mock: { calls: [Listener][] };
  };
  listener = addListener.mock.calls[0][0];
});

beforeEach(() => {
  fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);
  window.onbeforeunload = null;
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('tabUrlFetch — downloading from the page', () => {
  it('sends back the torrent the site answered, with where it really came from', async () => {
    fetchMock.mockResolvedValue(
      reply(TORRENT, { url: 'https://cdn.tracker.example/file.torrent' })
    );
    const answer = await ask({ action: 'fetchUrl', url: 'https://tracker.example/get?id=1' });

    expect(answer.error).toBeUndefined();
    expect(decode(answer.result!.base64)).toBe(TORRENT);
    // The final address names the file and decides which site it belongs to
    expect(answer.result!.response.url).toBe('https://cdn.tracker.example/file.torrent');
    expect(answer.result!.response.headers).toContainEqual([
      'content-type',
      'application/x-bittorrent',
    ]);
  });

  it('asks with a plain GET for a link', async () => {
    fetchMock.mockResolvedValue(reply(TORRENT));
    await ask({ action: 'fetchUrl', url: 'https://tracker.example/get?id=1' });

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://tracker.example/get?id=1');
    expect(init.method).toBeUndefined();
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });

  it('sends a form again as the page would have, fields included', async () => {
    // Some trackers only hand out the torrent in answer to a POST; sending a GET
    // instead returns the login page or a 405
    fetchMock.mockResolvedValue(reply(TORRENT));
    await ask({
      action: 'fetchUrl',
      url: 'https://tracker.example/download.php',
      fields: [
        ['id', '42'],
        ['key', 'abc'],
      ],
    });

    const [, init] = fetchMock.mock.calls[0];
    expect(init.method).toBe('POST');
    expect(String(init.body)).toBe('id=42&key=abc');
  });

  it('reports the status of a site that refused, so the caller can say why', async () => {
    fetchMock.mockResolvedValue(reply('nope', { status: 404 }));
    const answer = await ask({ action: 'fetchUrl', url: 'https://tracker.example/gone' });

    expect(answer.result).toBeUndefined();
    expect(answer.error).toMatchObject({ code: 'RESPONSE_IS_NOT_OK', message: '404: Not Found' });
  });

  it('reports a network failure as an error rather than staying silent', async () => {
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));
    const answer = await ask({ action: 'fetchUrl', url: 'https://tracker.example/get' });

    expect(answer.error).toMatchObject({ name: 'TypeError', message: 'Failed to fetch' });
  });

  it('refuses a message without an address', async () => {
    const answer = await ask({ action: 'fetchUrl' });
    expect(answer.error?.message).toBe('URL is required');
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('tabUrlFetch — the size limit', () => {
  it('refuses a file announced as too big without reading it', async () => {
    const response = reply(TORRENT, {
      headers: { 'Content-Length': String(MAX_FETCH_SIZE + 1) },
    });
    const getReader = vi.spyOn(response.body!, 'getReader');
    fetchMock.mockResolvedValue(response);

    const answer = await ask({ action: 'fetchUrl', url: 'https://tracker.example/huge' });

    expect(answer.error?.code).toBe('FILE_SIZE_EXCEEDED');
    expect(getReader).not.toHaveBeenCalled();
  });

  it('stops a file that grows too big without announcing its size', async () => {
    // A chunked reply carries no Content-Length: only the running total can
    // stop it before it fills the visitor's tab
    const chunk = new Uint8Array(MAX_FETCH_SIZE / 4 + 1);
    fetchMock.mockResolvedValue(reply([chunk, chunk, chunk, chunk, chunk], { headers: {} }));

    const answer = await ask({ action: 'fetchUrl', url: 'https://tracker.example/endless' });

    expect(answer.error?.code).toBe('FILE_SIZE_EXCEEDED');
    expect(answer.result).toBeUndefined();
  });

  it('accepts a file exactly at the limit', async () => {
    fetchMock.mockResolvedValue(reply([new Uint8Array(MAX_FETCH_SIZE)], { headers: {} }));
    const answer = await ask({ action: 'fetchUrl', url: 'https://tracker.example/big' });

    expect(answer.error).toBeUndefined();
    expect(atob(answer.result!.base64)).toHaveLength(MAX_FETCH_SIZE);
  });
});

describe('tabUrlFetch — a site that never answers', () => {
  it('gives up after the download timeout', async () => {
    vi.useFakeTimers();
    fetchMock.mockImplementation(
      (_url: string, init: RequestInit) =>
        new Promise((_resolve, reject) => {
          init.signal!.addEventListener('abort', () =>
            reject(new DOMException('The operation was aborted.', 'AbortError'))
          );
        })
    );

    const pending = ask({ action: 'fetchUrl', url: 'https://tracker.example/stalled' });
    await vi.advanceTimersByTimeAsync(DOWNLOAD_TIMEOUT - 1);
    let settled = false;
    void pending.then(() => (settled = true));
    await vi.advanceTimersByTimeAsync(0);
    expect(settled).toBe(false);

    await vi.advanceTimersByTimeAsync(1);
    expect((await pending).error?.code).toBe('FETCH_TIMEOUT');
  });
});

describe('tabUrlFetch — the leave-page guard', () => {
  it('asks before the page is left while a download runs, and stops asking after', async () => {
    // Leaving the page kills the fetch, and the torrent with it
    let finish!: (r: Response) => void;
    fetchMock.mockReturnValue(new Promise<Response>((resolve) => (finish = resolve)));

    const pending = ask({ action: 'fetchUrl', url: 'https://tracker.example/slow' });
    expect(window.onbeforeunload).toBeTypeOf('function');

    finish(reply(TORRENT));
    await pending;
    expect(window.onbeforeunload).toBeNull();
  });

  it('keeps asking until the last of two downloads is done', async () => {
    const finishers: ((r: Response) => void)[] = [];
    fetchMock.mockImplementation(() => new Promise<Response>((resolve) => finishers.push(resolve)));

    const first = ask({ action: 'fetchUrl', url: 'https://tracker.example/1' });
    const second = ask({ action: 'fetchUrl', url: 'https://tracker.example/2' });

    finishers[0](reply(TORRENT));
    await first;
    expect(window.onbeforeunload).toBeTypeOf('function');

    finishers[1](reply(TORRENT));
    await second;
    expect(window.onbeforeunload).toBeNull();
  });

  it('lifts the guard after a failure too', async () => {
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));
    await ask({ action: 'fetchUrl', url: 'https://tracker.example/x' });
    expect(window.onbeforeunload).toBeNull();
  });
});

describe('tabUrlFetch — sharing the page with other scripts', () => {
  it('leaves a message meant for another script unanswered', () => {
    // tabCapture.js listens in the same page: answering its 'captureTorrent'
    // with an error would win the race and break the capture
    const respond = vi.fn();
    expect(listener({ action: 'captureTorrent' }, {}, respond)).toBeUndefined();
    expect(listener(undefined, {}, respond)).toBeUndefined();
    expect(respond).not.toHaveBeenCalled();
  });

  it('keeps the channel open for its own asynchronous answer', () => {
    fetchMock.mockResolvedValue(reply(TORRENT));
    expect(listener({ action: 'fetchUrl', url: 'https://tracker.example/' }, {}, vi.fn())).toBe(
      true
    );
  });

  it('listens only once however many times it is injected', async () => {
    // Each right-click injects the file again: a second listener would fetch
    // every torrent twice
    const addListener = vi.mocked(chrome.runtime.onMessage.addListener);
    const before = addListener.mock.calls.length;
    vi.resetModules();
    await import('../tabUrlFetch');
    expect(addListener.mock.calls).toHaveLength(before);
  });

  it('listens again in place of a copy an update left behind', async () => {
    // The old copy stays in the page after the extension is updated, but its
    // extension is gone: its runtime has no id any more, and nothing answers
    window.tabUrlFetch = () => Boolean(undefined);
    const addListener = vi.mocked(chrome.runtime.onMessage.addListener);
    const before = addListener.mock.calls.length;
    vi.resetModules();
    await import('../tabUrlFetch');
    expect(addListener.mock.calls).toHaveLength(before + 1);
  });
});
