import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';

const showError = vi.hoisted(() => vi.fn());
vi.mock('../../../tools/showError', () => ({ default: showError }));

const createDialog = vi.hoisted(() => vi.fn());
const client = vi.hoisted(() => ({
  settings: undefined as unknown,
  setAltSpeedEnabled: vi.fn().mockResolvedValue(undefined),
  setDownloadSpeedLimitEnabled: vi.fn().mockResolvedValue(undefined),
  setUploadSpeedLimitEnabled: vi.fn().mockResolvedValue(undefined),
  setDownloadSpeedLimit: vi.fn().mockResolvedValue(undefined),
  setUploadSpeedLimit: vi.fn().mockResolvedValue(undefined),
  setAltDownloadSpeedLimit: vi.fn().mockResolvedValue(undefined),
  setAltUploadSpeedLimit: vi.fn().mockResolvedValue(undefined),
}));
vi.mock('../../../hooks/useRootStore', () => ({ default: () => ({ client, createDialog }) }));

import SpeedContextMenu from '../SpeedMenu';

/**
 * The speed menu decides, per click, which of six setters to call: download or
 * upload, normal or alternative. Nothing covered that fork, and getting it
 * wrong is invisible — the menu still closes, nothing reports an error, and the
 * limit the user meant to change is simply somewhere else.
 *
 * The speeds offered do not depend on the limit in force, which only joins them
 * when it is another one: built around it, they never went past twice a low limit.
 */

afterEach(cleanup);

const SETTINGS = {
  altSpeedEnabled: false,
  downloadSpeedLimit: 100,
  uploadSpeedLimit: 50,
  altDownloadSpeedLimit: 10,
  altUploadSpeedLimit: 5,
  downloadSpeedLimitEnabled: true,
  uploadSpeedLimitEnabled: true,
};

const setters = () =>
  Object.entries(client).filter(([, value]) => typeof value === 'function') as [
    string,
    ReturnType<typeof vi.fn>,
  ][];

beforeEach(() => {
  setters().forEach(([, fn]) => fn.mockClear());
  showError.mockClear();
  createDialog.mockClear();
  client.settings = { ...SETTINGS };
});

function open(type: 'download' | 'upload') {
  render(
    <SpeedContextMenu type={type}>
      <span data-testid="trigger">speed</span>
    </SpeedContextMenu>
  );
  fireEvent.contextMenu(screen.getByTestId('trigger'));
}

/** The speeds alone, without "Unlimited" and "Custom". */
const ladder = () =>
  screen
    .getAllByRole('menuitem')
    .map((item) => item.textContent ?? '')
    .filter((text) => text !== 'MENU_UNLIMITED' && text !== 'DT_CUSTOM…');

/** Which setter ran, so a mis-routed click names itself in the failure. */
const called = () =>
  setters()
    .filter(([, fn]) => fn.mock.calls.length > 0)
    .map(([name, fn]) => name + '(' + fn.mock.calls[0].join(', ') + ')');

const unlimitedItem = () => screen.getByText('MENU_UNLIMITED').closest('[role="menuitem"]');

describe('SpeedMenu — which setter a click reaches', () => {
  it('turns off the download limit', () => {
    open('download');
    fireEvent.click(screen.getByText('MENU_UNLIMITED'));

    expect(called()).toEqual(['setDownloadSpeedLimitEnabled(false)']);
  });

  it('turns off the upload limit, not the download one', () => {
    open('upload');
    fireEvent.click(screen.getByText('MENU_UNLIMITED'));

    expect(called()).toEqual(['setUploadSpeedLimitEnabled(false)']);
  });

  it('turns off ALTERNATIVE speed while it is active, whatever the direction', () => {
    // Alt-speed is one global toggle: with it on, "unlimited" has to lift the
    // alt limit rather than a normal one the user cannot currently feel.
    client.settings = { ...SETTINGS, altSpeedEnabled: true };
    open('download');
    fireEvent.click(screen.getByText('MENU_UNLIMITED'));

    expect(called()).toEqual(['setAltSpeedEnabled(false)']);
  });

  it('writes a chosen speed to the normal download limit', () => {
    open('download');
    fireEvent.click(screen.getAllByRole('menuitem')[1]);

    expect(called()).toEqual([expect.stringMatching(/^setDownloadSpeedLimit\(\d+\)$/)]);
  });

  it('writes a chosen speed to the ALTERNATIVE limit while alt-speed is active', () => {
    client.settings = { ...SETTINGS, altSpeedEnabled: true };
    open('upload');
    fireEvent.click(screen.getAllByRole('menuitem')[1]);

    expect(called()).toEqual([expect.stringMatching(/^setAltUploadSpeedLimit\(\d+\)$/)]);
  });
});

describe('SpeedMenu — the speeds offered', () => {
  it('never offers a limit of zero, whatever the configured limit', () => {
    // 0 is not "unlimited" to the daemon: it stalls every transfer
    for (const downloadSpeedLimit of [0, 1, 100, 5000]) {
      cleanup();
      client.settings = { ...SETTINGS, downloadSpeedLimit };
      open('download');
      expect(ladder().some((text) => /(^|\s)0(\s|$)/.test(text))).toBe(false);
    }
  });

  it('goes up to megabytes even from a low limit', () => {
    open('download');
    expect(ladder()).toHaveLength(10);
    expect(ladder()[9]).toMatch(/^50 MB/);
  });

  it('puts a limit that is not one of them in its place', () => {
    client.settings = { ...SETTINGS, downloadSpeedLimit: 300 };
    open('download');
    expect(
      ladder()
        .map((text) => text.replace('●', '').split(' ')[0])
        .slice(2, 5)
    ).toEqual(['250', '300', '500']);
  });

  it('opens the window for any other speed, for the limit being shown', () => {
    client.settings = { ...SETTINGS, altSpeedEnabled: true };
    open('upload');
    fireEvent.click(screen.getByText('DT_CUSTOM…'));
    expect(createDialog).toHaveBeenCalledWith({
      type: 'speedLimit',
      direction: 'upload',
      isAlt: true,
    });
    expect(called()).toEqual([]);
  });

  it('marks the limit in force, and marks exactly one entry', () => {
    open('download');
    const marked = screen.getAllByRole('menuitem').filter((i) => i.textContent?.includes('●'));

    expect(marked).toHaveLength(1);
    expect(marked[0].textContent).not.toBe('MENU_UNLIMITED');
  });

  it('marks Unlimited instead when no limit is in force', () => {
    client.settings = { ...SETTINGS, downloadSpeedLimitEnabled: false };
    open('download');

    expect(unlimitedItem()?.textContent).toContain('●');
  });
});

describe('SpeedMenu — before the settings arrive', () => {
  it('offers only Unlimited, with no ladder built from absent values', () => {
    client.settings = undefined;
    open('download');

    expect(ladder()).toEqual([]);
    expect(screen.getByText('MENU_UNLIMITED')).toBeInTheDocument();
  });

  it('does not claim "no limit" about a daemon it has not heard from', () => {
    client.settings = undefined;
    open('download');

    expect(unlimitedItem()?.textContent).not.toContain('●');
  });
});

describe('SpeedMenu — when the daemon refuses', () => {
  it('tells the user instead of failing silently', async () => {
    // These RPCs are fire-and-forget; before reportAction the menu just closed
    // and the limit never changed.
    client.setDownloadSpeedLimitEnabled.mockRejectedValueOnce(new Error('daemon said 500'));
    open('download');
    fireEvent.click(screen.getByText('MENU_UNLIMITED'));
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(showError).toHaveBeenCalledTimes(1);
  });
});
