import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, cleanup, fireEvent } from '@testing-library/react';

const showError = vi.hoisted(() => vi.fn());
vi.mock('../../../tools/showError', () => ({ default: showError }));

const store = vi.hoisted(() => ({
  config: { folders: [] as { name: string; path: string }[] },
  client: undefined as unknown,
}));

type Client = {
  sendFiles: ReturnType<typeof vi.fn>;
  settings?: { features: { addLabels: boolean; sequentialDownload: boolean } };
  knownDirectories?: string[];
};
vi.mock('../../../hooks/useRootStore', () => ({ default: () => store }));

import PutUrlDialog from '../PutUrlDialog';

/**
 * Adding a torrent by URL. The field is marked `required`, which is exactly the
 * trap: whitespace counts as a value to the browser, so a line of spaces passed
 * validation, reached the trim, and left the handler with nothing to send — the
 * OK button simply appeared dead.
 */

afterEach(cleanup);

let client: Client;
let dialogStore: { close: ReturnType<typeof vi.fn> };

beforeEach(() => {
  showError.mockClear();
  client = {
    sendFiles: vi.fn().mockResolvedValue(undefined),
    settings: { features: { addLabels: true, sequentialDownload: true } },
  };
  store.client = client;
  store.config = { folders: [] };
  dialogStore = { close: vi.fn() };
});

function open() {
  render(<PutUrlDialog dialogStore={dialogStore as never} />);
}

const field = () => document.querySelector('input[name="url"]') as HTMLInputElement;
const form = () => document.querySelector('form') as HTMLFormElement;
const submit = () => fireEvent.submit(form());
const type = (value: string) => fireEvent.change(field(), { target: { value } });

describe('PutUrlDialog — sending a URL', () => {
  it('sends what was typed', () => {
    open();
    type('https://example.org/ubuntu.torrent');
    submit();

    expect(client.sendFiles).toHaveBeenCalledWith(
      ['https://example.org/ubuntu.torrent'],
      undefined,
      undefined
    );
  });

  it('trims a URL pasted with surrounding spaces', () => {
    open();
    type('  magnet:?xt=urn:btih:abc  ');
    submit();

    expect(client.sendFiles).toHaveBeenCalledWith(
      ['magnet:?xt=urn:btih:abc'],
      undefined,
      undefined
    );
  });

  it('sends one URL, as a list', () => {
    // sendFiles takes a list because the drop path can carry several; this
    // path always carries exactly one.
    open();
    type('https://example.org/a.torrent');
    submit();

    expect(client.sendFiles.mock.calls[0][0]).toHaveLength(1);
  });

  it('sends each of several magnets pasted at once', () => {
    // The field is one line: the browser joins the pasted lines with a space
    const one = `magnet:?xt=urn:btih:${'a'.repeat(40)}`;
    const two = `magnet:?xt=urn:btih:${'b'.repeat(40)}`;
    open();
    type(`${one} ${two}`);
    submit();

    expect(client.sendFiles.mock.calls[0][0]).toEqual([one, two]);
  });

  it('closes once the request is on its way', () => {
    open();
    type('https://example.org/a.torrent');
    submit();

    expect(dialogStore.close).toHaveBeenCalled();
  });

  it('reports a refusal from the daemon', async () => {
    client.sendFiles.mockRejectedValueOnce(new Error('could not fetch'));
    open();
    type('https://example.org/a.torrent');
    submit();
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(showError).toHaveBeenCalled();
  });

  it('does not notify again a failed add the background already notified', async () => {
    client.sendFiles.mockRejectedValueOnce(
      Object.assign(new Error('invalid torrent'), { code: 'TORRENT_ADD_FAILED' })
    );
    open();
    type('https://example.org/a.torrent');
    submit();
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(showError).not.toHaveBeenCalled();
  });
});

describe('PutUrlDialog — refusing an empty URL', () => {
  it('sends nothing for a line of spaces, which `required` accepts', () => {
    open();
    const reportValidity = vi.spyOn(form(), 'reportValidity').mockReturnValue(false);
    type('   ');
    submit();

    expect(client.sendFiles).not.toHaveBeenCalled();
    expect(reportValidity).toHaveBeenCalled();
  });

  it('clears the field so the browser can say why', () => {
    // A silent return left the spaces in place, so the validation bubble had
    // nothing to complain about and the button looked dead.
    open();
    vi.spyOn(form(), 'reportValidity').mockReturnValue(false);
    type('   ');
    submit();

    expect(field().value).toBe('');
  });

  it('stays open so the user can correct it', () => {
    open();
    vi.spyOn(form(), 'reportValidity').mockReturnValue(false);
    type('   ');
    submit();

    expect(dialogStore.close).not.toHaveBeenCalled();
  });
});

describe('PutUrlDialog — choosing a folder', () => {
  beforeEach(() => {
    store.config = {
      folders: [
        { name: 'Films', path: '/mnt/films' },
        { name: 'Séries', path: '/mnt/series' },
      ],
    };
  });

  it('sends to the chosen folder’s path', () => {
    open();
    type('https://example.org/a.torrent');
    fireEvent.change(document.querySelector('select[name="directory"]') as HTMLSelectElement, {
      target: { value: 'path:/mnt/films' },
    });
    submit();

    expect(client.sendFiles).toHaveBeenCalledWith(expect.any(Array), '/mnt/films', undefined);
  });

  it('lets the daemon decide when the default entry is kept', () => {
    open();
    type('https://example.org/a.torrent');
    submit();

    expect(client.sendFiles).toHaveBeenCalledWith(expect.any(Array), undefined, undefined);
  });

  it('offers no folder select at all when none are configured', () => {
    store.config = { folders: [] };
    open();

    expect(document.querySelector('select[name="directory"]')).toBeNull();
  });
});

describe('PutUrlDialog — add options', () => {
  const select = (name: string, value: string) =>
    fireEvent.change(document.querySelector(`select[name="${name}"]`) as HTMLSelectElement, {
      target: { value },
    });
  const options = () => client.sendFiles.mock.calls[0][2];

  it('sends no option when nothing was changed, leaving the daemon its defaults', () => {
    open();
    type('https://example.org/a.torrent');
    submit();

    expect(options()).toBeUndefined();
  });

  it('starts the torrent paused when asked to', () => {
    open();
    type('https://example.org/a.torrent');
    select('startMode', 'paused');
    submit();

    expect(options()).toEqual({ paused: true });
  });

  it('starts it right away even if the daemon would not', () => {
    open();
    type('https://example.org/a.torrent');
    select('startMode', 'start');
    submit();

    expect(options()).toEqual({ paused: false });
  });

  it('sends a high or low priority, but not the normal one the daemon applies anyway', () => {
    open();
    type('https://example.org/a.torrent');
    select('bandwidthPriority', '-1');
    submit();
    expect(options()).toEqual({ bandwidthPriority: -1 });

    cleanup();
    client.sendFiles.mockClear();
    open();
    type('https://example.org/a.torrent');
    select('bandwidthPriority', '0');
    submit();
    expect(options()).toBeUndefined();
  });

  it('sends the labels typed, split and deduplicated', () => {
    open();
    type('https://example.org/a.torrent');
    fireEvent.change(document.querySelector('input[name="labels"]') as HTMLInputElement, {
      target: { value: 'films, 4k, films,' },
    });
    submit();

    expect(options()).toEqual({ labels: ['films', '4k'] });
  });

  it.each([
    ['yes', true],
    ['no', false],
  ])('sends the download order chosen: %s', (value, sequentialDownload) => {
    open();
    type('https://example.org/a.torrent');
    const select = document.querySelector('select[name="sequentialDownload"]')!;
    fireEvent.change(select, { target: { value } });
    submit();

    expect(client.sendFiles.mock.calls[0][2]).toEqual({ sequentialDownload });
  });

  it('offers no download order to a daemon older than 4.1', () => {
    client.settings = { features: { addLabels: true, sequentialDownload: false } };
    open();

    expect(document.querySelector('select[name="sequentialDownload"]')).toBeNull();
  });

  it('offers no label field to a daemon whose torrent-add does not take labels', () => {
    client.settings = { features: { addLabels: false, sequentialDownload: true } };
    open();

    expect(document.querySelector('input[name="labels"]')).toBeNull();
  });
});

describe('PutUrlDialog — destinations torrents already use', () => {
  it('sends to a destination another torrent uses', () => {
    client.knownDirectories = ['/mnt/archive'];
    open();
    type('https://example.org/a.torrent');
    fireEvent.change(document.querySelector('select[name="directory"]') as HTMLSelectElement, {
      target: { value: 'path:/mnt/archive' },
    });
    submit();

    expect(client.sendFiles).toHaveBeenCalledWith(expect.any(Array), '/mnt/archive', undefined);
  });
});
