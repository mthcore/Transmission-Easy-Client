import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent, act, within, waitFor } from '@testing-library/react';

const callApi = vi.hoisted(() => vi.fn());
vi.mock('../../../tools/callApi', () => ({ default: callApi }));

import RootStoreCtx from '../../../tools/rootStoreCtx';
import SettingsPage from '../SettingsPage';
import { loadLanguage } from '../../../tools/i18n';
import fakeStore from '../settings/__tests__/fakeStore';

/**
 * The settings page whole: every field edits one draft, and one bar saves it.
 * The i18n mock returns the keys, so that is what the queries look for.
 */

let confirmSpy: ReturnType<typeof vi.spyOn>;
/** Answers to the background calls the page makes by itself */
let api: Record<string, () => Promise<unknown>>;

beforeEach(() => {
  api = {
    updateSettings: () => Promise.resolve(),
    getSeedTimeTrackers: () => Promise.resolve(['tracker.example.net']),
    previewSeedTimeRule: () => Promise.resolve(0),
  };
  callApi.mockReset().mockImplementation(({ action }) => api[action]?.() ?? Promise.resolve());
  confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(true);
});

afterEach(() => {
  cleanup();
  confirmSpy.mockRestore();
  document.documentElement.removeAttribute('data-theme');
});

async function draw(path = '/', overrides?: Parameters<typeof fakeStore>[0]) {
  const store = fakeStore(overrides);
  window.location.hash = `#${path}`;
  await act(async () => {
    render(
      <RootStoreCtx.Provider value={store.rootStore}>
        <SettingsPage />
      </RootStoreCtx.Provider>
    );
  });
  return store;
}

const click = (element: Element) =>
  act(async () => {
    fireEvent.click(element);
    const href = element.getAttribute('href');
    if (!href?.startsWith('#') || href === window.location.hash) return;
    // A link is followed after the click, and the page is told after that
    await vi.waitFor(() => expect(window.location.hash).toBe(href));
    await new Promise((resolve) => setTimeout(resolve));
  });
const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const submit = (label: string) =>
  act(async () => void fireEvent.submit(screen.getByLabelText(label).closest('form')!));
const button = (name: string) => screen.getByRole('button', { name });
const toggle = (name: string) => screen.getByRole('switch', { name });
const bar = () => document.querySelector('.save-bar');
const title = () => screen.getByRole('heading', { level: 1 }).textContent;
const save = () => click(button('save'));

describe('settings page — the pages', () => {
  it.each([
    ['/', 'navConnection'],
    ['/main', 'navDisplay'],
    ['/notify', 'navNotifications'],
    ['/ctx', 'optCtx'],
    ['/downloads', 'navDownloads'],
    ['/seeding', 'optSeeding'],
    ['/network', 'networkSettings'],
    ['/speed', 'navSpeed'],
    ['/scripts', 'scriptSettings'],
    ['/backup', 'backup'],
    ['/diagnostic', 'optDiagnostic'],
  ])('%s opens %s, and marks it in the menu', async (path, name) => {
    await draw(path);

    expect(title()).toBe(name);
    expect(screen.getByRole('link', { current: 'page' })).toHaveTextContent(name);
    expect(document.querySelector('.panel')).not.toBeNull();
  });

  it('names every field, switch and button', async () => {
    for (const path of ['/', '/main', '/notify', '/ctx', '/downloads', '/seeding', '/network']) {
      await draw(path);
      for (const role of ['textbox', 'switch', 'button', 'radio'] as const) {
        screen.queryAllByRole(role).forEach((element) => expect(element).toHaveAccessibleName());
      }
      cleanup();
    }
  });

  it('leads the address of the old server page to its settings', async () => {
    await draw('/server');
    expect(title()).toBe('navDownloads');
  });

  it('sends an unknown address back to the connection', async () => {
    await draw('/somethingRemoved');
    expect(title()).toBe('navConnection');
  });

  it('shows no bar while there is nothing to save', async () => {
    await draw();
    expect(bar()).toBeNull();
  });
});

describe('settings page — one save for every page', () => {
  it('keeps the edits of one page while another is open, and counts them', async () => {
    const { setOptions, sent } = await draw('/main');
    await click(toggle('showFreeSpace'));
    await click(screen.getByRole('link', { name: 'networkSettings' }));
    await click(toggle('dhtEnabled'));
    await click(toggle('pexEnabled'));

    expect(screen.getByRole('link', { name: 'navDisplay 1' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'networkSettings 2' })).toBeInTheDocument();
    expect(setOptions).not.toHaveBeenCalled();

    await save();

    expect(setOptions).toHaveBeenCalledExactlyOnceWith({ showFreeSpace: false });
    expect(sent).toEqual([
      ['dhtEnabled', false],
      ['pexEnabled', false],
    ]);
    expect(bar()).toHaveTextContent('settingsSaved');
  });

  it('puts everything back on cancel', async () => {
    const { setOptions } = await draw('/main');
    await click(toggle('showFreeSpace'));
    await click(button('DLG_BTN_CANCEL'));

    expect(toggle('showFreeSpace')).toBeChecked();
    expect(bar()).toBeNull();
    expect(setOptions).not.toHaveBeenCalled();
  });

  it('saves on Enter from a field', async () => {
    const { setOptions } = await draw();
    type('guiPath', '/web');
    await act(
      async () => void fireEvent.keyDown(screen.getByLabelText('guiPath'), { key: 'Enter' })
    );

    expect(setOptions).toHaveBeenCalledWith({ webPathname: '/web' });
  });

  it('says what is wrong beside the field, and will not save it', async () => {
    await draw('/downloads');
    type('downloadQueueSize', '0');

    expect(screen.getByRole('alert')).toHaveTextContent('numberRange');
    expect(screen.getByLabelText('downloadQueueSize')).toBeInvalid();
    expect(button('save')).toBeDisabled();
  });

  it('shows why a save failed and leaves the edit in place', async () => {
    const { client } = await draw('/network');
    client.setDhtEnabled.mockRejectedValueOnce(new Error('denied'));
    await click(toggle('dhtEnabled'));
    await save();

    expect(bar()).toHaveTextContent('Error: denied');
    expect(toggle('dhtEnabled')).not.toBeChecked();
  });

  it('asks before the tab closes on unsaved edits only', async () => {
    await draw('/main');
    const close = () => {
      const event = new Event('beforeunload', { cancelable: true });
      window.dispatchEvent(event);
      return event.defaultPrevented;
    };
    expect(close()).toBe(false);
    await click(toggle('showFreeSpace'));
    expect(close()).toBe(true);
  });

  it('shows a theme before it is saved, and takes it back on cancel', async () => {
    await draw('/main');
    await click(screen.getByRole('radio', { name: 'themeDark' }));
    expect(document.documentElement.dataset.theme).toBe('dark');

    await click(button('DLG_BTN_CANCEL'));
    expect(document.documentElement.dataset.theme).toBeUndefined();
  });
});

describe('settings page — the connection', () => {
  it('warns about a password sent in clear, and only then', async () => {
    await draw();
    expect(screen.queryByText('warningBasicAuthNoSsl')).toBeNull();

    await click(toggle('useSSL'));
    expect(screen.getByText('warningBasicAuthNoSsl')).toBeInTheDocument();

    await click(toggle('requireAuthentication'));
    expect(screen.queryByText('warningBasicAuthNoSsl')).toBeNull();
    // Nobody to ask them for
    expect(screen.queryByLabelText('DLG_SETTINGS_4_CONN_18')).toBeNull();
  });

  it('spreads a pasted address over the fields when leaving it', async () => {
    await draw();
    type('PRS_COL_IP', 'http://other.host:8080');
    fireEvent.blur(screen.getByLabelText('PRS_COL_IP'));

    expect(screen.getByLabelText('PRS_COL_IP')).toHaveValue('other.host');
    expect(screen.getByLabelText('PRS_COL_PORT')).toHaveValue('8080');
    expect(toggle('useSSL')).not.toBeChecked();
  });

  it('takes the port and path of a whole address from a reverse proxy', async () => {
    // The port of the scheme is not in the text; 9091 was kept and failed
    await draw();
    type('PRS_COL_IP', 'https://nas.example.com/transmission/rpc');
    fireEvent.blur(screen.getByLabelText('PRS_COL_IP'));

    expect(screen.getByLabelText('PRS_COL_IP')).toHaveValue('nas.example.com');
    expect(screen.getByLabelText('PRS_COL_PORT')).toHaveValue('443');
    expect(screen.getByLabelText('rpcPath')).toHaveValue('/transmission/rpc');
    expect(toggle('useSSL')).toBeChecked();
  });

  it('shows the password on demand', async () => {
    await draw();
    expect(screen.getByLabelText('DLG_SETTINGS_4_CONN_18')).toHaveAttribute('type', 'password');
    await click(button('showPassword'));
    expect(screen.getByLabelText('DLG_SETTINGS_4_CONN_18')).toHaveAttribute('type', 'text');
  });

  it('can be checked again as it is when the page was opened to fix it', async () => {
    api.updateSettings = () => Promise.reject(new Error('Failed to fetch'));
    await draw('/#redirect');
    expect(button('save')).toBeEnabled();
    await save();

    expect(bar()).toHaveTextContent('Failed to fetch');
    expect(button('save')).toBeEnabled();
  });
});

describe('settings page — while the server is away', () => {
  it('offers a retry, and shows the settings once it answers', async () => {
    const { client } = await draw('/main');
    cleanup();
    client.updateSettings.mockClear();
    const store = fakeStore({ settings: null });
    store.client.updateSettings.mockRejectedValue(new Error('down'));
    window.location.hash = '#/network';
    await act(async () => {
      render(
        <RootStoreCtx.Provider value={store.rootStore}>
          <SettingsPage />
        </RootStoreCtx.Provider>
      );
    });
    expect(screen.getByRole('alert')).toHaveTextContent('checkSettings');
    expect(document.querySelector('.panel')).toBeNull();

    await click(button('errorRetry'));
    expect(store.client.updateSettings).toHaveBeenCalledTimes(2);
  });

  it('asks again once the connection was corrected', async () => {
    const { client } = await draw();
    client.updateSettings.mockClear();
    type('PRS_COL_PORT', '9092');
    await save();

    expect(client.updateSettings).toHaveBeenCalledTimes(1);
  });

  it('keeps the rules by tracker in reach: they are not the server’s', async () => {
    await draw('/seeding', { settings: null });
    expect(screen.getByText('seedTimeTitle')).toBeInTheDocument();
    expect(screen.queryByText('panelLimits')).toBeNull();
  });

  it('hides what an older daemon cannot do', async () => {
    const features = {
      defaultTrackers: false,
      scriptTorrentAdded: false,
      groups: false,
      sequentialDownload: false,
      portTestIpProtocol: false,
      preferredTransports: false,
    };
    const { client } = await draw('/speed', { settings: { features } });
    expect(screen.queryByText('bandwidthGroups')).toBeNull();
    expect(client.getGroups).not.toHaveBeenCalled();

    await click(screen.getByRole('link', { name: 'scriptSettings' }));
    expect(screen.getAllByRole('switch')).toHaveLength(1);
    await click(screen.getByRole('link', { name: 'navDownloads' }));
    expect(screen.queryByText('defaultTrackers')).toBeNull();
    expect(screen.queryByText('sequentialDownload')).toBeNull();
    await click(screen.getByRole('link', { name: 'networkSettings' }));
    expect(toggle('utpEnabled')).toBeInTheDocument();
    expect(screen.queryByText('preferredTransports')).toBeNull();
  });
});

describe('settings page — the server tools', () => {
  it('tests the saved port, not the one being typed', async () => {
    const { client } = await draw('/network');
    await click(button('portTest'));
    expect(client.portTest.mock.calls).toEqual([['ipv4'], ['ipv6']]);
    expect(screen.getByText(/^IPv4: ✓ portOpen/)).toBeInTheDocument();
    expect(screen.getByText(/^IPv6: ✓ portOpen/)).toBeInTheDocument();

    type('peerPort', '6000');
    expect(button('portTest')).toBeDisabled();
    expect(screen.queryByText(/portOpen/)).toBeNull();
  });

  it('does not call a failed test a closed port', async () => {
    const { client } = await draw('/network');
    client.portTest.mockRejectedValue(new Error('timeout'));
    await click(button('portTest'));

    expect(screen.getByText('Error: timeout')).toBeInTheDocument();
    expect(screen.queryByText(/portClosed/)).toBeNull();
  });

  it('tells the protocol that failed from the one that answered', async () => {
    const { client } = await draw('/network');
    client.portTest.mockImplementation((ip?: string) =>
      ip === 'ipv4' ? Promise.resolve(false) : Promise.reject(new Error('no route'))
    );
    await click(button('portTest'));

    expect(screen.getByText('IPv4: ✗ portClosed')).toHaveClass('bad');
    const skipped = screen.getByText('IPv6: portNotTested');
    expect(skipped).not.toHaveClass('bad');
    expect(skipped).toHaveAttribute('title', 'Error: no route');
  });

  it('tests once on a daemon that cannot choose the protocol', async () => {
    const features = {
      defaultTrackers: true,
      scriptTorrentAdded: true,
      groups: true,
      sequentialDownload: false,
      portTestIpProtocol: false,
      preferredTransports: false,
    };
    const { client } = await draw('/network', { settings: { features } });
    await click(button('portTest'));

    expect(client.portTest.mock.calls).toEqual([[undefined]]);
    expect(screen.getByText('✓ portOpen')).toBeInTheDocument();
  });

  it('orders uTP and TCP instead of the switch the daemon deprecated', async () => {
    const { sent } = await draw('/network');
    expect(screen.queryByText('utpEnabled')).toBeNull();
    expect(screen.getByRole('radio', { name: 'transportUtpFirst' })).toBeChecked();
    await click(screen.getByRole('radio', { name: 'transportTcpFirst' }));
    await save();

    expect(sent).toEqual([['preferredTransports', 'tcp,utp']]);
  });

  it('picks a new port at each start of the server', async () => {
    const { sent } = await draw('/network');
    await click(toggle('peerPortRandomOnStart'));
    await save();

    expect(sent).toEqual([['peerPortRandomOnStart', true]]);
  });

  it('sets the download order of new torrents', async () => {
    const { sent } = await draw('/downloads');
    await click(toggle('sequentialDownload'));
    await save();

    expect(sent).toEqual([['sequentialDownloadDefault', true]]);
  });

  it('updates the blocklist and shows how many rules it holds', async () => {
    const { client } = await draw('/network');
    expect(screen.getByText('blocklistRules: 12')).toBeInTheDocument();
    await click(button('update'));
    expect(client.blocklistUpdate).toHaveBeenCalled();
  });

  it('edits the days as the bits the daemon keeps', async () => {
    const { sent } = await draw('/speed');
    await click(screen.getByRole('checkbox', { name: 'daySunday' }));
    await click(screen.getByRole('checkbox', { name: 'dayMonday' }));
    type('altSpeedTimeBegin', '08:30');
    await save();

    expect(sent).toEqual([
      ['altSpeedTimeBegin', 510],
      ['altSpeedTimeDay', 61],
    ]);
  });

  it('edits a bandwidth group in place and adds one', async () => {
    const { client } = await draw('/speed');
    const slow = within(screen.getByRole('group', { name: 'slow' }));
    fireEvent.change(slow.getByLabelText(/DT_UPLOAD_LIMIT/), { target: { value: '70' } });
    type('bandwidthGroup', ' fast ');
    await submit('bandwidthGroup');
    await save();

    expect(client.setSessionGroup.mock.calls.map(([name]) => name)).toEqual(['slow', 'fast']);
    expect(client.setSessionGroup.mock.calls[0][1]).toMatchObject({
      speedLimitUp: 70,
      speedLimitUpEnabled: true,
    });
  });

  it('refuses a second group with the same name', async () => {
    await draw('/speed');
    type('bandwidthGroup', 'slow');
    await submit('bandwidthGroup');
    expect(screen.getByRole('alert')).toHaveTextContent('groupDuplicate');
  });

  it('says why the groups could not be read', async () => {
    const store = fakeStore();
    store.client.getGroups.mockRejectedValue(new Error('denied'));
    window.location.hash = '#/speed';
    await act(async () => {
      render(
        <RootStoreCtx.Provider value={store.rootStore}>
          <SettingsPage />
        </RootStoreCtx.Provider>
      );
    });
    expect(screen.getByText('Error: denied')).toBeInTheDocument();
  });
});

describe('settings page — the folders', () => {
  it('adds, moves and removes them', async () => {
    const { setOptions } = await draw('/ctx');
    type('folderPath', '/data/games/');
    type('shortName', ' Games ');
    await submit('folderPath');
    await click(button('up: /data/games'));
    await click(screen.getAllByRole('button', { name: 'removeItem' })[0]);
    await save();

    expect(setOptions).toHaveBeenCalledWith({
      folders: [
        { name: 'Games', path: '/data/games' },
        { name: '', path: '/data/series' },
      ],
    });
    expect(screen.getByLabelText('folderPath')).toHaveValue('');
  });

  it('refuses one that is already there, until it is edited', async () => {
    await draw('/ctx');
    type('folderPath', '/data/films/');
    await submit('folderPath');
    expect(screen.getByRole('alert')).toHaveTextContent('folderAlreadyExists');

    type('folderPath', '/data/films2');
    expect(screen.queryByRole('alert')).toBeNull();
  });
});

describe('settings page — the rules by tracker', () => {
  const add = async (tracker: string, hours = '24') => {
    type('seedTimeTracker', tracker);
    type('seedTimeHours', hours);
    await submit('seedTimeTracker');
  };
  const rule = (name: string) => screen.queryByRole('switch', { name });

  it('adds the host of a pasted announce URL, switched on', async () => {
    const { setOptions } = await draw('/seeding');
    await add('https://tracker.example.net/announce?key=1');
    await save();

    expect(setOptions).toHaveBeenCalledWith({
      seedTimeLimits: [
        { tracker: 'example.org', hours: 48, enabled: true },
        { tracker: 'tracker.example.net', hours: 24, enabled: true },
      ],
    });
  });

  it.each([
    ['torrents it would stop', () => Promise.resolve(3), 'seedTimeConfirmStop'],
    ['a server that cannot count', () => Promise.reject(new Error('x')), 'seedTimeConfirmUnknown'],
  ])('asks first about %s, and adds nothing on no', async (_name, preview, question) => {
    api.previewSeedTimeRule = preview;
    confirmSpy.mockReturnValue(false);
    await draw('/seeding');
    await add('tracker.example.net');

    expect(confirmSpy).toHaveBeenCalledWith(question);
    expect(rule('tracker.example.net')).toBeNull();
  });

  it.each([
    ['not a host!', '24', 'seedTimeInvalidTracker'],
    ['tracker.example.net', '1.5', 'seedTimeInvalidHours'],
    ['tracker.example.net', '0', 'seedTimeInvalidHours'],
    ['example.org', '24', 'seedTimeDuplicate'],
  ])('refuses %s after %s h', async (tracker, hours, error) => {
    await draw('/seeding');
    await add(tracker, hours);
    expect(screen.getByRole('alert')).toHaveTextContent(error);
  });

  it('switches one off without asking, and asks to switch it back on', async () => {
    api.previewSeedTimeRule = () => Promise.resolve(2);
    await draw('/seeding');
    await click(rule('example.org')!);
    expect(rule('example.org')).not.toBeChecked();
    expect(confirmSpy).not.toHaveBeenCalled();

    confirmSpy.mockReturnValue(false);
    await click(rule('example.org')!);
    expect(confirmSpy).toHaveBeenCalled();
    expect(rule('example.org')).not.toBeChecked();
  });

  it('removes one, and says when none is left', async () => {
    await draw('/seeding');
    await click(button('removeItem'));
    expect(rule('example.org')).toBeNull();
    expect(screen.getByText('seedTimeNone')).toBeInTheDocument();
  });

  it('suggests the trackers the server uses', async () => {
    await draw('/seeding');
    await waitFor(() =>
      expect(document.querySelector('datalist option')).toHaveValue('tracker.example.net')
    );
  });
});

describe('settings page — the language', () => {
  const french = { navDisplay: { message: 'Affichage' }, showFreeSpace: { message: 'Place' } };

  beforeEach(() => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve({ json: () => Promise.resolve(french) }))
    );
  });
  afterEach(async () => {
    await act(() => loadLanguage(''));
    vi.unstubAllGlobals();
  });

  it('applies at once, and keeps what was not saved yet', async () => {
    const { setOptions } = await draw('/main');
    await click(toggle('showFreeSpace'));
    await act(async () => type('language', 'fr'));

    expect(setOptions).toHaveBeenCalledExactlyOnceWith({ language: 'fr' });
    expect(title()).toBe('Affichage');
    expect(toggle('Place')).not.toBeChecked();
    expect(bar()).not.toBeNull();
  });

  it('can follow the browser again', async () => {
    await draw('/main', { config: { language: 'fr' } });
    expect(title()).toBe('Affichage');
    await act(async () => type('language', ''));

    expect(title()).toBe('navDisplay');
  });
});

describe('settings page — the search', () => {
  const search = (value: string) => type('settingsSearch', value);

  it('finds a setting on any page, and edits it there', async () => {
    const { sent } = await draw();
    search('DHT');

    expect(title()).toBe('search');
    expect(screen.queryByRole('switch', { name: 'pexEnabled' })).toBeNull();
    await click(toggle('dhtEnabled'));
    await save();
    expect(sent).toEqual([['dhtEnabled', false]]);
  });

  it('shows a whole panel for its title', async () => {
    await draw();
    search('panelDiscovery');
    expect(screen.getAllByRole('switch')).toHaveLength(3);
  });

  it('finds the tools too', async () => {
    await draw();
    search('optSaveInCloud');
    expect(button('optSaveInCloud')).toBeInTheDocument();
  });

  it('says when nothing matches', async () => {
    await draw();
    search('zzz');
    expect(screen.getByText('settingsNoResult')).toBeInTheDocument();
  });

  it('ends when a page is opened from the menu', async () => {
    await draw();
    search('dht');
    await click(screen.getByRole('link', { name: 'optCtx' }));
    expect(title()).toBe('optCtx');
  });
});

describe('settings page — where it comes from', () => {
  it('shows the version next to the repository', async () => {
    await draw('/');
    const link = screen.getByRole('link', { name: 'GitHub' });
    expect(link).toHaveAttribute('href', 'https://github.com/mthcore/Transmission-Easy-Client');
    expect(link.parentElement).toHaveTextContent('v0.0.0-test');
  });
});

describe('settings page — the colour of the badge', () => {
  it('is picked with the browser’s own picker, and keeps its alpha', async () => {
    const { setOptions } = await draw('/notify');
    type('badgeColor', '#d91e35');
    await save();
    expect(setOptions).toHaveBeenCalledWith({ badgeColor: '217,30,53,0.4' });
  });

  it('is not offered without a badge', async () => {
    await draw('/notify');
    await click(toggle('displayActiveTorrentCountIcon'));
    expect(screen.queryByLabelText('badgeColor')).toBeNull();
  });
});
