import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, cleanup, fireEvent, act } from '@testing-library/react';

const showError = vi.hoisted(() => vi.fn());
vi.mock('../../../tools/showError', () => ({ default: showError }));

const store = vi.hoisted(() => ({ client: undefined as unknown, fileList: undefined as unknown }));
vi.mock('../../../hooks/useRootStore', () => ({ default: () => store }));

import RenameDialog from '../RenameDialog';

/**
 * torrent-rename-path takes ONE torrent, the path of what is renamed relative
 * to the torrent's root (the torrent's own name for the torrent itself), and
 * the new last component only.
 */

afterEach(cleanup);

let client: { rename: ReturnType<typeof vi.fn>; torrents: Map<number, { hashString: string }> };
let fetchFiles: ReturnType<typeof vi.fn>;

beforeEach(() => {
  showError.mockClear();
  client = {
    rename: vi.fn().mockResolvedValue(undefined),
    torrents: new Map([[3, { hashString: 'h3' }]]),
  };
  fetchFiles = vi.fn();
  store.client = client;
  store.fileList = { fetchFiles };
});

function open(path: string) {
  const parts = path.split('/');
  const dialogStore = { close: vi.fn(), path, name: parts[parts.length - 1], torrentIds: [3] };
  render(<RenameDialog dialogStore={dialogStore} />);
  return dialogStore;
}

const field = () => document.querySelector('input[name="name"]') as HTMLInputElement;
const rename = (value: string) => {
  fireEvent.change(field(), { target: { value } });
  fireEvent.submit(document.querySelector('form') as HTMLFormElement);
};

describe('RenameDialog — what is sent', () => {
  it('renames the torrent itself by its name, as its root path', () => {
    open('ubuntu.iso');
    rename('ubuntu-24.iso');
    expect(client.rename).toHaveBeenCalledWith(['h3'], 'ubuntu.iso', 'ubuntu-24.iso');
  });

  it('renames a file deep in the torrent by its full path, sending the new name only', () => {
    open('pack/season 1/ep01.mkv');
    expect(field().value).toBe('ep01.mkv');
    rename('ep01-fr.mkv');
    expect(client.rename).toHaveBeenCalledWith(['h3'], 'pack/season 1/ep01.mkv', 'ep01-fr.mkv');
  });

  it('keeps a backslash as part of the name', () => {
    open('pack/a\\b.txt');
    expect(field().value).toBe('a\\b.txt');
  });

  it('addresses the torrent by its hash captured at open', () => {
    open('ubuntu.iso');
    client.torrents = new Map([[3, { hashString: 'other' }]]);
    rename('x.iso');
    expect(client.rename.mock.calls[0][0]).toEqual(['h3']);
  });
});

describe('RenameDialog — after sending', () => {
  it('reads the files again once the daemon renamed', async () => {
    open('pack/ep01.mkv');
    await act(async () => rename('ep02.mkv'));
    expect(fetchFiles).toHaveBeenCalledTimes(1);
  });

  it('reports a refusal, and does not read the files again', async () => {
    client.rename.mockRejectedValueOnce(new Error('Invalid argument'));
    open('pack/ep01.mkv');
    await act(async () => rename('ep02.mkv'));
    expect(showError).toHaveBeenCalledTimes(1);
    expect(fetchFiles).not.toHaveBeenCalled();
  });

  it('closes once the request is on its way', () => {
    const dialogStore = open('pack/ep01.mkv');
    rename('ep02.mkv');
    expect(dialogStore.close).toHaveBeenCalledTimes(1);
  });
});
