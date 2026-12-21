import getLogger from './getLogger';

const logger = getLogger('browserRequest');

// Away from the ids webUiAuthRule.ts keeps in the dynamic set
let nextRuleId = 1000;

const updateSessionRules = (options: chrome.declarativeNetRequest.UpdateRuleOptions) =>
  new Promise<void>((resolve, reject) => {
    chrome.declarativeNetRequest.updateSessionRules(options, () => {
      const err = chrome.runtime.lastError;
      err ? reject(new Error(err.message)) : resolve();
    });
  });

/** What a browser sends by default: the whole address on one site, else its origin */
export function refererFor(url: string, pageUrl: string): string | undefined {
  try {
    const target = new URL(url);
    const page = new URL(pageUrl);
    if (!/^https?:$/.test(page.protocol)) return undefined;
    if (page.protocol === 'https:' && target.protocol === 'http:') return undefined;
    return target.origin === page.origin
      ? page.origin + page.pathname + page.search
      : `${page.origin}/`;
  } catch {
    return undefined;
  }
}

/**
 * Runs a background request as if the link had been followed from its page.
 * Download servers check the Referer, and fetch() does not let an extension
 * set it.
 */
export async function withReferer<T>(
  url: string,
  pageUrl: string | undefined,
  run: () => Promise<T>
): Promise<T> {
  const referer = pageUrl && refererFor(url, pageUrl);
  if (!referer || !chrome.declarativeNetRequest?.updateSessionRules) return run();
  const id = nextRuleId++;
  try {
    await updateSessionRules({
      // Session rules outlive a worker stopped mid-request, and its counter
      // starts again: a rule left under this id would refuse the new one
      removeRuleIds: [id],
      addRules: [
        {
          id,
          action: {
            type: 'modifyHeaders' as chrome.declarativeNetRequest.RuleActionType,
            requestHeaders: [
              {
                header: 'Referer',
                operation: 'set' as chrome.declarativeNetRequest.HeaderOperation,
                value: referer,
              },
            ],
          },
          condition: {
            urlFilter: `|${new URL(url).origin}/`,
            resourceTypes: ['xmlhttprequest'] as chrome.declarativeNetRequest.ResourceType[],
            // Requests made by no tab: the pages being visited are left alone
            tabIds: [-1],
          },
        },
      ],
    });
  } catch (err) {
    // Only some servers look at it: worth trying without
    logger.error('Referer rule refused', err);
  }
  try {
    return await run();
  } finally {
    updateSessionRules({ removeRuleIds: [id] }).catch(() => {});
  }
}

interface MagnetWatch {
  /** To be asked once the request has failed */
  found: () => Promise<string | undefined>;
  stop: () => void;
}

/** Firefox tells the failure before the redirect that caused it */
const LATE_EVENT_DELAY = 300;

/**
 * Watches for a redirect to a magnet, which fetch() reports as a plain network
 * failure: 'magnet:' is not something it can load.
 */
export function watchMagnetRedirect(url: string): MagnetWatch {
  const event = chrome.webRequest?.onHeadersReceived;
  if (!event) return { found: () => Promise.resolve(undefined), stop: () => {} };
  const start = new URL(url);
  start.hash = '';
  const requests = new Set<string>();
  let magnet: string | undefined;
  let onMagnet: ((magnet: string) => void) | undefined;
  const listener = (
    details: chrome.webRequest.OnHeadersReceivedDetails
  ): chrome.webRequest.BlockingResponse | undefined => {
    if (details.url === start.href) requests.add(details.requestId);
    if (!requests.has(details.requestId)) return undefined;
    const location = details.responseHeaders?.find(({ name }) => /^location$/i.test(name))?.value;
    if (location && /^magnet:/i.test(location)) {
      magnet = location;
      onMagnet?.(location);
    }
    return undefined;
  };
  event.addListener(listener, { urls: ['*://*/*'], tabId: -1 }, ['responseHeaders']);
  return {
    found: () =>
      new Promise((resolve) => {
        if (magnet) return resolve(magnet);
        onMagnet = resolve;
        setTimeout(resolve, LATE_EVENT_DELAY, undefined);
      }),
    stop: () => event.removeListener(listener),
  };
}
