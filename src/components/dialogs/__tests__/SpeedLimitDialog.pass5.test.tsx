import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, cleanup, fireEvent, screen } from '@testing-library/react';

vi.mock('../../../tools/showError', () => ({ default: vi.fn() }));
const store = vi.hoisted(() => ({ client: undefined as unknown }));
vi.mock('../../../hooks/useRootStore', () => ({ default: () => store }));

import SpeedLimitDialog from '../SpeedLimitDialog';

/**
 * The daemon holds its limits in kB/s of 1000 bytes (the unit the footer shows
 * them in too), as whole numbers, and reads 0 as "stall everything".
 */

const settings = {
  downloadSpeedLimit: 1234,
  uploadSpeedLimit: 999,
  altDownloadSpeedLimit: 50,
  altUploadSpeedLimit: 0,
};
const client = {
  settings,
  setDownloadSpeedLimit: vi.fn().mockResolvedValue(undefined),
  setUploadSpeedLimit: vi.fn().mockResolvedValue(undefined),
  setAltDownloadSpeedLimit: vi.fn().mockResolvedValue(undefined),
  setAltUploadSpeedLimit: vi.fn().mockResolvedValue(undefined),
};
const close = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();
  store.client = client;
});
afterEach(cleanup);

const open = (direction: 'download' | 'upload', isAlt = false) =>
  render(<SpeedLimitDialog dialogStore={{ close, direction, isAlt }} />);
const field = () => screen.getByRole<HTMLInputElement>('spinbutton');
const unit = () => screen.getByRole<HTMLSelectElement>('combobox');
const typeLimit = (value: string) => fireEvent.change(field(), { target: { value } });
const submit = () => fireEvent.submit(document.querySelector('form') as HTMLFormElement);

describe('SpeedLimitDialog — units', () => {
  it('shows a limit of 1000 and more in MB/s of 1000 kB, exactly', () => {
    open('download');
    expect([field().value, unit().value]).toEqual(['1.234', '1000']);
    submit();
    expect(client.setDownloadSpeedLimit).toHaveBeenCalledWith(1234);
  });

  it('keeps a limit just under 1000 in kB/s', () => {
    open('upload');
    expect([field().value, unit().value]).toEqual(['999', '1']);
  });

  it('rounds a fraction of a kB/s to a whole number', () => {
    open('upload');
    typeLimit('12.6');
    submit();
    expect(client.setUploadSpeedLimit).toHaveBeenCalledWith(13);
  });

  it('bounds the field to what the daemon can hold, in the chosen unit', () => {
    open('upload');
    expect([field().min, field().max]).toEqual(['1', '4000000']);
    fireEvent.change(unit(), { target: { value: '1000' } });
    expect([field().min, field().max]).toEqual(['0.001', '4000']);
  });
});

describe('SpeedLimitDialog — refusing what would stall or overflow', () => {
  it.each([['0'], ['0.4'], ['-5'], ['4000001'], ['']])('sends nothing for %j', (value) => {
    open('upload');
    typeLimit(value);
    submit();
    expect(client.setUploadSpeedLimit).not.toHaveBeenCalled();
    expect(close).not.toHaveBeenCalled();
  });

  it('starts empty for a temporary limit of 0, and needs a value', () => {
    open('upload', true);
    expect(field().value).toBe('');
    expect(field().required).toBe(true);
  });
});

describe('SpeedLimitDialog — what it changes', () => {
  it('sets the temporary download limit without touching the normal one', () => {
    open('download', true);
    expect(field().value).toBe('50');
    typeLimit('75');
    submit();
    expect(client.setAltDownloadSpeedLimit).toHaveBeenCalledWith(75);
    expect(client.setDownloadSpeedLimit).not.toHaveBeenCalled();
    expect(close).toHaveBeenCalledTimes(1);
  });

  it('keeps what is being typed when the settings refresh', () => {
    const view = open('download');
    typeLimit('7');
    settings.downloadSpeedLimit = 4321;
    view.rerender(
      <SpeedLimitDialog dialogStore={{ close, direction: 'download', isAlt: false }} />
    );
    expect(field().value).toBe('7');
    settings.downloadSpeedLimit = 1234;
  });

  it('closes without sending when there is no client', () => {
    store.client = undefined;
    open('download');
    typeLimit('10');
    submit();
    expect(close).not.toHaveBeenCalled();
  });
});
