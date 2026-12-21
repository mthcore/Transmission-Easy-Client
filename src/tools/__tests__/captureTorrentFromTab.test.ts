import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import captureTorrentFromTab from '../captureTorrentFromTab';

/**
 * The background half of "click it and catch what comes out": it installs the
 * two capture scripts in the right worlds, waits for the relay's answer (the
 * page may ask the user something first, so that can be long), and returns
 * either the torrent itself or the request the click was about to make.
 */

const TORRENT = 'd8:announce9:http://a/4:infod6:lengthi1e4:name1:aee';

type SendMessage = (
  tabId: number,
  message: unknown,
  options: { frameId?: number },
  cb: (response: unknown) => void
) => void;
type ExecuteScript = (injection: unknown, cb: (results: unknown[]) => void) => void;

const runtime = chrome.runtime as unknown as {
  lastError: { message?: string } | null;
  getPlatformInfo?: (cb: () => void) => void;
};
const sendMessage = vi.mocked(chrome.tabs.sendMessage as unknown as SendMessage);
const executeScript = vi.mocked(chrome.scripting.executeScript as unknown as ExecuteScript);
const getPlatformInfo = vi.fn((cb: () => void) => cb());

function pageAnswers(response: unknown) {
  sendMessage.mockImplementation((_tab, _msg, _opts, cb) => cb(response));
}

function failWith(message?: string): (...args: unknown[]) => void {
  return (...args: unknown[]) => {
    const cb = args[args.length - 1] as (r?: unknown) => void;
    runtime.lastError = { message };
    cb(undefined);
    runtime.lastError = null;
  };
}

beforeEach(() => {
  runtime.lastError = null;
  runtime.getPlatformInfo = getPlatformInfo;
  getPlatformInfo.mockClear();
  sendMessage.mockReset();
  executeScript.mockReset();
  executeScript.mockImplementation((_injection, cb) => cb([]));
});

afterEach(() => {
  runtime.lastError = null;
  delete runtime.getPlatformInfo;
  vi.useRealTimers();
});

describe('captureTorrentFromTab — what the click gives', () => {
  it('returns the torrent the click produced', async () => {
    pageAnswers({
      result: { base64: btoa(TORRENT), name: 'a.torrent', mime: 'application/x-bittorrent' },
    });
    const found = await captureTorrentFromTab(7, 2);

    expect('blob' in found).toBe(true);
    const { blob } = found as { blob: Blob };
    expect(await blob.text()).toBe(TORRENT);
    expect(blob.type).toBe('application/x-bittorrent');
  });

  it('labels the bytes as a torrent when the page gave them no type', async () => {
    pageAnswers({ result: { base64: btoa(TORRENT), name: 'a.torrent', mime: '' } });
    const { blob } = (await captureTorrentFromTab(7)) as { blob: Blob };
    expect(blob.type).toBe('application/x-bittorrent');
  });

  it('returns the request the click was about to make, for the caller to download', async () => {
    const request = {
      url: 'https://tracker.example/dl.php',
      fields: [['id', '1']],
      multipart: false,
    };
    pageAnswers({ result: request });
    await expect(captureTorrentFromTab(7)).resolves.toEqual({ request });
  });
});

describe('captureTorrentFromTab — injecting the scripts', () => {
  it('installs the page hooks in the main world before the relay, in the clicked frame', async () => {
    // The hooks must be in place before the relay re-clicks anything, and only
    // an extension-injected MAIN-world file gets past a nonce CSP
    pageAnswers({ result: { url: 'https://tracker.example/a' } });
    await captureTorrentFromTab(7, 2);

    expect(executeScript.mock.calls.map((c) => c[0])).toEqual([
      { target: { tabId: 7, frameIds: [2] }, files: ['tabCaptureMain.js'], world: 'MAIN' },
      { target: { tabId: 7, frameIds: [2] }, files: ['tabCapture.js'] },
    ]);
    expect(sendMessage.mock.calls[0].slice(0, 3)).toEqual([
      7,
      { action: 'captureTorrent' },
      { frameId: 2 },
    ]);
  });

  it('targets the top frame when its id 0 is given', async () => {
    pageAnswers({ result: { url: 'https://tracker.example/a' } });
    await captureTorrentFromTab(7, 0);
    expect(executeScript.mock.calls[0][0]).toMatchObject({ target: { tabId: 7, frameIds: [0] } });
  });

  it('says the page could not be reached when the hooks cannot be injected', async () => {
    executeScript.mockImplementation(failWith('Cannot access a chrome:// URL'));
    await expect(captureTorrentFromTab(7)).rejects.toMatchObject({
      code: 'INJECT_FAILED',
      message: 'Cannot access a chrome:// URL',
    });
    expect(executeScript).toHaveBeenCalledTimes(1);
    expect(sendMessage).not.toHaveBeenCalled();
  });

  it('fails the same way when only the relay cannot be injected', async () => {
    executeScript
      .mockImplementationOnce((_injection, cb) => cb([]))
      .mockImplementationOnce(failWith());
    await expect(captureTorrentFromTab(7)).rejects.toMatchObject({
      code: 'INJECT_FAILED',
      message: 'executeScript failed',
    });
    expect(sendMessage).not.toHaveBeenCalled();
  });
});

describe('captureTorrentFromTab — when the page answers badly', () => {
  it('fails when the relay does not answer at all', async () => {
    sendMessage.mockImplementation(
      failWith('The message port closed before a response was received.')
    );
    await expect(captureTorrentFromTab(7)).rejects.toMatchObject({
      message: 'The message port closed before a response was received.',
    });
  });

  it('fails on an empty answer', async () => {
    pageAnswers(undefined);
    await expect(captureTorrentFromTab(7)).rejects.toThrow('Response is empty');
  });

  it('fails on an answer without a result', async () => {
    pageAnswers({});
    await expect(captureTorrentFromTab(7)).rejects.toThrow('Response result is empty');
  });

  it('keeps the code of the error the relay sent, so the user is told why', async () => {
    pageAnswers({ error: { message: 'No right-clicked element', code: 'NO_TARGET' } });
    await expect(captureTorrentFromTab(7)).rejects.toMatchObject({
      message: 'No right-clicked element',
      code: 'NO_TARGET',
    });
  });

  it('still fails with a message when the error carried none', async () => {
    pageAnswers({ error: {} });
    await expect(captureTorrentFromTab(7)).rejects.toThrow('Unknown error');
  });
});

describe('captureTorrentFromTab — waiting for the user', () => {
  it('keeps the background awake while the page waits, and stops once answered', async () => {
    // Chrome stops a worker idle for 30 s; the page may be showing a captcha or
    // a confirm() for longer than that, and the answer would arrive to nobody
    vi.useFakeTimers();
    let answer!: (r: unknown) => void;
    sendMessage.mockImplementation((_tab, _msg, _opts, cb) => (answer = cb));

    const pending = captureTorrentFromTab(7);
    await vi.advanceTimersByTimeAsync(65_000);
    expect(getPlatformInfo).toHaveBeenCalledTimes(3);

    answer({ result: { url: 'https://tracker.example/a' } });
    await pending;
    await vi.advanceTimersByTimeAsync(60_000);
    expect(getPlatformInfo).toHaveBeenCalledTimes(3);
  });

  it('stops keeping awake after a failed answer too', async () => {
    vi.useFakeTimers();
    sendMessage.mockImplementation(failWith('gone'));
    await expect(captureTorrentFromTab(7)).rejects.toThrow();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(getPlatformInfo).not.toHaveBeenCalled();
  });
});
