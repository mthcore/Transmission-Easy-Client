import { describe, it, expect, vi } from 'vitest';
import { types } from 'mobx-state-tree';
import TorrentStore from '../TorrentStore';
import { getLocale } from '../../tools/i18n';

function snapshot(overrides: Record<string, unknown> = {}) {
  return {
    id: 1,
    statusCode: 4,
    errorCode: 0,
    errorString: '',
    name: 'Test',
    size: 1000,
    percentDone: 0.5,
    recheckProgress: 0,
    downloaded: 0,
    uploaded: 0,
    shared: 0,
    uploadSpeed: 0,
    downloadSpeed: 0,
    eta: -1,
    activePeers: 0,
    peers: 0,
    activeSeeds: 0,
    seeds: 0,
    addedTime: 0,
    completedTime: 0,
    ...overrides,
  };
}

const create = (overrides: Record<string, unknown> = {}) =>
  TorrentStore.create(snapshot(overrides) as never);

describe('TorrentStore — start / stop go through the client with this id', () => {
  const torrentsStart = vi.fn(() => Promise.resolve());
  const torrentsStop = vi.fn(() => Promise.resolve());
  const Root = types.model('Root', {
    client: types.model('Client', { t: types.map(TorrentStore) }).actions(() => ({
      torrentsStart,
      torrentsStop,
    })),
  });

  it('start() asks the client to start only this torrent', async () => {
    const root = Root.create({ client: { t: { 5: snapshot({ id: 5 }) as never } } });
    await root.client.t.get('5')!.start();
    expect(torrentsStart).toHaveBeenCalledWith([5]);
  });

  it('stop() asks the client to stop only this torrent', async () => {
    const root = Root.create({ client: { t: { 5: snapshot({ id: 5 }) as never } } });
    await root.client.t.get('5')!.stop();
    expect(torrentsStop).toHaveBeenCalledWith([5]);
  });
});

describe('TorrentStore — selected', () => {
  const Root = types.model('Root', {
    t: types.map(TorrentStore),
    torrentList: types.frozen<{ _selectedIdsSet: Set<number> }>(),
  });

  it('reads the selection from the root list store', () => {
    const root = Root.create({
      t: { 1: snapshot({ id: 1 }), 2: snapshot({ id: 2 }) } as never,
      torrentList: { _selectedIdsSet: new Set([2]) },
    });
    expect(root.t.get('1')!.selected).toBe(false);
    expect(root.t.get('2')!.selected).toBe(true);
  });
});

describe('TorrentStore — sizes', () => {
  it('remaining falls back to size when sizeWhenDone is 0', () => {
    expect(create({ size: 1000, sizeWhenDone: 0, percentDone: 0.25 }).remaining).toBe(750);
  });

  it('remaining uses sizeWhenDone, the wanted part, when files are skipped', () => {
    expect(create({ size: 1000, sizeWhenDone: 400, percentDone: 0.5 }).remaining).toBe(200);
  });

  it('remaining never goes negative', () => {
    expect(create({ percentDone: 1.0000001 }).remaining).toBe(0);
  });

  it('haveStr plus remaining is the wanted size', () => {
    const t = create({ size: 1000, sizeWhenDone: 400, percentDone: 0.5 });
    expect(t.haveStr).toBe(t.remainingStr);
  });

  it('sizeWhenDoneStr shows the wanted size only when it differs', () => {
    const partial = create({ size: 2000, sizeWhenDone: 1000 });
    const whole = create({ size: 2000, sizeWhenDone: 2000 });
    const unknown = create({ size: 2000, sizeWhenDone: 0 });
    expect(partial.sizeWhenDoneStr).not.toBe(partial.sizeStr);
    expect(whole.sizeWhenDoneStr).toBe(whole.sizeStr);
    expect(unknown.sizeWhenDoneStr).toBe(unknown.sizeStr);
  });
});

describe('TorrentStore — progress truncates, never rounds up to done', () => {
  it.each([
    [0.9999, '99.9%'],
    [0.0005, '0.0%'],
    [0.123456, '12.3%'],
  ])('percentDone %s reads %s', (percentDone, text) => {
    expect(create({ percentDone }).progressStr).toBe(text);
  });

  it('every per-mille step survives the float multiply', () => {
    for (let k = 0; k <= 1000; k++) {
      expect(create({ percentDone: k / 1000 }).progress).toBe(k);
    }
  });
});

describe('TorrentStore — times', () => {
  it.each(['activityDate', 'startDate', 'editDate'])('%s reads a dash when unset', (field) => {
    const t = create({ [field]: 0 });
    expect(t[`${field}Str` as 'activityDateStr']).toBe('-');
  });

  it.each(['activityDate', 'startDate', 'editDate'])('%s is read as seconds', (field) => {
    const t = create({ [field]: 1700000000 });
    expect(t[`${field}Str` as 'activityDateStr']).toBe(
      new Date(1700000000 * 1000).toLocaleString(getLocale())
    );
  });

  it('completedTimeStr is read as seconds', () => {
    expect(create({ completedTime: 1700000000 }).completedTimeStr).toBe(
      new Date(1700000000 * 1000).toLocaleString(getLocale())
    );
  });

  it('etaIdleStr is empty when the daemon has no idle limit', () => {
    expect(create({ etaIdle: -1 }).etaIdleStr).toBe('');
    expect(create().etaIdleStr).toBe('');
  });

  it('etaIdleStr formats a real countdown', () => {
    expect(create({ etaIdle: 90 }).etaIdleStr).not.toBe('');
  });

  it('etaStr shows infinity for the not-available sentinel and ? for unknown', () => {
    expect(create({ eta: -1 }).etaStr).toBe('∞');
    expect(create({ eta: -2 }).etaStr).toBe('?');
  });
});

describe('TorrentStore — remaining views', () => {
  it('isQueuedToCheckFiles / isQueuedToDownload follow statusCode 1 / 3', () => {
    expect(create({ statusCode: 1 }).isQueuedToCheckFiles).toBe(true);
    expect(create({ statusCode: 3 }).isQueuedToDownload).toBe(true);
    expect(create({ statusCode: 4 }).isQueuedToDownload).toBe(false);
  });

  it('stateText says queued-to-seed for status 5 and names an unknown status', () => {
    expect(create({ statusCode: 5 }).stateText).toBe('OV_FL_QUEUED_SEED');
    expect(create({ statusCode: 9 }).stateText).toBe('Unknown (9)');
  });

  it('stateText reports finished for a stopped torrent the daemon calls finished', () => {
    expect(create({ statusCode: 0, percentDone: 0.4, isFinished: true }).stateText).toBe(
      'OV_FL_FINISHED'
    );
  });

  it('hasError is true only for codes 2 and 3', () => {
    expect([0, 1, 2, 3].map((errorCode) => create({ errorCode }).hasError)).toEqual([
      false,
      false,
      true,
      true,
    ]);
  });

  it('a tracker warning with no text reads empty, not "Error"', () => {
    expect(create({ errorCode: 1, errorString: '' }).errorMessage).toBe('');
  });

  it('a seeding torrent offers recheck and stop, not force start', () => {
    expect(create({ statusCode: 6 }).actions).toEqual(['recheck', 'stop']);
  });

  it('a torrent queued to seed or to verify can be force-started', () => {
    expect(create({ statusCode: 5 }).actions).toContain('forcestart');
    expect(create({ statusCode: 1 }).actions).toContain('forcestart');
  });

  it('hash reads a base32 magnet hash too', () => {
    const b32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
    expect(create({ magnetLink: `magnet:?xt=urn:btih:${b32.toLowerCase()}` }).hash).toBe(b32);
  });

  it('hash is null for a magnet link without a btih', () => {
    expect(create({ magnetLink: 'magnet:?dn=x' }).hash).toBeNull();
  });

  it('sharedStr shows 0.00 for the no-ratio sentinel normalised to 0', () => {
    expect(create({ shared: 0 }).sharedStr).toBe('0.00');
  });
});
