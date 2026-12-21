import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render } from '@testing-library/react';

vi.mock('../../../tools/showError', () => ({ default: vi.fn() }));

const client = vi.hoisted(() => ({
  sendFiles: vi.fn().mockResolvedValue(undefined),
  settings: { features: { addLabels: false, sequentialDownload: false } },
}));
vi.mock('../../../hooks/useRootStore', () => ({
  default: () => ({ config: { folders: [] }, client }),
}));

import PutUrlDialog from '../PutUrlDialog';

const HASH = '0123456789ABCDEF0123456789ABCDEF01234567';

afterEach(cleanup);

/**
 * The dialog reads the field with findTorrentLinksInText, but uses what it
 * found only when it found more than one. A line copied from a torrent page,
 * 'Info hash: 0123…', is recognised as one hash and then sent as typed:
 * sendFiles takes a hash only when it is the whole text, so the add fails
 * with "unexpected error".
 */
describe('PutUrlDialog — a hash copied with its label', () => {
  it('sends the torrent the hash names', () => {
    render(<PutUrlDialog dialogStore={{ close: vi.fn() } as never} />);
    const field = document.querySelector('input[name="url"]') as HTMLInputElement;
    fireEvent.change(field, { target: { value: `Info hash: ${HASH}` } });
    fireEvent.submit(document.querySelector('form') as HTMLFormElement);

    expect(client.sendFiles).toHaveBeenCalledWith(
      [`magnet:?xt=urn:btih:${HASH.toLowerCase()}`],
      undefined,
      undefined
    );
  });
});
