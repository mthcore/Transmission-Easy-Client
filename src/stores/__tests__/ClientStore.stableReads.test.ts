import { describe, it, expect, vi, afterEach } from 'vitest';
import type { Instance } from 'mobx-state-tree';
import { types, destroy } from 'mobx-state-tree';
import ClientStore from '../ClientStore';

const syncClientMock = vi.fn(() => Promise.resolve());

const TestRoot = types
  .model('TestRoot', {
    client: types.optional(ClientStore, {}),
  })
  .actions(() => ({
    syncClient: syncClientMock,
  }));

type ITestRoot = Instance<typeof TestRoot>;

function makeTorrent(overrides: Partial<Record<string, unknown>> = {}) {
  return {
    id: 1,
    statusCode: 4,
    errorCode: 0,
    errorString: '',
    name: 'Test',
    size: 1000,
    percentDone: 0.5,
    recheckProgress: 0,
    downloaded: 500,
    uploaded: 250,
    shared: 500,
    uploadSpeed: 0,
    downloadSpeed: 1024,
    eta: 100,
    activePeers: 2,
    peers: 5,
    activeSeeds: 1,
    seeds: 3,
    order: 1,
    addedTime: 1700000000,
    completedTime: 0,
    labels: [],
    bandwidthPriority: 0,
    ...overrides,
  };
}

let root: ITestRoot | null = null;

function createRoot(
  torrents: Record<string, unknown>[] = [],
  clientOverrides: Record<string, unknown> = {}
): ITestRoot {
  const torrentMap: Record<string, Record<string, unknown>> = {};
  for (const t of torrents) torrentMap[String(t.id)] = t;
  root = TestRoot.create({ client: { torrents: torrentMap as never, ...clientOverrides } });
  return root;
}

const sendMessage = () => chrome.runtime.sendMessage as ReturnType<typeof vi.fn>;
const sent = (n = 0) => sendMessage().mock.calls[n][0];

function stubApiResult(result: unknown = {}) {
  sendMessage().mockImplementation((_msg, cb) => cb({ result }));
}

afterEach(() => {
  if (root) {
    destroy(root);
    root = null;
  }
  (chrome.runtime as { lastError: unknown }).lastError = null;
  vi.clearAllMocks();
});

/**
 * Every write is addressed by hash (stableId), because ids are session scoped
 * and the transport replays a request after a 409 (daemon restarted). The
 * reads that feed those writes still go by numeric id: the file list is read
 * for whatever torrent now holds id 1, and its file indexes are then applied
 * by hash to the original torrent.
 */
describe('ClientStore — reads address torrents like writes do', () => {
  it.each(['getTorrentFiles', 'getPeers', 'getTorrentDetails'] as const)(
    '%s sends the hash of a known torrent',
    async (method) => {
      const r = createRoot([makeTorrent({ id: 1, hashString: 'h1' })]);
      stubApiResult([]);

      await r.client.filesSetPriority(1, [0], 1);
      await r.client[method](1);

      expect(sent(0).id).toBe('h1');
      expect(sent(1).id).toBe('h1');
    }
  );
});
