import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, cleanup, fireEvent, screen } from '@testing-library/react';

vi.mock('../../../tools/showError', () => ({ default: vi.fn() }));
const store = vi.hoisted(() => ({ client: undefined as unknown }));
vi.mock('../../../hooks/useRootStore', () => ({ default: () => store }));

import SpeedLimitDialog from '../SpeedLimitDialog';

/** The daemon only takes whole kB/s, whatever the unit that was typed in. */

const settings = {
  downloadSpeedLimit: 2500,
  uploadSpeedLimit: 300,
  altDownloadSpeedLimit: 0,
  altUploadSpeedLimit: 40,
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
const submit = () => fireEvent.submit(document.querySelector('form') as HTMLFormElement);

describe('SpeedLimitDialog', () => {
  it('starts from the current limit, in the unit it reads best in', () => {
    open('download');
    expect([field().value, unit().value]).toEqual(['2.5', '1000']);
    cleanup();
    open('upload');
    expect([field().value, unit().value]).toEqual(['300', '1']);
  });

  it('is empty when there is no limit to start from', () => {
    open('download', true);
    expect(field().value).toBe('');
  });

  it('sends megabytes as kilobytes', () => {
    open('download');
    fireEvent.change(field(), { target: { value: '12.5' } });
    submit();
    expect(client.setDownloadSpeedLimit).toHaveBeenCalledWith(12500);
    expect(close).toHaveBeenCalled();
  });

  it('takes the number as typed once the unit is changed', () => {
    open('upload');
    fireEvent.change(unit(), { target: { value: '1000' } });
    fireEvent.change(field(), { target: { value: '3' } });
    submit();
    expect(client.setUploadSpeedLimit).toHaveBeenCalledWith(3000);
  });

  it('changes the temporary limit when that is the one it was opened for', () => {
    open('upload', true);
    fireEvent.change(field(), { target: { value: '60' } });
    submit();
    expect(client.setAltUploadSpeedLimit).toHaveBeenCalledWith(60);
    expect(client.setUploadSpeedLimit).not.toHaveBeenCalled();
  });

  it.each(['', '0', '-5', '0.2', '9000000'])('stays open without sending "%s"', (text) => {
    open('upload');
    fireEvent.change(field(), { target: { value: text } });
    submit();
    expect(client.setUploadSpeedLimit).not.toHaveBeenCalled();
    expect(close).not.toHaveBeenCalled();
  });
});
