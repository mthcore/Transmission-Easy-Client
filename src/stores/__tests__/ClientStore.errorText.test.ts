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

afterEach(() => {
  if (root) {
    destroy(root);
    root = null;
  }
  (chrome.runtime as { lastError: unknown }).lastError = null;
  vi.clearAllMocks();
});

/**
 * callApi rejects with chrome.runtime.lastError as is when the background
 * cannot be reached (service worker restarting, extension updated). That
 * object is a plain { message } with no `name`, so exceptionLog builds
 * "undefined: <message>" and the footer shows it.
 */
describe('ClientStore — the error message for an unreachable background', () => {
  it('does not start with "undefined:"', async () => {
    const r = createRoot();
    sendMessage().mockImplementation((_m, cb) => {
      (chrome.runtime as { lastError: unknown }).lastError = {
        message: 'Could not establish connection. Receiving end does not exist.',
      };
      cb(undefined);
    });

    await expect(r.client.reannounce([1])).rejects.toBeTruthy();

    expect(r.client.lastErrorMessage).not.toMatch(/^undefined/);
    expect(r.client.lastErrorMessage).toContain('Could not establish connection');
  });
});
