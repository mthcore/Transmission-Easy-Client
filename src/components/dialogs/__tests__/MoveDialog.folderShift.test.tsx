import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, cleanup, fireEvent, act } from '@testing-library/react';
import ConfigStore from '../../../stores/ConfigStore';

const showError = vi.hoisted(() => vi.fn());
vi.mock('../../../tools/showError', () => ({ default: showError }));

const store = vi.hoisted(() => ({ config: undefined as unknown, client: undefined as unknown }));
vi.mock('../../../hooks/useRootStore', () => ({ default: () => store }));

import MoveDialog from '../MoveDialog';

/**
 * The configured folders follow the storage live (ConfigStore applies every
 * chrome.storage change), so the options page in another tab can change the
 * list while this dialog is open. The select held a folder by its index and
 * the submit looked that index up in the live list: once the folder the user
 * picked was removed, the same index named another folder, and the data was
 * moved there. It now holds the folder by its path.
 */

afterEach(cleanup);

const FILMS = { name: 'Films', path: '/mnt/films' };
const SERIES = { name: 'Series', path: '/mnt/series' };

let client: { torrentSetLocation: ReturnType<typeof vi.fn>; settings: { downloadDir: string } };
const dialogStore = { close: vi.fn(), directory: '/current/place', torrentIds: [4] };

beforeEach(() => {
  showError.mockClear();
  client = {
    torrentSetLocation: vi.fn().mockResolvedValue(undefined),
    settings: { downloadDir: '/var/downloads' },
  };
  store.client = client;
});

describe('MoveDialog — the folder list changes while it is open', () => {
  it('never moves into a folder other than the one that was picked', () => {
    const config = ConfigStore.create({ folders: [FILMS, SERIES] });
    store.config = config;
    render(<MoveDialog dialogStore={dialogStore as never} />);
    const select = document.querySelector('select[name="directory"]') as HTMLSelectElement;
    fireEvent.change(select, { target: { value: `path:${FILMS.path}` } });
    expect(select.selectedOptions[0].textContent).toBe('Films');

    // Films is removed from the options page: the storage change lands here
    act(() => config.setKeyValue({ folders: [SERIES] }));
    fireEvent.submit(document.querySelector('form') as HTMLFormElement);

    expect(client.torrentSetLocation).not.toHaveBeenCalledWith(expect.anything(), SERIES.path);
  });
});
