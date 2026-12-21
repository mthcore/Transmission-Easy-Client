import { describe, it, expect, beforeAll } from 'vitest';
import { postMessageLikeABrowser, sendFrom } from '../test/browserPostMessage';

/**
 * The MAIN-world hooks: armed with a nonce, they must catch the page's own
 * blob torrent download (createObjectURL + <a download>.click()), relay the
 * bytes by postMessage, and suppress the file download; disarmed, they must be
 * inert.
 */

const TORRENT =
  'd8:announce9:http://a/4:infod6:lengthi1e4:name1:a12:piece lengthi1e6:pieces20:aaaaaaaaaaaaaaaaaaaaee';

function waitForMessage(predicate: (data: Record<string, unknown>) => boolean, ms = 1500) {
  return new Promise<Record<string, unknown>>((resolve, reject) => {
    const timer = setTimeout(() => {
      window.removeEventListener('message', onMessage);
      reject(new Error('timeout'));
    }, ms);
    function onMessage(e: MessageEvent) {
      const data = e.data as Record<string, unknown>;
      if (data && predicate(data)) {
        clearTimeout(timer);
        window.removeEventListener('message', onMessage);
        resolve(data);
      }
    }
    window.addEventListener('message', onMessage);
  });
}

describe('tabCaptureMain hooks', () => {
  let clicks = 0;
  /** The links the browser was asked to follow, as they were when clicked */
  const followed: { href: string; download: string | null }[] = [];
  const opened: unknown[][] = [];
  const blobAt = new Map<string, Blob>();

  beforeAll(async () => {
    // jsdom has no createObjectURL: provide a minimal one before the hooks wrap it
    const store = blobAt;
    let n = 0;
    (URL as unknown as { createObjectURL: (b: Blob) => string }).createObjectURL = (b: Blob) => {
      const u = `blob:null/${++n}`;
      store.set(u, b);
      return u;
    };
    (URL as unknown as { revokeObjectURL: (u: string) => void }).revokeObjectURL = (u: string) => {
      store.delete(u);
    };
    // Count the downloads that would have happened
    HTMLAnchorElement.prototype.click = function (this: HTMLAnchorElement) {
      clicks++;
      followed.push({ href: this.href, download: this.getAttribute('download') });
    };
    window.open = (...args: unknown[]) => {
      opened.push(args);
      return null;
    };
    postMessageLikeABrowser();
    await import('../tabCaptureMain');
  });

  it('captures a torrent blob download and suppresses the file download', async () => {
    const nonce = 'n1';
    const armed = waitForMessage((d) => d.__tecCapture === true && d.type === 'armed');
    window.postMessage({ __tecCaptureControl: 'arm', nonce }, '*');
    await armed;

    const captured = waitForMessage((d) => d.__tecCapture === true && d.type === 'captured');
    const before = clicks;
    // What a tracker's download button does
    const blob = new Blob([TORRENT], { type: 'application/x-bittorrent' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'black-box.torrent';
    a.click();

    const msg = await captured;
    expect(msg.nonce).toBe(nonce);
    expect(atob(msg.base64 as string)).toBe(TORRENT);
    expect(msg.name).toBe('black-box.torrent');
    expect(clicks).toBe(before); // the real download did not happen
    window.postMessage({ __tecCaptureControl: 'disarm', nonce }, '*');
    await new Promise((r) => setTimeout(r, 20));
  });

  it('lets a non-torrent blob download through, reporting notTorrent', async () => {
    const nonce = 'n2';
    const armed = waitForMessage((d) => d.__tecCapture === true && d.type === 'armed');
    window.postMessage({ __tecCaptureControl: 'arm', nonce }, '*');
    await armed;

    const report = waitForMessage((d) => d.__tecCapture === true && d.type === 'notTorrent');
    const before = clicks;
    const blob = new Blob(['<html>nope</html>'], { type: 'application/x-bittorrent' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'fake.torrent';
    a.click();
    await report;
    expect(clicks).toBe(before + 1); // original download performed
    window.postMessage({ __tecCaptureControl: 'disarm', nonce }, '*');
    await new Promise((r) => setTimeout(r, 20));
  });

  it('is inert when not armed', async () => {
    const before = clicks;
    const blob = new Blob([TORRENT], { type: 'application/x-bittorrent' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'x.torrent';
    a.click();
    await new Promise((r) => setTimeout(r, 50));
    expect(clicks).toBe(before + 1);
  });

  it('is not armed by a message from another origin', async () => {
    const before = clicks;
    sendFrom({ __tecCaptureControl: 'arm', nonce: 'n4' }, 'https://elsewhere.example');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([TORRENT], { type: 'application/x-bittorrent' }));
    a.download = 'x.torrent';
    a.click();
    expect(clicks).toBe(before + 1);
  });

  it('ignores a disarm carrying the wrong nonce', async () => {
    const nonce = 'n3';
    const armed = waitForMessage((d) => d.__tecCapture === true && d.type === 'armed');
    window.postMessage({ __tecCaptureControl: 'arm', nonce }, '*');
    await armed;
    window.postMessage({ __tecCaptureControl: 'disarm', nonce: 'other' }, '*');
    await new Promise((r) => setTimeout(r, 20));

    const captured = waitForMessage((d) => d.__tecCapture === true && d.type === 'captured');
    const blob = new Blob([TORRENT], { type: 'application/x-bittorrent' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'y.torrent';
    a.click();
    expect((await captured).nonce).toBe(nonce); // still armed
    window.postMessage({ __tecCaptureControl: 'disarm', nonce }, '*');
    await new Promise((r) => setTimeout(r, 20));
  });

  const arm = async (nonce: string) => {
    const armed = waitForMessage((d) => d.__tecCapture === true && d.type === 'armed');
    window.postMessage({ __tecCaptureControl: 'arm', nonce }, '*');
    await armed;
  };
  const disarm = async (nonce: string) => {
    window.postMessage({ __tecCaptureControl: 'disarm', nonce }, '*');
    await new Promise((r) => setTimeout(r, 20));
  };
  const settle = () => new Promise((r) => setTimeout(r, 50));

  it('saves a file that is no torrent, from a link in the page that it revoked at once', async () => {
    await arm('n5');
    followed.length = 0;
    const pdf = new Blob(['%PDF-1.7'], { type: 'application/pdf' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(pdf);
    a.download = 'invoice.pdf';
    document.body.appendChild(a);
    a.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    URL.revokeObjectURL(a.href); // what sites do right after the click
    await settle();

    // Followed once, under an address that still holds the file
    expect(followed).toHaveLength(1);
    expect(followed[0].download).toBe('invoice.pdf');
    expect(followed[0].href).not.toBe(a.href);
    expect(await blobAt.get(followed[0].href)?.text()).toBe('%PDF-1.7');
    a.remove();
    await disarm('n5');
  });

  it('opens a file that is no torrent the way the page opened it', async () => {
    await arm('n6');
    opened.length = 0;
    const url = URL.createObjectURL(new Blob(['%PDF-1.7'], { type: 'application/pdf' }));
    expect(window.open(url, '_blank')).toBeNull();
    await settle();

    expect(opened).toHaveLength(1);
    expect(opened[0][1]).toBe('_blank');
    expect(await blobAt.get(opened[0][0] as string)?.text()).toBe('%PDF-1.7');
    await disarm('n6');
  });

  it('captures a torrent written into a data: address byte by byte', async () => {
    await arm('n7');
    const bytes = [
      ...new TextEncoder().encode(TORRENT.replace('aaaa', '\u0000\u0000\u0000\u0000')),
    ];
    bytes[bytes.indexOf(0)] = 0xff; // a byte no text has, as torrent hashes do
    const encoded = bytes.map((b) => '%' + b.toString(16).padStart(2, '0')).join('');
    const captured = waitForMessage((d) => d.__tecCapture === true && d.type === 'captured');
    expect(window.open('data:application/x-bittorrent,' + encoded)).toBeNull();

    const got = Uint8Array.from(atob((await captured).base64 as string), (c) => c.charCodeAt(0));
    expect([...got]).toEqual(bytes);
    await disarm('n7');
  });
});
