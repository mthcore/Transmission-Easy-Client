/**
 * jsdom delivers window.postMessage without saying where a message comes from.
 * A browser always does, and the capture scripts check it.
 */
export function sendFrom(data: unknown, origin: string): void {
  window.dispatchEvent(new MessageEvent('message', { data, origin }));
}

export function postMessageLikeABrowser(): void {
  window.postMessage = ((data: unknown, target: string) => {
    if (target !== '*' && target !== location.origin) return;
    setTimeout(() => sendFrom(data, location.origin), 0);
  }) as typeof window.postMessage;
}
