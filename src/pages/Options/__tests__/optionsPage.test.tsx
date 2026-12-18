import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent, act } from '@testing-library/react';

// The page mounts itself on import; the element it renders is captured and
// driven from here, since the component is not exported.
const mounted = vi.hoisted(() => ({ element: null as React.ReactElement | null }));
vi.mock('react-dom/client', () => ({
  createRoot: () => ({
    render: (element: React.ReactElement) => {
      mounted.element = element;
    },
    unmount: () => undefined,
  }),
}));

const store = vi.hoisted(() => ({ current: {} as Record<string, unknown> }));
vi.mock('../../../stores/RootStore', () => ({ default: { create: () => store.current } }));

vi.mock('../../../tools/applyStoredTheme', () => ({
  default: () => undefined,
  applyLocaleDirection: () => undefined,
}));

// The page itself is covered on its own; under test here is when it shows
vi.mock('../SettingsPage', () => ({ default: () => <div data-testid="page" /> }));

/**
 * The options page shell: what it shows before the config has loaded.
 *
 * Both of the pre-ready states used to dead-end on a raw state string. 'idle'
 * is the first paint before init has even started, and it flashed the
 * untranslated "Loading: idle" on every open; and a failed startup showed the
 * literal 'Loading: error' with nothing to press — on the very page a user with
 * a broken setup needs most.
 */

afterEach(cleanup);

async function draw(overrides: Record<string, unknown> = {}) {
  store.current = {
    state: 'done',
    config: { theme: 'system' },
    init: vi.fn().mockResolvedValue(undefined),
    retryInit: vi.fn(),
    ...overrides,
  };
  mounted.element = null;
  document.body.innerHTML = '<div id="root"></div>';
  vi.resetModules();
  await import('../index');
  await act(async () => {
    render(mounted.element as React.ReactElement);
  });
  return store.current;
}

describe('options page — before the config is ready', () => {
  it('shows a spinner on the very first paint', async () => {
    // 'idle' is before init has even started; the raw state string flashed
    // "Loading: idle" on every open.
    await draw({ state: 'idle' });

    expect(document.querySelector('.loading')).not.toBeNull();
    expect(document.body.textContent).not.toContain('idle');
  });

  it('shows a spinner while it is loading', async () => {
    await draw({ state: 'pending' });

    expect(document.querySelector('.loading')).not.toBeNull();
  });

  it('offers a retry when the startup failed', async () => {
    // This is the page a user with a broken setup needs most, and it used to
    // dead-end on the literal 'Loading: error'.
    const root = await draw({ state: 'error' });
    fireEvent.click(screen.getByRole('button'));

    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(root.retryInit).toHaveBeenCalled();
  });

  it('says nothing raw about its own state', async () => {
    // The literal the bug produced. Asserting on the bare word would match the
    // i18n keys themselves ('OV_FL_ERROR', 'errorRetry') and prove nothing.
    await draw({ state: 'error' });

    expect(document.body.textContent).not.toContain('Loading:');
  });

  it('starts the store on mount', async () => {
    const root = await draw();

    expect(root.init).toHaveBeenCalled();
  });
});

describe('options page — once it is', () => {
  it('shows the settings', async () => {
    await draw();

    expect(screen.getByTestId('page')).toBeInTheDocument();
  });
});
