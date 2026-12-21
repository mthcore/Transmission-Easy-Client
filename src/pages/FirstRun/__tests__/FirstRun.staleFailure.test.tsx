import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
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

/**
 * A cancelled probe has its ANSWER dropped (the attempt counter), but not its
 * FAILURE: run() catches the rejection of any attempt, however old, and shows
 * "unexpected error" with the buttons given back, while the attempt the user
 * started since is still running, or after it has already succeeded.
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
