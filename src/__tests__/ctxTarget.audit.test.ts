import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

/**
 * ctxTarget is a side-effect module: importing it registers one capture-phase
 * contextmenu listener on the document. Each test imports a fresh copy and
 * removes every listener it added, so no test sees another's.
 */

type Listener = Parameters<typeof document.addEventListener>[1];
const added: { type: string; listener: Listener; options: unknown }[] = [];
let realAdd: typeof document.addEventListener;

async function inject() {
  vi.resetModules();
  await import('../ctxTarget');
}

function rightClick(target: EventTarget) {
  target.dispatchEvent(
    new MouseEvent('contextmenu', { bubbles: true, cancelable: true, composed: true })
  );
}

beforeEach(() => {
  realAdd = document.addEventListener.bind(document);
  vi.spyOn(document, 'addEventListener').mockImplementation(((
    type: string,
    listener: Listener,
    options?: unknown
  ) => {
    added.push({ type, listener, options });
    realAdd(type, listener, options as AddEventListenerOptions);
  }) as typeof document.addEventListener);
  delete window.__tecContextTarget;
});

afterEach(() => {
  for (const { type, listener, options } of added.splice(0)) {
    document.removeEventListener(type, listener, options as EventListenerOptions);
  }
  vi.restoreAllMocks();
  document.body.innerHTML = '';
  delete window.__tecContextTarget;
});

describe('ctxTarget — remembering what was right-clicked', () => {
  it('listens in the capture phase, so a page stopping propagation cannot hide the click', async () => {
    await inject();
    const button = document.createElement('button');
    button.addEventListener('contextmenu', (event) => event.stopPropagation());
    document.body.appendChild(button);

    rightClick(button);

    expect(added).toHaveLength(1);
    expect(added[0].type).toBe('contextmenu');
    expect(added[0].options).toBe(true);
    expect(window.__tecContextTarget).toBe(button);
  });

  it('stays out of the way: it neither cancels the page menu nor stops the event', async () => {
    await inject();
    const link = document.createElement('a');
    document.body.appendChild(link);
    const pageSaw = vi.fn();
    link.addEventListener('contextmenu', pageSaw);
    const event = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });

    link.dispatchEvent(event);

    expect(pageSaw).toHaveBeenCalledTimes(1);
    expect(event.defaultPrevented).toBe(false);
  });

  it('keeps only the latest right-click', async () => {
    await inject();
    const first = document.createElement('span');
    const second = document.createElement('span');
    document.body.append(first, second);

    rightClick(first);
    rightClick(second);

    expect(window.__tecContextTarget).toBe(second);
  });

  it('finds the button inside an open web component, not the component', async () => {
    await inject();
    const host = document.createElement('x-download');
    const shadow = host.attachShadow({ mode: 'open' });
    const inner = document.createElement('button');
    shadow.appendChild(inner);
    document.body.appendChild(host);

    rightClick(inner);

    expect(window.__tecContextTarget).toBe(inner);
  });

  it('falls back to the host for a closed web component, which is all a page can see', async () => {
    await inject();
    const host = document.createElement('x-closed');
    const shadow = host.attachShadow({ mode: 'closed' });
    const inner = document.createElement('button');
    shadow.appendChild(inner);
    document.body.appendChild(host);

    rightClick(inner);

    expect(window.__tecContextTarget).toBe(host);
  });

  it('forgets the previous element when the click lands on something that is not one', async () => {
    await inject();
    const button = document.createElement('button');
    document.body.appendChild(button);
    rightClick(button);

    rightClick(document);

    expect(window.__tecContextTarget).toBeNull();
  });

  it('touches no extension API, so a context invalidated by an update cannot make it throw', async () => {
    await inject();
    const saved = globalThis.chrome;
    // What an orphaned content script sees after the extension reloads
    vi.stubGlobal('chrome', {
      get runtime(): never {
        throw new Error('Extension context invalidated.');
      },
    });
    const button = document.createElement('button');
    document.body.appendChild(button);

    try {
      expect(() => rightClick(button)).not.toThrow();
      expect(window.__tecContextTarget).toBe(button);
    } finally {
      vi.unstubAllGlobals();
      globalThis.chrome = saved;
    }
  });

  it('injected twice (manifest plus watchOpenTabs) still records the same single element', async () => {
    // There is no guard against a second injection: each one adds a listener.
    // Both write the same value, so the outcome is unchanged, which is what
    // this pins down.
    await inject();
    await inject();
    const button = document.createElement('button');
    document.body.appendChild(button);

    rightClick(button);

    expect(added.filter((entry) => entry.type === 'contextmenu')).toHaveLength(2);
    expect(window.__tecContextTarget).toBe(button);
  });
});
