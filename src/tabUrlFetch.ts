import { arrayBufferToBase64 } from './tools/binaryConversion';
import getLogger from './tools/getLogger';
import ErrorWithCode from './tools/ErrorWithCode';
import fetchWithTimeout from './tools/fetchWithTimeout';
import { toRequestInit, type PageRequest } from './tools/pageRequest';
import readBoundedBlob from './tools/readBoundedBlob';
import { serializeError } from 'serialize-error';
import { DOWNLOAD_TIMEOUT, MAX_FETCH_SIZE } from './constants';

const logger = getLogger('tabUrlFetch');

interface FetchMessage extends Partial<PageRequest> {
  action: string;
}

interface FetchResult {
  response: {
    ok: boolean;
    status: number;
    statusText: string;
    url: string;
    type: ResponseType;
    redirected: boolean;
    headers: [string, string][];
  };
  base64: string;
}

declare global {
  interface Window {
    /** Whether the copy already listening still belongs to the running extension */
    tabUrlFetch?: () => boolean;
    onbeforeunload: ((this: WindowEventHandlers, ev: BeforeUnloadEvent) => unknown) | null;
  }
}

function isListening(alive?: () => boolean): boolean {
  try {
    return Boolean(alive?.());
  } catch {
    return false;
  }
}

// Once per page, and again after an update: the browser leaves the old copy
// in the page with its extension gone, so its listener no longer answers.
// Its own runtime loses its id then, which is what it is asked here.
!isListening(window.tabUrlFetch) &&
  (() => {
    const runtime = chrome.runtime;
    window.tabUrlFetch = () => Boolean(runtime?.id);

    chrome.runtime.onMessage.addListener(
      (
        message: FetchMessage,
        _sender: chrome.runtime.MessageSender,
        response: (result: { result?: FetchResult; error?: unknown }) => void
      ) => {
        // No initialiser: the cases assign and the default returns.
        let promise: Promise<FetchResult>;

        switch (message && message.action) {
          case 'fetchUrl': {
            if (!message.url) {
              promise = Promise.reject(new Error('URL is required'));
            } else {
              promise = closeLockWrap(fetchUrl({ ...message, url: message.url }));
            }
            break;
          }
          default: {
            // Not ours: another injected script (tabCapture.js) may own this
            // action — answering here would win the response race with an
            // 'Unknown request' error and silently break that script
            return;
          }
        }

        promise
          .then(
            (result) => {
              response({ result });
            },
            (err) => {
              response({ error: serializeError(err) });
            }
          )
          .catch((err) => {
            logger.error('Send response error', err);
          });
        return true;
      }
    );

    function fetchUrl(request: PageRequest): Promise<FetchResult> {
      // Timeout spans the body read too — a stalled server must not keep the
      // closeLockWrap beforeunload handler engaged forever
      return fetchWithTimeout(request.url, toRequestInit(request), DOWNLOAD_TIMEOUT, (response) => {
        if (!response.ok) {
          throw new ErrorWithCode(
            `${response.status}: ${response.statusText}`,
            `RESPONSE_IS_NOT_OK`
          );
        }

        const contentLength = response.headers.get('Content-Length');
        if (contentLength && parseInt(contentLength, 10) > MAX_FETCH_SIZE) {
          throw new ErrorWithCode(`Size is more than 10 MB`, 'FILE_SIZE_EXCEEDED');
        }

        const safeResponse = {
          ok: response.ok,
          status: response.status,
          statusText: response.statusText,
          url: response.url,
          type: response.type,
          redirected: response.redirected,
          headers: Array.from(response.headers.entries()) as [string, string][],
        };

        // Streamed with a running total: Content-Length is absent on chunked
        // responses, and buffering first would let a hostile server spend the
        // whole timeout filling the visitor's tab before the cap applied
        return readBoundedBlob(response)
          .then((blob) => blob.arrayBuffer())
          .then((arrayBuffer) => {
            return { response: safeResponse, base64: arrayBufferToBase64(arrayBuffer) };
          });
      });
    }

    let lockCount = 0;
    function closeLockWrap<T>(promise: Promise<T>): Promise<T> {
      lockCount++;
      window.onbeforeunload = () => true;
      return promise.finally(() => {
        if (--lockCount === 0) {
          window.onbeforeunload = null;
        }
      });
    }
  })();
