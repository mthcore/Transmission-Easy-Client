import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import ContextMenu from '../ContextMenu';
import type { Folder, IBgForContextMenu } from '../../types';

/**
 * The tree view follows the folder list the user ordered, as the flat view
 * does: a folder named '2024' kept no place of its own when the tree was a
 * plain object, which lists integer-like keys first, and a folder joined with
 * its only child moved to the end.
 */
function createMenu(folders: Folder[]): ContextMenu {
  const bg = {
    bgStore: {
      requireConfig: () => ({
        folders,
        treeViewContextMenu: true,
        putDefaultPathInContextMenu: false,
        selectDownloadCategoryAfterPutTorrentFromContextMenu: false,
        setSelectedLabel: vi.fn(),
      }),
    },
    client: null,
    whenReady: vi.fn().mockResolvedValue(undefined),
    torrentErrorNotify: vi.fn(),
  } satisfies IBgForContextMenu;
  return new ContextMenu(bg);
}

const titles = (): string[] =>
  (chrome.contextMenus.create as unknown as ReturnType<typeof vi.fn>).mock.calls
    .map(([details]) => details as chrome.contextMenus.CreateProperties)
    .filter((details) => JSON.parse(String(details.id)).type === 'folder')
    .map((details) => String(details.title));

describe('ContextMenu tree view — folders named by a number', () => {
  beforeEach(() => {
    const create = chrome.contextMenus.create as unknown as ReturnType<typeof vi.fn>;
    create.mockReset();
    create.mockImplementation((_details: unknown, callback?: () => void) => callback?.());
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it('keeps the order of the folder list', async () => {
    const folders = ['/data/Movies', '/data/Series', '/data/2024'].map((path) => ({ path }));
    await createMenu(folders).createFolderMenu('ROOT');
    expect(titles()).toEqual(['Movies', 'Series', '2024']);
  });

  it('keeps the place of a folder joined with its only child', async () => {
    const folders = ['/a/x', '/b/y', '/b/z'].map((path) => ({ path }));
    await createMenu(folders).createFolderMenu('ROOT');
    expect(titles()).toEqual(['/a/x', 'y', 'z']);
  });
});
