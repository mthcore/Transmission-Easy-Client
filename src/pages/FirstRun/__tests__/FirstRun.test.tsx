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

describe('the first connection, by hand', () => {
  it('puts the keyboard where each step starts', async () => {
    await draw();
    expect(screen.getByLabelText('setupAddressLabel')).toHaveFocus();
    type('setupAddressLabel', 'nas');
    answer({ status: 'auth', server: NAS });
    press('setupContinue');
    await title('setupAccountTitle');
    expect(screen.getByLabelText('DLG_SETTINGS_4_CONN_16')).toHaveFocus();
    answer({ status: 'ok', server: NAS });
    press('setupConnect');
    await title('setupReadyTitle');
    expect(screen.getByRole('button', { name: 'setupOpenList' })).toHaveFocus();
  });

  it('asks for the address, then the account, and saves once the server agreed', async () => {
    const { config, onDone } = await draw();
    type('setupAddressLabel', 'http://nas:9091/transmission/web/');
    answer({ status: 'auth', server: NAS });
    press('setupContinue');
    await title('setupAccountTitle');

    // The account is not known yet, and nothing is kept before it works
    expect(callApi.mock.calls[0][0]).toMatchObject({ action: 'probeServer', account: undefined });
    expect(callApi.mock.calls[0][0].servers[0]).toEqual(NAS);
    expect(areas.local).toEqual({});
    expect(screen.getByText('warningBasicAuthNoSsl')).toBeInTheDocument();

    type('DLG_SETTINGS_4_CONN_16', 'me');
    type('DLG_SETTINGS_4_CONN_18', 'wrong');
    answer({ status: 'auth', server: NAS });
    press('setupConnect');
    expect(await screen.findByRole('alert')).toHaveTextContent('setupWrongAccount');
    expect(areas.local).toEqual({});

    type('DLG_SETTINGS_4_CONN_18', 'secret');
    answer({ status: 'ok', server: NAS });
    press('setupConnect');
    await title('setupReadyTitle');
    // Only to the server that asked for it
    expect(callApi.mock.calls[2][0]).toEqual({
      action: 'probeServer',
      servers: [NAS],
      account: { login: 'me', password: 'secret' },
    });
    expect(areas.local).toEqual({
      ...NAS,
      authenticationRequired: true,
      login: 'me',
      password: 'secret',
    });
    expect(config.hostname).toBe('nas');
    expect(areas.session).toEqual({});

    fireEvent.click(screen.getByLabelText('layoutModern'));
    expect(areas.local.layout).toBe('modern');
    press('setupOpenList');
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(areas.sync).toEqual({});
  });

  it('skips the account for a server that asks for none', async () => {
    await draw();
    type('setupAddressLabel', 'nas');
    answer({ status: 'ok', server: { ...NAS, ssl: true } });
    press('setupContinue');
    await title('setupReadyTitle');
    expect(areas.local).toMatchObject({ ssl: true, authenticationRequired: false, password: '' });
  });

  it('has no warning for an encrypted connection', async () => {
    await draw();
    type('setupAddressLabel', 'nas');
    answer({ status: 'auth', server: { ...NAS, ssl: true } });
    press('setupContinue');
    await title('setupAccountTitle');
    expect(screen.queryByText('warningBasicAuthNoSsl')).toBeNull();
  });

  it.each([
    ['unreachable', 'setupUnreachable'],
    ['denied', 'setupDenied'],
    ['host', 'setupHostRefused'],
    ['notTransmission', 'setupNotTransmission'],
  ] as const)('explains %s and lets one try again', async (status, message) => {
    await draw();
    type('setupAddressLabel', 'http://nas');
    answer({ status });
    press('setupContinue');
    expect(await screen.findByRole('alert')).toHaveTextContent(message);
    expect(screen.getByRole('button', { name: 'errorRetry' })).toBeEnabled();
    expect(screen.queryByText('setupCertificateHint')).toBeNull();
  });

  it('thinks of the certificate for an address in https', async () => {
    await draw();
    type('setupAddressLabel', 'https://nas');
    answer({ status: 'unreachable' });
    press('setupContinue');
    expect(await screen.findByText('setupCertificateHint')).toBeInTheDocument();
  });

  it('asks nobody for an empty address', async () => {
    await draw();
    press('setupContinue');
    expect(await screen.findByRole('alert')).toHaveTextContent('addressMissing');
    expect(callApi).not.toHaveBeenCalled();
  });

  it('drops the answer that comes after a cancel', async () => {
    await draw();
    let reply!: (result: ProbeResult) => void;
    callApi.mockReturnValueOnce(new Promise((resolve) => (reply = resolve)));
    type('setupAddressLabel', 'nas');
    press('setupContinue');
    press('DLG_BTN_CANCEL');
    await act(async () => reply({ status: 'ok', server: NAS }));
    expect(areas.local).toEqual({});
    expect(screen.getByRole('button', { name: 'setupContinue' })).toBeEnabled();
  });

  it('gives the buttons back when the background does not answer', async () => {
    await draw();
    callApi.mockRejectedValueOnce(new Error('gone'));
    type('setupAddressLabel', 'nas');
    press('setupContinue');
    expect(await screen.findByRole('alert')).toHaveTextContent('unexpectedError');
    expect(screen.getByRole('button', { name: 'errorRetry' })).toBeEnabled();
  });

  it('finds the typed address again after the popup was closed', async () => {
    await draw();
    type('setupAddressLabel', 'nas.local');
    cleanup();
    await draw();
    expect(screen.getByLabelText('setupAddressLabel')).toHaveValue('nas.local');
  });
});

describe('the online backup', () => {
  it('is offered first, and gives everything back', async () => {
    keepOnline(BACKUP);
    const { config, onDone } = await draw();
    await title('setupBackupTitle');
    expect(screen.getByText('nas:9091')).toBeInTheDocument();
    answer({ status: 'ok', server: NAS });
    press('toRestore');
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(callApi.mock.calls[0][0]).toEqual({
      action: 'probeServer',
      servers: [NAS],
      account: { login: 'me', password: 'secret' },
    });
    expect(areas.local).toEqual(BACKUP);
    expect([config.hostname, config.layout]).toEqual(['nas', 'modern']);
  });

  it('leaves the address to correct when its server does not answer', async () => {
    keepOnline(BACKUP);
    const { onDone } = await draw();
    answer({ status: 'unreachable' });
    press('toRestore');
    await title('setupAddressTitle');
    expect(screen.getByLabelText('setupAddressLabel')).toHaveValue('http://nas:9091');
    expect(screen.getByRole('alert')).toHaveTextContent('setupUnreachable');
    expect(onDone).not.toHaveBeenCalled();
    // Closed here, the popup must open on the wizard again
    expect(areas.local).toMatchObject({ hostname: '', layout: 'modern' });
  });

  it('leaves the account to correct when it changed since', async () => {
    keepOnline(BACKUP);
    await draw();
    answer({ status: 'auth', server: NAS });
    press('toRestore');
    await title('setupAccountTitle');
    expect(screen.getByLabelText('DLG_SETTINGS_4_CONN_16')).toHaveValue('me');
    expect(screen.getByRole('alert')).toHaveTextContent('setupWrongAccount');
  });

  it('can be left aside, and come back to', async () => {
    keepOnline(BACKUP);
    await draw();
    press('setupManual');
    await title('setupAddressTitle');
    expect(areas.local).toEqual({});
    press('toRestore');
    await title('setupBackupTitle');
  });

  it.each([
    ['without a server', JSON.stringify({ configVersion: 2, layout: 'modern' })],
    ['that cannot be read', '{"hostname":'],
  ])('is not offered %s', async (_case, text) => {
    areas.sync = { backup: text };
    await draw();
    await title('setupAddressTitle');
    expect(screen.queryByRole('button', { name: 'toRestore' })).toBeNull();
  });

  it('is offered when the browser brings it later, unless one is typing', async () => {
    await draw();
    await title('setupAddressTitle');
    const arrives = () =>
      act(async () => {
        keepOnline(BACKUP);
        listeners.forEach((listener) => listener({}, 'sync'));
      });
    await arrives();
    await title('setupBackupTitle');

    press('setupManual');
    type('setupAddressLabel', 'n');
    await arrives();
    await title('setupAddressTitle');
    expect(screen.getByRole('button', { name: 'toRestore' })).toBeInTheDocument();
  });

  it('leaves the message about the address behind when the backup arrives', async () => {
    await draw();
    await title('setupAddressTitle');
    press('setupContinue');
    expect(await screen.findByRole('alert')).toHaveTextContent('addressMissing');
    await act(async () => {
      keepOnline(BACKUP);
      listeners.forEach((listener) => listener({}, 'sync'));
    });
    await title('setupBackupTitle');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('is made at the end for who wants one', async () => {
    const { onDone } = await draw();
    type('setupAddressLabel', 'nas');
    answer({ status: 'ok', server: NAS });
    press('setupContinue');
    await title('setupReadyTitle');
    expect(screen.getByRole('checkbox')).not.toBeChecked();
    fireEvent.click(screen.getByRole('checkbox'));

    // Said once, then the list opens without it
    vi.mocked(chrome.storage.sync.set).mockImplementationOnce(() => {
      throw new Error('quota');
    });
    press('setupOpenList');
    expect(await screen.findByRole('alert')).toHaveTextContent('setupBackupFailed');
    expect(onDone).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('checkbox'));
    press('setupOpenList');
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(areas.sync.backupMeta).toBeDefined();
  });
});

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

/**
 * A cancelled probe has its failure dropped as well as its answer: it used to
 * show "unexpected error" over the attempt the user had started since.
 */
describe('a probe that was cancelled, then fails', () => {
  it('says nothing about it once the user has moved on', async () => {
    await draw();
    let fail!: (err: Error) => void;
    callApi.mockReturnValueOnce(new Promise((_resolve, reject) => (fail = reject)));
    type('setupAddressLabel', 'nas');
    press('setupContinue');
    press('DLG_BTN_CANCEL');

    // Tried again, and that one succeeds
    answer({ status: 'ok', server: NAS });
    press('setupContinue');
    await title('setupReadyTitle');

    // The old one gives up (message timeout, background restarted...)
    await act(async () => fail(new Error('Message timeout: probeServer')));

    expect(screen.queryByRole('alert')).toBeNull();
  });
});
