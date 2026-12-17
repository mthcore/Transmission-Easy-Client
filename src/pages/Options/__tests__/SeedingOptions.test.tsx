import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react';

const configStore = vi.hoisted(() => ({
  seedTimeLimits: [] as { tracker: string; hours: number; enabled: boolean }[],
  setOptions: vi.fn(),
}));
vi.mock('../../../hooks/useRootStore', () => ({ default: () => ({ config: configStore }) }));

const callApi = vi.hoisted(() => vi.fn());
vi.mock('../../../tools/callApi', () => ({ default: callApi }));

import SeedingOptions from '../SeedingOptions';

/**
 * A rule stops torrents, sometimes many at once when it is switched on. The
 * page's job is to make that visible before it happens: it counts them with
 * the daemon and asks, and it only saves rules the background can apply.
 */

let previewCount: number | Error;

afterEach(cleanup);

beforeEach(() => {
  vi.clearAllMocks();
  configStore.seedTimeLimits = [];
  previewCount = 0;
  callApi.mockImplementation(async (message: { action: string }) => {
    if (message.action === 'getSeedTimeTrackers') return ['tracker.example.org'];
    if (previewCount instanceof Error) throw previewCount;
    return previewCount;
  });
  vi.spyOn(window, 'confirm').mockReturnValue(true);
});

const trackerField = () => document.querySelector('input[name="tracker"]') as HTMLInputElement;
const hoursField = () => document.querySelector('input[name="hours"]') as HTMLInputElement;
const form = () => document.querySelector('form') as HTMLFormElement;

function add(tracker: string, hours = '48') {
  fireEvent.change(trackerField(), { target: { value: tracker } });
  fireEvent.change(hoursField(), { target: { value: hours } });
  fireEvent.submit(form());
}

describe('SeedingOptions — adding a rule', () => {
  it('saves the host of a pasted announce URL, switched on', async () => {
    render(<SeedingOptions />);
    add('https://Tracker.Example.org/abc/announce', '24');

    await waitFor(() => expect(configStore.setOptions).toHaveBeenCalled());
    expect(configStore.setOptions).toHaveBeenCalledWith({
      seedTimeLimits: [{ tracker: 'tracker.example.org', hours: 24, enabled: true }],
    });
    expect(window.confirm).not.toHaveBeenCalled();
  });

  it('asks first when the rule would stop torrents at once, and saves nothing on no', async () => {
    previewCount = 3;
    vi.mocked(window.confirm).mockReturnValue(false);
    render(<SeedingOptions />);
    add('example.org');

    await waitFor(() => expect(window.confirm).toHaveBeenCalledWith('seedTimeConfirmStop'));
    expect(configStore.setOptions).not.toHaveBeenCalled();
  });

  it('still asks when the daemon cannot count them', async () => {
    previewCount = new Error('offline');
    render(<SeedingOptions />);
    add('example.org');

    await waitFor(() => expect(window.confirm).toHaveBeenCalledWith('seedTimeConfirmUnknown'));
    await waitFor(() => expect(configStore.setOptions).toHaveBeenCalled());
  });

  it('refuses a tracker it cannot read', () => {
    render(<SeedingOptions />);
    add('not a host');

    expect(screen.getByText('seedTimeInvalidTracker')).toBeInTheDocument();
    expect(configStore.setOptions).not.toHaveBeenCalled();
  });

  it('refuses hours that are not a whole number in range', () => {
    render(<SeedingOptions />);
    add('example.org', '1.5');

    expect(screen.getByText('seedTimeInvalidHours')).toBeInTheDocument();
    expect(configStore.setOptions).not.toHaveBeenCalled();
  });

  it('refuses a second rule for the same tracker', () => {
    configStore.seedTimeLimits = [{ tracker: 'example.org', hours: 48, enabled: true }];
    render(<SeedingOptions />);
    add('EXAMPLE.org');

    expect(screen.getByText('seedTimeDuplicate')).toBeInTheDocument();
  });

  it('offers the trackers the daemon uses', async () => {
    render(<SeedingOptions />);

    await waitFor(() =>
      expect(document.querySelector('datalist option[value="tracker.example.org"]')).not.toBeNull()
    );
  });
});

describe('SeedingOptions — the list', () => {
  beforeEach(() => {
    configStore.seedTimeLimits = [
      { tracker: 'a.org', hours: 10, enabled: false },
      { tracker: 'b.org', hours: 20, enabled: true },
    ];
  });

  it('asks before switching a rule on', async () => {
    previewCount = 2;
    render(<SeedingOptions />);
    fireEvent.click(screen.getAllByRole('checkbox')[0]);

    await waitFor(() =>
      expect(configStore.setOptions).toHaveBeenCalledWith({
        seedTimeLimits: [
          { tracker: 'a.org', hours: 10, enabled: true },
          { tracker: 'b.org', hours: 20, enabled: true },
        ],
      })
    );
    expect(window.confirm).toHaveBeenCalledWith('seedTimeConfirmStop');
  });

  it('switches a rule off without asking', async () => {
    render(<SeedingOptions />);
    fireEvent.click(screen.getAllByRole('checkbox')[1]);

    await waitFor(() => expect(configStore.setOptions).toHaveBeenCalled());
    expect(window.confirm).not.toHaveBeenCalled();
    expect(configStore.setOptions.mock.calls[0][0].seedTimeLimits[1].enabled).toBe(false);
  });

  it('removes a rule', () => {
    render(<SeedingOptions />);
    fireEvent.click(screen.getAllByRole('button', { name: 'ML_REMOVE' })[0]);

    expect(configStore.setOptions).toHaveBeenCalledWith({
      seedTimeLimits: [{ tracker: 'b.org', hours: 20, enabled: true }],
    });
  });
});
