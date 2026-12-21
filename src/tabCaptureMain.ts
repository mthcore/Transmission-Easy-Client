/**
 * MAIN-world hooks that catch a page's own torrent download.
 *
 * Modern trackers don't expose `<a href="….torrent">` any more: their button
 * runs `fetch('/api/torrents/<id>/download')`, wraps the bytes in a Blob, and
 * clicks a throwaway `<a download>` pointing at `URL.createObjectURL(blob)`.
 * There is no link to right-click, and the bytes never touch the network in a
 * form the extension could re-fetch. So, for the short window of one explicit
 * user action, this script wraps URL.createObjectURL and anchor clicks: when
 * the page produces a torrent blob, the bytes are handed to the extension's
 * isolated world (postMessage, nonce-tagged) and the file download is
 * suppressed. Everything is restored on disarm.
 *
 * Others do open an address, only not through a link: location, window.open, a
 * form, a hidden iframe. Those are stopped before they leave the page, and the
 * address is handed over for the extension to fetch.
 *
 * Runs in the page's JavaScript world (chrome.scripting world: 'MAIN'), so it
 * must be self-contained: no imports that webpack would turn into shared
 * chunks, and nothing the page could abuse — the hooks are only live while
 * armed by a message carrying the per-capture nonce.
 */
(() => {
  const FLAG = '__tecCaptureMainInstalled';
  const w = window as unknown as Record<string, unknown>;
  if (w[FLAG]) return;
  w[FLAG] = true;

  // Not window.origin, which a page may redefine. A sandboxed page has none to
  // name ('null'): there the nonce alone tells the messages apart.
  const pageOrigin = location.origin === 'null' ? null : location.origin;

  // Mirrors MAX_FETCH_SIZE from ../constants; the MAIN world can't import
  const MAX_BYTES = 10 * 1024 * 1024;
  let armedNonce: string | null = null;
  const blobs = new Map<string, Blob>();

  const nativeCreateObjectURL = URL.createObjectURL;
  const nativeRevokeObjectURL = URL.revokeObjectURL;
  const origCreateObjectURL = nativeCreateObjectURL.bind(URL);
  const origRevokeObjectURL = nativeRevokeObjectURL.bind(URL);
  const origAnchorClick = HTMLAnchorElement.prototype.click;

  // Behavioural twin of looksLikeTorrentBuffer in tools/isTorrentData.ts.
  // It cannot be imported (this file runs in the page's world, so webpack must
  // not hand it shared chunks), so the two have to be changed together — they
  // had already drifted apart on which bytes count as leading whitespace.
  const looksLikeTorrent = (bytes: Uint8Array): boolean => {
    let i = 0;
    while (
      i < bytes.length &&
      (bytes[i] === 0x20 || bytes[i] === 0x0a || bytes[i] === 0x0d || bytes[i] === 0x09)
    )
      i++;
    if (bytes[i] !== 0x64) return false;
    const needle = [0x34, 0x3a, 0x69, 0x6e, 0x66, 0x6f, 0x64]; // "4:infod"
    outer: for (let p = i; p <= bytes.length - needle.length; p++) {
      for (let k = 0; k < needle.length; k++) if (bytes[p + k] !== needle[k]) continue outer;
      return true;
    }
    return false;
  };

  const toBase64 = (bytes: Uint8Array): string => {
    let binary = '';
    const CHUNK = 0x8000;
    for (let i = 0; i < bytes.length; i += CHUNK) {
      binary += String.fromCharCode.apply(null, Array.from(bytes.subarray(i, i + CHUNK)));
    }
    return btoa(binary);
  };

  // Delivered by window.postMessage, so the PAGE sees it too: this script runs
  // in the page's own world, and there is no channel between the two worlds
  // the page cannot read or write. The nonce keeps unrelated messages out — it
  // is not a secret and cannot stop a hostile page forging a 'captured' reply.
  // That is tolerable because the page was already the source of the bytes,
  // and the background re-checks them with looksLikeTorrentBuffer before the
  // daemon is handed anything.
  const post = (payload: Record<string, unknown>) => {
    window.postMessage({ __tecCapture: true, nonce: armedNonce, ...payload }, pageOrigin ?? '*');
  };

  const hookedCreateObjectURL = ((obj: Blob | MediaSource) => {
    const url = origCreateObjectURL(obj);
    if (armedNonce && obj instanceof Blob && obj.size <= MAX_BYTES) {
      blobs.set(url, obj);
    }
    return url;
  }) as typeof URL.createObjectURL;

  const hookedRevokeObjectURL = ((url: string) => {
    // Keep the blob reference while armed: sites revoke right after click(),
    // before our async read finished
    if (!armedNonce) blobs.delete(url);
    return origRevokeObjectURL(url);
  }) as typeof URL.revokeObjectURL;

  const fromDataUrl = (url: string): Blob | null => {
    const match = /^data:([^,]*?)(;base64)?,(.*)$/is.exec(url);
    if (!match || match[3].length > MAX_BYTES * 1.4) return null;
    try {
      // Byte by byte: a torrent's raw bytes are not UTF-8, so %FF and the like
      // are no characters, and decodeURIComponent throws on them
      const raw = match[3].replace(/%([0-9a-f]{2})/gi, (_, hex: string) =>
        String.fromCodePoint(Number.parseInt(hex, 16))
      );
      const text = match[2] ? atob(raw) : raw;
      return new Blob([Uint8Array.from(text, (char) => char.charCodeAt(0))], { type: match[1] });
    } catch {
      return null;
    }
  };

  /** The file behind an address the page made up; its bytes say what it is */
  const fileAt = (href: string): Blob | null =>
    href.startsWith('blob:') ? (blobs.get(href) ?? null) : fromDataUrl(href);

  let capturing = false;
  const capture = async (blob: Blob, name: string, proceed: () => void) => {
    if (capturing) return;
    capturing = true;
    try {
      const bytes = new Uint8Array(await blob.arrayBuffer());
      if (!looksLikeTorrent(bytes)) {
        // Not a torrent after all: let the page's download proceed. It ends the
        // wait only if it claimed to be one; a page can save something else too
        if (name.toLowerCase().endsWith('.torrent') || blob.type.includes('bittorrent')) {
          post({ type: 'notTorrent' });
        }
        proceed();
        return;
      }
      post({
        type: 'captured',
        base64: toBase64(bytes),
        name,
        mime: blob.type || 'application/x-bittorrent',
      });
    } catch (err) {
      post({ type: 'error', message: String(err) });
    } finally {
      capturing = false;
    }
  };

  /**
   * Sends a file that is no torrent where the page meant it to go. Under a new
   * address: the page has usually revoked its own by now, and none of the hooks
   * stop one they did not see made, so it is not caught a second time.
   */
  const release = (blob: Blob, go: (url: string) => void) => {
    const url = origCreateObjectURL(blob);
    go(url);
    setTimeout(() => origRevokeObjectURL(url), 60_000);
  };

  /** A link of our own for the file: like the page's when there is one, else a download */
  const save = (url: string, from?: HTMLAnchorElement) => {
    const link = document.createElement('a');
    link.href = url;
    const name = from ? from.getAttribute('download') : '';
    if (name !== null) link.download = name;
    if (from?.target) link.target = from.target;
    origAnchorClick.call(link);
  };

  const captureAnchor = (a: HTMLAnchorElement, blob: Blob) =>
    capture(blob, a.getAttribute('download') || '', () => release(blob, (url) => save(url, a)));

  interface Announced {
    fields?: [string, string][];
    multipart?: boolean;
    sure?: boolean;
  }

  // Two labels make a site, or three under a country's own second level:
  // ads.co.uk is no part of tracker.co.uk
  const site = (host: string) => {
    const labels = host.split('.');
    const country = labels[labels.length - 1]?.length === 2;
    const shared = /^(ac|co|com|edu|go|gov|ne|net|or|org)$/.test(labels[labels.length - 2] ?? '');
    return labels.slice(labels.length > 2 && country && shared ? -3 : -2).join('.');
  };

  /**
   * Hands an address to the extension instead of letting the page open it.
   * `sure` is what tells the file from the advert many sites open on the first
   * click: the relay waits a little for something better than an unsure one.
   */
  const announce = (
    address: string | URL,
    { fields, multipart, sure: known }: Announced = {}
  ): boolean => {
    let url: URL;
    try {
      url = new URL(address, document.baseURI);
    } catch {
      return false;
    }
    if (!/^(https?|magnet):$/.test(url.protocol)) return false;
    const sure =
      known ??
      (url.protocol === 'magnet:' ||
        /\.torrent$/i.test(url.pathname) ||
        site(url.hostname) === site(location.hostname));
    post({ type: 'url', url: url.href, sure, fields, multipart });
    return true;
  };

  /**
   * True when the address was taken over, so the page must not open it. A file
   * the page made up that turns out to be no torrent is opened the way the page
   * meant to, through `open`; saving it is the fallback.
   */
  const takeOver = (
    address: string | URL,
    sure?: boolean,
    open: (url: string) => void = (url) => save(url)
  ): boolean => {
    if (!armedNonce) return false;
    const file = fileAt(String(address));
    if (!file) return announce(address, { sure });
    void capture(file, '', () => release(file, open));
    return true;
  };

  const hookedAnchorClick = function (this: HTMLAnchorElement) {
    if (armedNonce) {
      const blob = fileAt(this.href);
      if (blob) {
        void captureAnchor(this, blob);
        return;
      }
      // In the document, the click goes through the page's handlers first and
      // reaches onWindowClick; a detached link has nowhere to go but here
      if (!this.isConnected && takeOver(this.href)) return;
    }
    return origAnchorClick.call(this);
  };

  const origOpen = window.open;
  const hookedOpen = function (this: Window, ...args: Parameters<typeof window.open>) {
    const [, target, features] = args;
    if (
      args[0] &&
      takeOver(args[0], undefined, (url) => origOpen.call(window, url, target, features))
    )
      return null;
    return origOpen.apply(window, args);
  } as typeof window.open;

  const sendForm = (form: HTMLFormElement, submitter?: HTMLElement | null): boolean => {
    if (!armedNonce) return false;
    const setting = (name: string) =>
      submitter?.getAttribute('form' + name) ?? form.getAttribute(name) ?? '';
    const fields = [...new FormData(form, submitter)].filter(
      (entry): entry is [string, string] => typeof entry[1] === 'string'
    );
    const url = new URL(setting('action') || location.href, document.baseURI);
    if (/^post$/i.test(setting('method'))) {
      return announce(url, { fields, multipart: /multipart/i.test(setting('enctype')) });
    }
    url.search = new URLSearchParams(fields).toString();
    return announce(url);
  };

  const origSubmit = HTMLFormElement.prototype.submit;
  const hookedSubmit = function (this: HTMLFormElement) {
    if (!sendForm(this)) origSubmit.call(this);
  };

  const frameSrc = Object.getOwnPropertyDescriptor(HTMLIFrameElement.prototype, 'src');
  const hookedFrameSrc: PropertyDescriptor | undefined = frameSrc && {
    ...frameSrc,
    set(this: HTMLIFrameElement, value: string) {
      // Only this site's: pages load their adverts in frames as well
      let own = false;
      try {
        own = new URL(value, document.baseURI).host === location.host;
      } catch {
        // Not an address: the browser decides
      }
      const load = (url: string) => frameSrc.set?.call(this, url);
      if (!(own && takeOver(value, undefined, load))) load(value);
    },
  };

  // Last in line, so a page that handles the event itself is left to do it
  const onWindowSubmit = (event: SubmitEvent) => {
    if (event.defaultPrevented || !(event.target instanceof HTMLFormElement)) return;
    if (sendForm(event.target, event.submitter)) event.preventDefault();
  };
  const samePage = (a: HTMLAnchorElement) => a.href.split('#')[0] === location.href.split('#')[0];
  const linkOf = (event: Event): HTMLAnchorElement | undefined =>
    event
      .composedPath()
      .find((node): node is HTMLAnchorElement => node instanceof HTMLAnchorElement);

  /** The link the user chose, when it is one: wherever it leads, it is no advert */
  let chosen: HTMLAnchorElement | null | undefined;
  /** The link around a button that was chosen: following it is not the point */
  let around: HTMLAnchorElement | null = null;
  const onFirstClick = (event: MouseEvent) => {
    if (chosen !== undefined) return;
    const link = linkOf(event) ?? null;
    const path = event.composedPath();
    const inButton = path
      .slice(0, link ? path.indexOf(link) : 0)
      .some((node) => node instanceof Element && node.matches('button,input,[role="button"]'));
    chosen = inButton ? null : link;
    around = inButton ? link : null;
    if (!link || samePage(link)) return;
    // A page that keeps the click to itself would let the browser follow the
    // link before onWindowClick is told about it
    const { stopPropagation, stopImmediatePropagation, preventDefault } = event;
    let handled = inButton;
    event.preventDefault = () => {
      handled = true;
      preventDefault.call(event);
    };
    const keepHere = (stop: () => void) => () => {
      stop.call(event);
      if (event.defaultPrevented) return;
      preventDefault.call(event);
      // Once the page is done: it may still say it handles the click itself
      setTimeout(() => handled || takeOver(link.href, false));
    };
    event.stopPropagation = keepHere(stopPropagation);
    event.stopImmediatePropagation = keepHere(stopImmediatePropagation);
  };
  const onWindowClick = (event: MouseEvent) => {
    if (event.defaultPrevented) return;
    const a = linkOf(event);
    if (!a || samePage(a)) return;
    if (a === around || takeOver(a.href, a === chosen || undefined)) event.preventDefault();
  };

  const onClickRequest = (event: Event) => {
    const [target] = event.composedPath();
    if ((event as CustomEvent).detail === armedNonce && target instanceof HTMLElement) {
      target.click();
    }
  };

  // location.href = …: the one way out that has no function to wrap
  interface NavigateEvent extends Event {
    hashChange: boolean;
    navigationType: string;
    destination: { url: string; sameDocument: boolean };
  }
  const navigation = (window as unknown as { navigation?: EventTarget }).navigation;
  const onNavigate = (event: Event) => {
    const { hashChange, navigationType, destination } = event as NavigateEvent;
    if (hashChange || destination.sameDocument || /traverse|reload/.test(navigationType)) return;
    if (event.cancelable && takeOver(destination.url, undefined, (url) => location.assign(url))) {
      event.preventDefault();
    }
  };

  const installHooks = () => {
    URL.createObjectURL = hookedCreateObjectURL;
    URL.revokeObjectURL = hookedRevokeObjectURL;
    HTMLAnchorElement.prototype.click = hookedAnchorClick;
    document.addEventListener('click', onDocumentClick, true);
    window.open = hookedOpen;
    HTMLFormElement.prototype.submit = hookedSubmit;
    if (hookedFrameSrc) Object.defineProperty(HTMLIFrameElement.prototype, 'src', hookedFrameSrc);
    window.addEventListener('submit', onWindowSubmit);
    window.addEventListener('click', onFirstClick, true);
    window.addEventListener('click', onWindowClick);
    window.addEventListener('__tecClick', onClickRequest);
    navigation?.addEventListener('navigate', onNavigate);
  };

  const restoreHooks = () => {
    // Take back only what is still ours: if the page replaced one of these
    // while we were armed, overwriting it would break the page
    if (URL.createObjectURL === hookedCreateObjectURL) {
      URL.createObjectURL = nativeCreateObjectURL;
    }
    if (URL.revokeObjectURL === hookedRevokeObjectURL) {
      URL.revokeObjectURL = nativeRevokeObjectURL;
    }
    if (HTMLAnchorElement.prototype.click === hookedAnchorClick) {
      HTMLAnchorElement.prototype.click = origAnchorClick;
    }
    document.removeEventListener('click', onDocumentClick, true);
    if (window.open === hookedOpen) window.open = origOpen;
    if (HTMLFormElement.prototype.submit === hookedSubmit) {
      HTMLFormElement.prototype.submit = origSubmit;
    }
    const src = Object.getOwnPropertyDescriptor(HTMLIFrameElement.prototype, 'src');
    if (frameSrc && src?.set === hookedFrameSrc?.set) {
      Object.defineProperty(HTMLIFrameElement.prototype, 'src', frameSrc);
    }
    window.removeEventListener('submit', onWindowSubmit);
    window.removeEventListener('click', onFirstClick, true);
    window.removeEventListener('click', onWindowClick);
    window.removeEventListener('__tecClick', onClickRequest);
    navigation?.removeEventListener('navigate', onNavigate);
  };

  // Anchors attached to the DOM and clicked via dispatchEvent / user gesture
  const onDocumentClick = (event: MouseEvent) => {
    if (!armedNonce) return;
    const target = event.target as Element | null;
    const a = target?.closest?.('a[href]') as HTMLAnchorElement | null;
    if (!a) return;
    const blob = fileAt(a.href);
    if (!blob) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    void captureAnchor(a, blob);
  };

  window.addEventListener('message', (event: MessageEvent) => {
    // Same-window messages only (jsdom reports source as null; the nonce is
    // the actual guard against unrelated messages)
    if (event.source !== window && event.source !== null) return;
    if (pageOrigin !== null && event.origin !== pageOrigin) return;
    const data = event.data as { __tecCaptureControl?: string; nonce?: string } | null;
    if (!data || !data.__tecCaptureControl) return;
    if (data.__tecCaptureControl === 'arm' && typeof data.nonce === 'string') {
      armedNonce = data.nonce;
      blobs.clear();
      chosen = undefined;
      around = null;
      installHooks();
      post({ type: 'armed' });
    } else if (data.__tecCaptureControl === 'disarm' && data.nonce === armedNonce) {
      armedNonce = null;
      blobs.clear();
      restoreHooks();
    }
  });
})();

export {};
