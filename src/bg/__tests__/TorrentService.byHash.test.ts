import { describe, expect, it, vi } from 'vitest';
import TorrentService from '../TorrentService';

const HASH = 'a'.repeat(40);

/** The popup asks by hash, and a daemon sends only the fields it was asked for */
function createService() {
  const torrent: Record<string, unknown> = {
    id: 7,
    hashString: HASH,
    comment: 'found',
    trackerStats: [],
    peers: [{ address: '192.0.2.1', clientName: 'x', progress: 1, flagStr: 'D' }],
  };
  const sendAction = vi.fn(
    async ({
      arguments: { fields, ids },
    }: {
      arguments: { fields: string[]; ids: unknown[] };
    }) => ({
      result: 'success',
      arguments: {
        torrents: [torrent]
          .filter((item) => ids.includes(item.id) || ids.includes(item.hashString))
          .map((item) =>
            Object.fromEntries(Object.entries(item).filter(([key]) => fields.includes(key)))
          ),
      },
    })
  );
  return new TorrentService({
    transport: { sendAction, rpcVersion: 18 } as never,
    clientStore: {} as never,
    notifier: {} as never,
    getShowNotifications: () => false,
  } as never);
}

describe.each([
  ['its hash', HASH],
  ['its id', 7],
])('a torrent asked by %s', (_, key) => {
  it('gives its details', async () => {
    await expect(createService().getTorrentDetails(key)).resolves.toMatchObject({
      comment: 'found',
    });
  });

  it('gives its peers', async () => {
    await expect(createService().getPeers(key)).resolves.toHaveLength(1);
  });
});

describe('a torrent the server no longer has', () => {
  it('has no details and no peers', async () => {
    const service = createService();
    await expect(service.getTorrentDetails('b'.repeat(40))).rejects.toThrow('not found');
    await expect(service.getPeers('b'.repeat(40))).resolves.toEqual([]);
  });
});
