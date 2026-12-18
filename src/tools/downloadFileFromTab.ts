import ErrorWithCode from './ErrorWithCode';
import { base64ToArrayBuffer } from './binaryConversion';
import type { PageRequest } from './pageRequest';
import type { Download } from './resolveTorrent';

interface FetchResponse {
  result?: {
    response: {
      url?: string;
      headers: [string, string][];
    };
    base64: string;
  };
  error?: {
    message: string;
    code?: string;
    name?: string;
  };
}

interface ExtendedError extends Error {
  code?: string;
}

async function downloadFileFromTab(
  request: string | PageRequest,
  tabId: number,
  frameId?: number
): Promise<Download> {
  const target: PageRequest = typeof request === 'string' ? { url: request } : request;
  const { url } = target;
  if (!/^https?:/i.test(url)) {
    throw new ErrorWithCode('Link is not supported', 'LINK_IS_NOT_SUPPORTED');
  }

  await executeScriptPromise(tabId, {
    file: 'tabUrlFetch.js',
    frameId: frameId,
  });

  return tabsSendMessage<FetchResponse | undefined>(
    tabId,
    {
      action: 'fetchUrl',
      ...target,
    },
    {
      frameId: frameId,
    }
  )
    .then((response) => {
      if (!response) {
        throw new Error('Response is empty');
      }
      if (response.error) {
        const err: ExtendedError = new Error(response.error.message || 'Unknown error');
        if (response.error.code) err.code = response.error.code;
        if (response.error.name) err.name = response.error.name;
        throw err;
      }
      if (!response.result) {
        throw new Error('Response result is empty');
      }
      return response.result;
    })
    .then(({ response, base64 }) => {
      const arrayBuffer = base64ToArrayBuffer(base64);
      const headers = new Headers(response.headers);

      const blob = new Blob([arrayBuffer], {
        type: headers.get('Content-type') || undefined,
      });
      return { blob, finalUrl: response.url || url };
    });
}

interface ScriptOptions {
  file: string;
  frameId?: number;
}

const executeScriptPromise = (tabId: number, options: ScriptOptions): Promise<unknown[]> => {
  const target: chrome.scripting.InjectionTarget = { tabId: tabId };
  if (options.frameId !== undefined) {
    (target as { frameIds?: number[] }).frameIds = [options.frameId];
  }
  // Callback form: chrome.* has no promise support on Firefox, where
  // `.executeScript(...).then(...)` throws on undefined and silently pushes
  // every context-menu add onto the cookie-less background fallback
  return new Promise((resolve, reject) => {
    chrome.scripting.executeScript(
      {
        target: target,
        files: [options.file],
      },
      (results) => {
        const err = chrome.runtime.lastError;
        if (err) {
          reject(err);
          return;
        }
        resolve((results ?? []).map((r) => r.result as unknown));
      }
    );
  });
};

const tabsSendMessage = <T>(
  tabId: number,
  message: unknown,
  options?: { frameId?: number }
): Promise<T> => {
  return new Promise((resolve, reject) => {
    chrome.tabs.sendMessage(tabId, message, options || {}, (response: T) => {
      const err = chrome.runtime.lastError;
      err ? reject(err) : resolve(response);
    });
  });
};

export default downloadFileFromTab;
