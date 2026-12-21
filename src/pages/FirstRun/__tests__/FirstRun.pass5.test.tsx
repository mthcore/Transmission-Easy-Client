import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import FirstRun from '../FirstRun';
import RootStoreCtx from '../../../tools/rootStoreCtx';
import ConfigStore from '../../../stores/ConfigStore';
import type { IRootStore } from '../../../stores/RootStore';
import type { ProbeResult } from '../../../types/probe';

const callApi = vi.hoisted(() => vi.fn());
vi.mock('../../../tools/callApi', () => ({ default: callApi }));

type Items = Record<string, unknown>;
type Area = 'local' | 'sync' | 'session';

let areas: Record<Area, Items>;
let listeners: ((changes: unknown, area: string) => void)[];

const NAS = { ssl: false, hostname: 'nas', port: 9091, pathname: '/transmission/rpc' };
const BACKUP = {
  ...NAS,
  configVersion: 2,
  authenticationRequired: true,
  login: 'me',
  password: 'secret',
  layout: 'modern',
};

function keepOnline(config: Items) {
  const value = JSON.stringify(config);
  areas.sync = { backup_abc_0: value, backupMeta: { gen: 'abc', chunks: 1, length: value.length } };
}

beforeEach(() => {
  areas = { local: {}, sync: {}, session: {} };
  listeners = [];
  callApi.mockReset();
  for (const name of ['local', 'sync', 'session'] as const) {
    const area = chrome.storage[name];
    vi.mocked(area.get).mockImplementation(((query: unknown, cb: (items: Items) => void) =>
      cb(
        typeof query === 'string'
          ? Object.fromEntries(Object.entries(areas[name]).filter(([key]) => key === query))
          : { ...areas[name] }
      )) as never);
    vi.mocked(area.set).mockImplementation(((items: Items, cb: () => void) => {
      Object.assign(areas[name], items);
      cb();
    }) as never);
    vi.mocked(area.remove).mockImplementation(((keys: string | string[], cb: () => void) => {
      for (const key of [keys].flat()) delete areas[name][key];
      cb();
    }) as never);
  }
  vi.mocked(chrome.storage.onChanged.addListener).mockImplementation((listener) => {
    listeners.push(listener as never);
  });
  vi.mocked(chrome.storage.onChanged.removeListener).mockImplementation((listener) => {
    listeners = listeners.filter((other) => other !== (listener as never));
  });
});

afterEach(cleanup);

async function draw() {
  const config = ConfigStore.create({});
  const onDone = vi.fn();
  render(
    <RootStoreCtx.Provider value={{ config } as unknown as IRootStore}>
      <FirstRun onDone={onDone} />
    </RootStoreCtx.Provider>
  );
  await screen.findByRole('heading', { level: 1 });
  return { config, onDone };
}

const answer = (result: ProbeResult) => callApi.mockResolvedValueOnce(result);
const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const title = (name: string) => screen.findByRole('heading', { level: 1, name });

describe('the address step, when the server says no', () => {
  it.each([
    ['denied', 'setupDenied'],
    ['host', 'setupHostRefused'],
    ['notTransmission', 'setupNotTransmission'],
    ['unreachable', 'setupUnreachable'],
  ] as const)('explains %s, keeps the address and saves nothing', async (status, message) => {
    await draw();
    type('setupAddressLabel', 'nas:9091');
    answer({ status });
    press('setupContinue');
    expect(await screen.findByRole('alert')).toHaveTextContent(message);
    expect(screen.getByLabelText('setupAddressLabel')).toHaveValue('nas:9091');
    expect(screen.getByRole('button', { name: 'errorRetry' })).toBeEnabled();
    expect(areas.local).toEqual({});
  });

  it('forgets the message as soon as the address is changed', async () => {
    await draw();
    type('setupAddressLabel', 'nas');
    answer({ status: 'unreachable' });
    press('setupContinue');
    await screen.findByRole('alert');
    type('setupAddressLabel', 'nas2');
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByRole('button', { name: 'setupContinue' })).toBeInTheDocument();
  });
});

describe('the account step', () => {
  async function toAccount() {
    const drawn = await draw();
    type('setupAddressLabel', 'nas');
    answer({ status: 'auth', server: NAS });
    press('setupContinue');
    await title('setupAccountTitle');
    return drawn;
  }

  it('goes back to the address as it was typed', async () => {
    await toAccount();
    press('setupBack');
    await title('setupAddressTitle');
    expect(screen.getByLabelText('setupAddressLabel')).toHaveValue('nas');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('says why when the server stops answering meanwhile, and saves nothing', async () => {
    await toAccount();
    type('DLG_SETTINGS_4_CONN_16', 'me');
    answer({ status: 'unreachable' });
    press('setupConnect');
    expect(await screen.findByRole('alert')).toHaveTextContent('setupUnreachable');
    expect(areas.local).toEqual({});
  });

  it('can be cancelled, and the late answer is dropped', async () => {
    await toAccount();
    let reply!: (result: ProbeResult) => void;
    callApi.mockReturnValueOnce(new Promise((resolve) => (reply = resolve)));
    press('setupConnect');
    press('DLG_BTN_CANCEL');
    await act(async () => reply({ status: 'ok', server: NAS }));
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('setupAccountTitle');
    expect(areas.local).toEqual({});
    // Back is offered again once nothing is running
    expect(screen.getByRole('button', { name: 'setupBack' })).toBeInTheDocument();
  });

  it('stores the account it connected with, and forgets the draft', async () => {
    const { config } = await toAccount();
    type('DLG_SETTINGS_4_CONN_16', 'me');
    type('DLG_SETTINGS_4_CONN_18', 'pw');
    answer({ status: 'ok', server: NAS });
    press('setupConnect');
    await title('setupReadyTitle');
    expect([config.authenticationRequired, config.login, config.password]).toEqual([
      true,
      'me',
      'pw',
    ]);
    expect(areas.session).toEqual({});
  });
});

describe('the online backup, when its server changed', () => {
  it('asks for an account without calling it wrong when the backup had none', async () => {
    keepOnline({ ...BACKUP, authenticationRequired: false, login: '', password: '' });
    await draw();
    answer({ status: 'auth', server: NAS });
    press('toRestore');
    await title('setupAccountTitle');
    expect(callApi.mock.calls[0][0].account).toBeUndefined();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByLabelText('DLG_SETTINGS_4_CONN_16')).toHaveValue('');
  });

  it('keeps the wizard for next time until the server answered', async () => {
    keepOnline(BACKUP);
    const { onDone } = await draw();
    let reply!: (result: ProbeResult) => void;
    callApi.mockReturnValueOnce(new Promise((resolve) => (reply = resolve)));
    press('toRestore');
    await waitFor(() => expect(callApi).toHaveBeenCalled());
    expect(areas.local.hostname).toBe('');
    await act(async () => reply({ status: 'ok', server: NAS }));
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(areas.local.hostname).toBe('nas');
  });
});
