import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import downloadFileFromTab from '../downloadFileFromTab';

/**
 * The background half of the in-page download: it injects tabUrlFetch.js into
 * the frame that was right-clicked and turns its answer back into a Blob. The
 * context menu decides from the error code whether to try the background fetch
 * next, so a failure must keep the code the page gave it — losing it would turn
 * a "file too big" into a second, pointless download from the background.
 */

const TORRENT = 'd8:announce9:http://a/4:infod6:lengthi1e4:name1:aee';

type SendMessage = (
  tabId: number,
  message: unknown,
  options: { frameId?: number },
  cb: (response: unknown) => void
) => void;
type ExecuteScript = (injection: unknown, cb: (results: unknown[]) => void) => void;

const runtime = chrome.runtime as unknown as { lastError: { message: string } | null };
const sendMessage = vi.mocked(chrome.tabs.sendMessage as unknown as SendMessage);
const executeScript = vi.mocked(chrome.scripting.executeScript as unknown as ExecuteScript);

/** The page answers this. */
function pageAnswers(response: unknown) {
  sendMessage.mockImplementation((_tab, _msg, _opts, cb) => cb(response));
}

/** The call fails the way the chrome API reports it: lastError, read in the callback. */
function failWith(message: string): (...args: unknown[]) => void {
  return (...args: unknown[]) => {
    const cb = args[args.length - 1] as (r?: unknown) => void;
    runtime.lastError = { message };
    cb(undefined);
    runtime.lastError = null;
  };
}

function torrentAnswer(
  headers: [string, string][] = [['content-type', 'application/x-bittorrent']],
  url?: string
) {
  return { result: { response: { url, headers }, base64: btoa(TORRENT) } };
}

beforeEach(() => {
  runtime.lastError = null;
  sendMessage.mockReset();
  executeScript.mockReset();
  executeScript.mockImplementation((_injection, cb) => cb([]));
});

afterEach(() => {
  runtime.lastError = null;
});

describe('downloadFileFromTab — success', () => {
  it('returns the torrent the page downloaded, with its type', async () => {
    pageAnswers(torrentAnswer());
    const { blob, finalUrl } = await downloadFileFromTab('https://tracker.example/get?id=1', 7);

    expect(await blob.text()).toBe(TORRENT);
    expect(blob.type).toBe('application/x-bittorrent');
    expect(finalUrl).toBe('https://tracker.example/get?id=1');
  });

  it('reports the address the download was redirected to', async () => {
    // The final address is what names the file and decides which site it is from
    pageAnswers(torrentAnswer(undefined, 'https://cdn.tracker.example/a.torrent'));
    const { finalUrl } = await downloadFileFromTab('https://tracker.example/get?id=1', 7);
    expect(finalUrl).toBe('https://cdn.tracker.example/a.torrent');
  });

  it('leaves the type empty when the site sent none', async () => {
    pageAnswers(torrentAnswer([]));
    const { blob } = await downloadFileFromTab('https://tracker.example/get', 7);
    expect(blob.type).toBe('');
  });

  it('injects the fetcher into the frame that was clicked, and asks that frame', async () => {
    pageAnswers(torrentAnswer());
    await downloadFileFromTab('https://tracker.example/get', 7, 3);

    expect(executeScript.mock.calls[0][0]).toEqual({
      target: { tabId: 7, frameIds: [3] },
      files: ['tabUrlFetch.js'],
    });
    expect(sendMessage.mock.calls[0][0]).toBe(7);
    expect(sendMessage.mock.calls[0][2]).toEqual({ frameId: 3 });
  });

  it('targets the top frame when its id 0 is given, not the whole tab', async () => {
    pageAnswers(torrentAnswer());
    await downloadFileFromTab('https://tracker.example/get', 7, 0);
    expect(executeScript.mock.calls[0][0]).toMatchObject({ target: { frameIds: [0] } });
  });

  it('injects into the tab when no frame is known', async () => {
    pageAnswers(torrentAnswer());
    await downloadFileFromTab('https://tracker.example/get', 7);
    expect(executeScript.mock.calls[0][0]).toEqual({
      target: { tabId: 7 },
      files: ['tabUrlFetch.js'],
    });
  });

  it('passes a form on to the page whole, so it is sent the same way', async () => {
    pageAnswers(torrentAnswer());
    const form = {
      url: 'https://tracker.example/download.php',
      fields: [['id', '42']] as [string, string][],
      multipart: true,
    };
    await downloadFileFromTab(form, 7);
    expect(sendMessage.mock.calls[0][1]).toEqual({ action: 'fetchUrl', ...form });
  });
});

describe('downloadFileFromTab — what is refused before anything runs', () => {
  it.each(['magnet:?xt=urn:btih:abc', 'javascript:alert(1)', 'file:///etc/passwd', 'ftp://a/b'])(
    'refuses %s without touching the page',
    async (url) => {
      await expect(downloadFileFromTab(url, 7)).rejects.toMatchObject({
        code: 'LINK_IS_NOT_SUPPORTED',
      });
      expect(executeScript).not.toHaveBeenCalled();
      expect(sendMessage).not.toHaveBeenCalled();
    }
  );

  it('accepts an address in capitals', async () => {
    pageAnswers(torrentAnswer());
    await expect(downloadFileFromTab('HTTPS://TRACKER.EXAMPLE/A', 7)).resolves.toBeDefined();
  });
});

describe('downloadFileFromTab — when the page cannot help', () => {
  it('fails without asking when the script cannot be injected', async () => {
    // A tab on the Web Store, a PDF viewer or a page that has since gone: the
    // caller falls back to the background fetch on any such failure
    executeScript.mockImplementation(failWith('Cannot access contents of the page'));
    await expect(downloadFileFromTab('https://tracker.example/get', 7)).rejects.toMatchObject({
      message: 'Cannot access contents of the page',
    });
    expect(sendMessage).not.toHaveBeenCalled();
  });

  it('fails when nothing in the page answers', async () => {
    sendMessage.mockImplementation(failWith('Could not establish connection.'));
    await expect(downloadFileFromTab('https://tracker.example/get', 7)).rejects.toMatchObject({
      message: 'Could not establish connection.',
    });
  });

  it('fails on an empty answer', async () => {
    pageAnswers(undefined);
    await expect(downloadFileFromTab('https://tracker.example/get', 7)).rejects.toThrow(
      'Response is empty'
    );
  });

  it('fails on an answer with neither a result nor an error', async () => {
    pageAnswers({});
    await expect(downloadFileFromTab('https://tracker.example/get', 7)).rejects.toThrow(
      'Response result is empty'
    );
  });

  it('keeps the code the page gave the error, which decides the fallback', async () => {
    // FILE_SIZE_EXCEEDED stops the caller from downloading it all over again
    pageAnswers({
      error: { message: 'Size is more than 10 MB', code: 'FILE_SIZE_EXCEEDED', name: 'Error' },
    });
    await expect(downloadFileFromTab('https://tracker.example/get', 7)).rejects.toMatchObject({
      message: 'Size is more than 10 MB',
      code: 'FILE_SIZE_EXCEEDED',
    });
  });

  it('keeps the name of the error too', async () => {
    pageAnswers({ error: { message: 'Failed to fetch', name: 'TypeError' } });
    const err = await downloadFileFromTab('https://tracker.example/get', 7).catch((e) => e);
    expect(err.name).toBe('TypeError');
    expect(err.code).toBeUndefined();
  });

  it('still fails with a message when the page sent an error without one', async () => {
    pageAnswers({ error: {} });
    await expect(downloadFileFromTab('https://tracker.example/get', 7)).rejects.toThrow(
      'Unknown error'
    );
  });
});
