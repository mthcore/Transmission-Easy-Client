import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { refererFor, watchMagnetRedirect, withReferer } from '../browserRequest';
import { toRequestInit } from '../pageRequest';

const MAGNET = `magnet:?xt=urn:btih:${'a'.repeat(40)}`;

describe('refererFor', () => {
  it('says what a browser would', () => {
    expect(refererFor('https://a.example/dl', 'https://a.example/t?id=1#x')).toBe(
      'https://a.example/t?id=1'
    );
    expect(refererFor('https://cdn.example/dl', 'https://a.example/t?id=1')).toBe(
      'https://a.example/'
    );
    expect(refererFor('http://a.example/dl', 'https://a.example/t')).toBeUndefined();
    expect(refererFor('https://a.example/dl', 'about:blank')).toBeUndefined();
  });
});

describe('withReferer', () => {
  type Options = chrome.declarativeNetRequest.UpdateRuleOptions;
  let updates: Options[];

  beforeEach(() => {
    updates = [];
    Object.assign(chrome.declarativeNetRequest, {
      updateSessionRules: vi.fn((options: Options, done: () => void) => {
        updates.push(options);
        done();
      }),
    });
  });
  afterEach(() => {
    Reflect.deleteProperty(chrome.declarativeNetRequest, 'updateSessionRules');
  });

  it('sets the rule for the request alone, then removes it', async () => {
    const run = vi.fn().mockRejectedValue(new Error('down'));
    await expect(
      withReferer('https://cdn.example/dl?x=1', 'https://a.example/t', run)
    ).rejects.toThrow('down');

    const rule = updates[0].addRules?.[0];
    expect(rule?.condition).toMatchObject({ urlFilter: '|https://cdn.example/', tabIds: [-1] });
    expect(rule?.action.requestHeaders?.[0].value).toBe('https://a.example/');
    expect(updates[1]).toEqual({ removeRuleIds: [rule?.id] });
  });

  it('needs no rule without a page', async () => {
    await withReferer('https://cdn.example/dl', undefined, async () => 1);
    expect(updates).toEqual([]);
  });

  it('takes back an id a worker stopped mid-request left behind', async () => {
    // Session rules outlive the worker, its counter does not
    const live = new Map<number, string | undefined>();
    Object.assign(chrome.declarativeNetRequest, {
      updateSessionRules: vi.fn((options: Options, done: () => void) => {
        options.removeRuleIds?.forEach((id) => live.delete(id));
        if (options.addRules?.some(({ id }) => live.has(id))) {
          Object.assign(chrome.runtime, {
            lastError: { message: 'Rule does not have a unique ID' },
          });
        } else {
          options.addRules?.forEach(({ id, action }) =>
            live.set(id, action.requestHeaders?.[0].value)
          );
        }
        done();
        Reflect.deleteProperty(chrome.runtime, 'lastError');
      }),
    });
    let next = 0;
    await withReferer('https://cdn.example/dl', 'https://a.example/t', async () => {
      next = [...live.keys()][0] + 1;
    });
    live.set(next, 'https://old.example/');

    let sent: (string | undefined)[] = [];
    await withReferer('https://cdn.example/dl', 'https://a.example/t', async () => {
      sent = [...live.values()];
    });
    expect(sent).toEqual(['https://a.example/']);
  });
});

describe('watchMagnetRedirect', () => {
  type Listener = (details: unknown) => void;
  let listener: Listener | undefined;

  beforeEach(() => {
    Object.assign(chrome, {
      webRequest: {
        onHeadersReceived: {
          addListener: (added: Listener) => (listener = added),
          removeListener: () => (listener = undefined),
        },
      },
    });
  });
  afterEach(() => {
    Reflect.deleteProperty(chrome, 'webRequest');
  });

  const answer = (requestId: string, url: string, location: string) =>
    listener?.({ requestId, url, responseHeaders: [{ name: 'Location', value: location }] });

  it('finds the magnet at the end of the redirects', async () => {
    const watch = watchMagnetRedirect('https://a.example/go#top');
    answer('1', 'https://a.example/go', 'https://a.example/next');
    answer('1', 'https://a.example/next', MAGNET);
    expect(await watch.found()).toBe(MAGNET);
    watch.stop();
    expect(listener).toBeUndefined();
  });

  it('waits for an event that comes after the failure, as on Firefox', async () => {
    const watch = watchMagnetRedirect('https://a.example/go');
    const found = watch.found();
    answer('1', 'https://a.example/go', MAGNET);
    expect(await found).toBe(MAGNET);
  });

  it('ignores the requests of others', async () => {
    const watch = watchMagnetRedirect('https://a.example/go');
    answer('2', 'https://b.example/', MAGNET);
    expect(await watch.found()).toBeUndefined();
  });

  it('does without the API', async () => {
    Reflect.deleteProperty(chrome, 'webRequest');
    expect(await watchMagnetRedirect('https://a.example/go').found()).toBeUndefined();
  });
});

describe('toRequestInit', () => {
  it('sends a form the way the page would', () => {
    expect(toRequestInit({ url: 'x' })).toBeUndefined();
    expect(String(toRequestInit({ url: 'x', fields: [['id', '1']] })?.body)).toBe('id=1');
    const body = toRequestInit({ url: 'x', fields: [['id', '1']], multipart: true })?.body;
    expect((body as FormData).get('id')).toBe('1');
  });
});
