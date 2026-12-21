import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup, act } from '@testing-library/react';

/**
 * The letter shortcuts compare e.key with a lowercase letter. With Caps Lock
 * on, the browser reports the capital ('A' for Ctrl+A, 'R' for R) although
 * Shift is not held, so every letter shortcut goes dead: Ctrl+A falls through
 * to the browser and selects the text of the page instead of the torrents.
 * Comparing e.key.toLowerCase(), or e.code ('KeyA'), keeps them working.
 */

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
vi.mock('../../stores/RootStore', () => ({
  default: { create: () => store.current },
}));

vi.mock('../../components/menu/Menu', () => ({ default: () => <div /> }));
vi.mock('../../components/table/TorrentListTable', () => ({ default: () => <div /> }));
vi.mock('../../components/table/FileListTable', () => ({ default: () => <div /> }));
vi.mock('../FirstRun/FirstRun', () => ({ default: () => <div /> }));
vi.mock('../../components/Footer', () => ({ default: () => <div /> }));
vi.mock('../../components/Interval', () => ({ default: () => <div /> }));
vi.mock('../../components/VisiblePage', () => ({ default: () => <div /> }));
vi.mock('../../components/dialogs/DialogLoader', () => ({ default: () => <div /> }));
vi.mock('../../tools/applyStoredTheme', () => ({
  default: () => undefined,
  applyLocaleDirection: () => undefined,
}));

afterEach(cleanup);

async function draw() {
  const root = {
    state: 'done',
    isPopup: false,
    isRefreshing: false,
    dialogs: new Map(),
    fileList: null,
    config: { setPopupMode: vi.fn(), theme: 'system' },
    client: {
      torrents: new Map(),
      torrentIds: [],
      updateTorrentList: vi.fn().mockResolvedValue(undefined),
      updateSettings: vi.fn().mockResolvedValue(undefined),
    },
    torrentList: { selectedIds: [] as number[], toggleSelectAll: vi.fn() },
    init: vi.fn().mockResolvedValue(undefined),
    retryInit: vi.fn(),
    setRefreshing: vi.fn(),
    createDialog: vi.fn(),
    destroyFileList: vi.fn(),
  };
  store.current = root;
  document.body.innerHTML = '<div id="root"></div>';
  vi.resetModules();
  await import('../index');
  await act(async () => {
    render(mounted.element as React.ReactElement);
  });
  return root;
}

async function press(key: string, init: KeyboardEventInit = {}) {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init });
  await act(async () => {
    document.body.dispatchEvent(event);
  });
  return event;
}

describe('shortcuts — with Caps Lock on', () => {
  it('Ctrl+A still toggles the selection of the torrents', async () => {
    const root = await draw();
    const event = await press('A', { ctrlKey: true });

    expect(root.torrentList.toggleSelectAll).toHaveBeenCalled();
    expect(event.defaultPrevented).toBe(true);
  });

  it('Ctrl+U still opens the add-URL dialog', async () => {
    const root = await draw();
    await press('U', { ctrlKey: true });

    expect(root.createDialog).toHaveBeenCalledWith({ type: 'putUrl' });
  });

  it('R still refreshes', async () => {
    const root = await draw();
    await press('R');

    expect(root.setRefreshing).toHaveBeenCalledWith(true);
  });
});
