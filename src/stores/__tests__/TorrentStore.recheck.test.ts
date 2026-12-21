import { describe, it, expect } from 'vitest';
import TorrentStore from '../TorrentStore';

function create(overrides: Record<string, unknown>) {
  return TorrentStore.create({
    id: 1,
    statusCode: 2,
    errorCode: 0,
    errorString: '',
    name: 'T',
    size: 1,
    percentDone: 1,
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
  } as never);
}

/**
 * progress truncates so an unfinished torrent never reads as done, but the
 * verify text rounds: a recheck at 99.96% reads "100.0%" in the status column
 * while the progress bar beside it says 99.9%.
 */
describe('TorrentStore — verify progress text', () => {
  it('does not read 100.0% before the check is over', () => {
    const t = create({ recheckProgress: 0.9996 });
    expect(t.progressStr).toBe('99.9%');
    expect(t.recheckProgressStr).not.toBe('100.0%');
  });
});
