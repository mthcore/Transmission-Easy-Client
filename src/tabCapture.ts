import { serializeError } from 'serialize-error';
import ErrorWithCode from './tools/ErrorWithCode';
import findDownloadControl from './tools/findDownloadControl';
import { findMagnets } from './tools/magnet';
import type { PageRequest } from './tools/pageRequest';

/**
 * Isolated-world relay for "Add to Transmission" on a NON-link element.
 *
 * Resolves what the user right-clicked (recorded by ctxTarget.ts) into either
 * a plain URL (an ancestor link — the background then uses the normal fetch
 * path) or the bytes of the torrent the page itself produces when that
 * element is clicked (hooks in tabCaptureMain.ts, armed here with a nonce, then
 * the element is re-clicked and the captured blob is relayed back).
 */

declare global {
  interface Window {
    __tecContextTarget?: Element | null;
    tabCapture?: boolean;
  }
}

interface CaptureMessage {
  action: string;
  /** The link itself led nowhere: see what its click does */
  linkFailed?: boolean;
}

type CaptureResult = PageRequest | { base64: string; name: string; mime: string };

const CAPTURE_TIMEOUT = 8000;
/** A question the page asks first is answered by a person, not by a script */
const DIALOG_TIMEOUT = 120000;
const WATCH_INTERVAL = 500;
/** How long an address that may be an advert waits for a better one */
const UNSURE_DELAY = 1500;

// What the user right-clicked is almost never the control itself: it is the
// icon or the label inside it. An <svg>/<path> has no click() at all (that
// method lives on HTMLElement, not SVGElement), so calling it straight threw
// a TypeError and the capture just ran out its timeout. Walking up to the
// nearest real control also stops us re-firing an arbitrary element.
const CLICKABLE_SELECTOR =
  'a[href],button,[role="button"],input[type="button"],input[type="submit"],[onclick]';

/** closest(), out of the web components the element is in as well */
function closestAcross(element: Element, selector: string): Element | null {
  let current: Element | null = element;
  while (current) {
    const found = current.closest(selector);
    if (found) return found;
    const root = current.getRootNode();
    current = root instanceof ShadowRoot ? root.host : null;
  }
  return null;
}

function resolveClickTarget(element: Element): HTMLElement | null {
  let control: Element | null = closestAcross(element, CLICKABLE_SELECTOR) ?? element;
  // A drawing inside a <div> the page listens on: the click has to start from
  // something that can be clicked
  while (control && typeof (control as HTMLElement).click !== 'function') {
    control = control.parentElement;
  }
  return control as HTMLElement | null;
}

/** A 'copy the magnet' button, or a field showing one, holds it in plain sight */
function magnetOn(element: Element): string | undefined {
  const control = closestAcross(element, CLICKABLE_SELECTOR) ?? element;
  const texts = [element, control].flatMap((node) => [
    ...Array.from(node.attributes, ({ value }) => value),
    (node as HTMLInputElement).value,
  ]);
  return findMagnets(texts.filter((text) => typeof text === 'string').join('\n'))[0];
}

const DIALOG_SELECTOR = 'dialog[open],[role="dialog"],[role="alertdialog"],[aria-modal="true"]';

const openDialogs = (): Element[] =>
  [...document.querySelectorAll(DIALOG_SELECTOR)].filter(
    (dialog) => dialog.checkVisibility?.({ visibilityProperty: true }) ?? true
  );

/** The page shows a hand over it: it listens for clicks there, button or not */
const looksClickable = (element: Element): boolean =>
  getComputedStyle(element).cursor === 'pointer';

/**
 * What to click for the torrent: the control the user chose or, when they chose
 * a title or a blank part of its row, the download button that goes with it.
 */
function findControl(target: Element, failedLink: HTMLAnchorElement | null): HTMLElement | null {
  const control = closestAcross(target, CLICKABLE_SELECTOR);
  if (failedLink) {
    // A button put inside the link: the address is that of the link around it
    if (control && control !== failedLink) return resolveClickTarget(target);
    if (failedLink.matches('[onclick],[download],[role="button"]')) return failedLink;
    // Clicking a plain link would only open the page that was just read
    return findDownloadControl(failedLink);
  }
  if (control || looksClickable(target)) return resolveClickTarget(target);
  return findDownloadControl(target) ?? resolveClickTarget(target);
}

/** '#', 'javascript:' and the like: the address of the link is not the point */
const leadsNowhere = (href: string): boolean =>
  !/^(https?|magnet):/i.test(href) || href.split('#')[0] === location.href.split('#')[0];

// Not window.origin, which a page may redefine. A sandboxed page has none to
// name ('null'): there the nonce alone tells the messages apart.
const pageOrigin = location.origin === 'null' ? null : location.origin;

!window.tabCapture &&
  (() => {
    window.tabCapture = true;

    chrome.runtime.onMessage.addListener(
      (
        message: CaptureMessage,
        _sender: chrome.runtime.MessageSender,
        respond: (result: { result?: CaptureResult; error?: unknown }) => void
      ) => {
        if (!message || message.action !== 'captureTorrent') return;
        captureTorrent(Boolean(message.linkFailed)).then(
          (result) => respond({ result }),
          (err) => respond({ error: serializeError(err) })
        );
        return true;
      }
    );

    function captureTorrent(linkFailed: boolean): Promise<CaptureResult> {
      const target = window.__tecContextTarget;
      if (!target || !target.isConnected) {
        return Promise.reject(new ErrorWithCode('No right-clicked element', 'NO_TARGET'));
      }

      // An ancestor link: hand the URL back, the normal download path owns it
      const anchor = closestAcross(target, 'a[href]') as HTMLAnchorElement | null;
      const href = anchor?.href || '';
      if (!linkFailed && href && !leadsNowhere(href)) return Promise.resolve({ url: href });

      const magnet = magnetOn(target);
      if (magnet) return Promise.resolve({ url: magnet });

      // Activating the page's own handler is the whole mechanism, so resolve
      // the control up front: failing here is a clean error instead of an
      // 8-second wait for a click that never happened.
      const clickTarget = findControl(target, linkFailed ? anchor : null);
      if (!clickTarget) {
        return Promise.reject(
          linkFailed
            ? new ErrorWithCode('Plain link', 'NO_TORRENT_CAPTURED')
            : new ErrorWithCode('Right-clicked element cannot be activated', 'NO_TARGET')
        );
      }
      const clickHref = (clickTarget.closest('a[href]') as HTMLAnchorElement | null)?.href || '';
      // The download button found next to it may be a link like any other
      if (clickHref !== href && clickTarget.matches('a[href]') && !leadsNowhere(clickHref)) {
        return Promise.resolve({ url: clickHref });
      }

      // Not randomUUID, which plain http pages do not have
      const nonce = crypto.getRandomValues(new Uint32Array(4)).join('-');

      return new Promise<CaptureResult>((resolve, reject) => {
        let settled = false;
        let unsure = false;
        let unsureTimer: ReturnType<typeof setTimeout> | undefined;
        const finish = (fn: () => void) => {
          if (settled) return;
          settled = true;
          clearInterval(watch);
          clearTimeout(unsureTimer);
          window.removeEventListener('message', onMessage);
          window.postMessage({ __tecCaptureControl: 'disarm', nonce }, pageOrigin ?? '*');
          fn();
        };

        const onMessage = (event: MessageEvent) => {
          // Same-window messages only (jsdom reports source as null; the nonce
          // is what actually keeps unrelated messages out). Neither check makes
          // this payload trustworthy — it crosses the page's own world, so the
          // page can forge it. ContextMenu.addData re-validates the bytes.
          if (event.source !== window && event.source !== null) return;
          if (pageOrigin !== null && event.origin !== pageOrigin) return;
          const data = event.data as {
            __tecCapture?: boolean;
            nonce?: string;
            type?: string;
            base64?: string;
            name?: string;
            mime?: string;
            message?: string;
            url?: string;
            sure?: boolean;
            fields?: [string, string][];
            multipart?: boolean;
          } | null;
          if (!data || !data.__tecCapture || data.nonce !== nonce) return;
          switch (data.type) {
            case 'armed':
              // Re-trigger the page's own handler on the control the user chose
              if (/^javascript:/i.test(clickHref)) {
                // Run from here, it would be an inline script of the
                // extension, which browsers refuse: the page has to click
                clickTarget.dispatchEvent(
                  new CustomEvent('__tecClick', { bubbles: true, composed: true, detail: nonce })
                );
              } else {
                clickTarget.click();
              }
              break;
            case 'captured':
              finish(() =>
                resolve({ base64: data.base64 || '', name: data.name || '', mime: data.mime || '' })
              );
              break;
            case 'url': {
              const { url = '', fields, multipart, sure } = data;
              // Known already, and known not to be one
              if (linkFailed && !fields && url === href) break;
              const request = { url, fields, multipart };
              if (sure) {
                finish(() => resolve(request));
              } else if (!unsure) {
                unsure = true;
                unsureTimer = setTimeout(() => finish(() => resolve(request)), UNSURE_DELAY);
              }
              break;
            }
            case 'notTorrent':
              finish(() =>
                reject(new ErrorWithCode('The download was not a torrent file', 'NOT_A_TORRENT'))
              );
              break;
            case 'error':
              finish(() => reject(new Error(data.message || 'Capture failed')));
              break;
          }
        };

        // Some pages ask something before they download. Giving up meanwhile
        // would let the file go to the disk once the answer is given.
        const alreadyOpen = new Set(openDialogs());
        const start = Date.now();
        let deadline = start + CAPTURE_TIMEOUT;
        const watch = setInterval(() => {
          const now = Date.now();
          if (now - start < DIALOG_TIMEOUT && openDialogs().some((el) => !alreadyOpen.has(el))) {
            deadline = now + CAPTURE_TIMEOUT;
          }
          if (now < deadline) return;
          finish(() =>
            reject(
              new ErrorWithCode(
                'No torrent file was produced by this element',
                'NO_TORRENT_CAPTURED'
              )
            )
          );
        }, WATCH_INTERVAL);

        window.addEventListener('message', onMessage);
        window.postMessage({ __tecCaptureControl: 'arm', nonce }, pageOrigin ?? '*');
      });
    }
  })();
