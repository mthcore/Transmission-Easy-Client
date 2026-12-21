/**
 * @vitest-environment-options { "url": "https://www.tracker.co.uk/torrent/42" }
 */
import { describe, it, expect, beforeAll } from 'vitest';
import { postMessageLikeABrowser } from '../test/browserPostMessage';

/**
 * An address the page opens is sure to be the file when it is on the page's
 * own site; another site's is likely the advert many trackers open on the
 * first click, and the relay waits a little for something better.
 */

const next = () =>
  new Promise<Record<string, unknown>>((resolve) => {
    const onMessage = (event: MessageEvent) => {
      const data = event.data as Record<string, unknown>;
      if (data?.__tecCapture && data.type === 'url') {
        window.removeEventListener('message', onMessage);
        resolve(data);
      }
    };
    window.addEventListener('message', onMessage);
  });

describe('tabCaptureMain — whose site an address is on', () => {
  beforeAll(async () => {
    window.open = () => null;
    postMessageLikeABrowser();
    await import('../tabCaptureMain');
    const armed = new Promise<void>((resolve) =>
      window.addEventListener('message', function onArmed(event) {
        if ((event.data as Record<string, unknown>)?.type !== 'armed') return;
        window.removeEventListener('message', onArmed);
        resolve();
      })
    );
    window.postMessage({ __tecCaptureControl: 'arm', nonce: 'site' }, '*');
    await armed;
  });

  it('trusts another name on the same site', async () => {
    const message = next();
    window.open('https://dl.tracker.co.uk/get/42');
    expect((await message).sure).toBe(true);
  });

  it('does not take another site under the same country domain for it', async () => {
    const message = next();
    window.open('https://ads.co.uk/click');
    expect((await message).sure).toBe(false);
  });

  it('leaves an unrelated site unsure', async () => {
    const message = next();
    window.open('https://cdn.example.com/x');
    expect((await message).sure).toBe(false);
  });
});
