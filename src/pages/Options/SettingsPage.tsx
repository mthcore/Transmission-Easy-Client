import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react';
import { observer } from 'mobx-react';
import { HashRouter, NavLink, Navigate, useLocation } from 'react-router-dom';
import useRootStore from '../../hooks/useRootStore';
import { useLanguage } from '../../hooks/useLanguage';
import { useTheme } from '../../hooks/useTheme';
import report from '../../tools/reportAction';
import logo from '../../assets/icons/icon_128.png';
import SettingsDraft from './settings/SettingsDraft';
import { DraftContext, useDraft } from './settings/draftContext';
import Icon from './settings/icons';
import { CONNECTION_KEYS } from './settings/settingKeys';
import Panel from './settings/Panel';
import { SECTIONS, panelKeys, searchSections, type SectionDef } from './settings/sections';
import { LANGUAGES, getLanguage, getMessage, isShipped } from '../../tools/i18n';

const msg = (key: string, value?: string): string => getMessage(key, value);

/** How long the bar says it saved before it goes away */
const SAVED_MS = 2500;

/** Where to go back to once the connection works, for a page opened to fix it */
const RETURN_TO: Record<string, string> = {
  '#redirect': '/index.html',
  '#redirectPopup': '/index.html#popup',
};

type ServerState = 'loading' | 'ready' | 'error';

/** The daemon's settings: the background mirror can hold values fetched long ago */
function useServerSettings(): [ServerState, () => void] {
  const client = useRootStore().client;
  const [state, setState] = useState<ServerState>('loading');

  const load = useCallback(() => {
    if (!client) return;
    setState('loading');
    client.updateSettings().then(
      () => setState('ready'),
      () => setState('error')
    );
  }, [client]);

  useEffect(load, [load]);

  return [state, load];
}

/** Applies at once, without the bar: the page itself is the preview */
const LanguageSelect = observer(() => {
  const config = useRootStore().config;
  if (!config) return null;
  return (
    <label className="language">
      <Icon name="globe" size={16} />
      <select
        aria-label={msg('language')}
        value={isShipped(config.language) ? config.language : ''}
        onChange={(e) => report(config.setOptions({ language: e.currentTarget.value }))}
      >
        <option value="">{msg('languageBrowser')}</option>
        {Object.entries(LANGUAGES).map(([code, name]) => (
          <option key={code} value={code} lang={code.replace('_', '-')}>
            {name}
          </option>
        ))}
      </select>
    </label>
  );
});

interface MenuProps {
  /** Results come from every page, so none of them is the open one */
  searching: boolean;
  onNavigate: () => void;
}

const Menu = observer(({ searching, onNavigate }: MenuProps) => {
  const draft = useDraft();
  const { pathname } = useLocation();
  const nav = useRef<HTMLElement>(null);

  // On a narrow window the tabs are one line that scrolls
  useEffect(() => {
    nav.current?.querySelector('.active')?.scrollIntoView?.({ block: 'nearest', inline: 'center' });
  }, [pathname]);

  const changes = (section: SectionDef): number => {
    const keys = new Set((section.panels?.(draft) ?? []).flatMap(panelKeys));
    return draft.changedKeys.filter((key) => keys.has(key)).length;
  };

  return (
    <div className="menu">
      <div className="brand">
        <img src={logo} alt="" />
        <div>
          <div className="name">{msg('appName')}</div>
          <div className="version">{draft.settings?.daemonVersionStr}</div>
        </div>
      </div>
      <nav ref={nav} aria-label={msg('options')}>
        {(['navExtension', 'optServer', 'navTools'] as const).map((group) => (
          <div key={group} className="group">
            <h2>{msg(group)}</h2>
            {SECTIONS.filter((section) => section.group === group).map((section) => {
              const count = changes(section);
              return (
                <NavLink
                  key={section.path}
                  to={section.path}
                  end
                  onClick={onNavigate}
                  className={({ isActive }) => (isActive && !searching ? 'active' : '')}
                >
                  <span>{msg(section.title)}</span>{' '}
                  {count > 0 && (
                    <span className="count" title={msg('settingsChangedCount', String(count))}>
                      {count}
                    </span>
                  )}
                </NavLink>
              );
            })}
          </div>
        ))}
      </nav>
      <div className="menu-foot">
        <LanguageSelect />
        {/* Forks under the same name have numbers of their own: the version goes
            with the repository it comes from */}
        <div className="about">
          <a
            href="https://github.com/mthcore/Transmission-Easy-Client"
            target="_blank"
            rel="noopener noreferrer"
          >
            GitHub
          </a>
          <span>v{chrome.runtime.getManifest().version}</span>
        </div>
      </div>
    </div>
  );
});

interface ServerNoticeProps {
  state: ServerState;
  onRetry: () => void;
}

/** In place of the server's settings, or above the last known ones */
const ServerNotice = observer(({ state, onRetry }: ServerNoticeProps) => {
  const draft = useDraft();
  if (state === 'loading') return draft.settings ? null : <div className="loading-inline" />;
  if (state === 'ready') return null;
  return (
    <div role="alert" className="notice">
      <Icon name="warning" />
      <span>{msg('checkSettings')}</span>
      <button type="button" className="button" onClick={onRetry}>
        {msg('errorRetry')}
      </button>
    </div>
  );
});

const SectionView = observer(({ section }: { section: SectionDef }) => {
  const draft = useDraft();
  if (section.content) return <>{section.content.node}</>;
  if (section.daemon && !draft.settings) return null;
  return (
    <>
      {section.panels?.(draft).map((panel) => (
        <Panel key={panel.title} panel={panel} />
      ))}
    </>
  );
});

const SearchView = observer(({ query }: { query: string }) => {
  const draft = useDraft();
  const results = searchSections(query, draft);
  if (!results.length) return <p>{msg('settingsNoResult', query.trim())}</p>;
  return (
    <>
      {results.map(({ section, panels }) => (
        <div key={section.path} className="result">
          <h2 className="result-title">{msg(section.title)}</h2>
          {section.content?.node}
          {panels.map((panel) => (
            <Panel key={panel.title} panel={panel} />
          ))}
        </div>
      ))}
    </>
  );
});

interface SaveBarProps {
  /** The page was opened to fix the connection: it can be checked as it is */
  returning: boolean;
  onSave: () => void;
}

const SaveBar = observer(({ returning, onSave }: SaveBarProps) => {
  const draft = useDraft();
  const { changedKeys, saving, saved, error } = draft;
  const [fresh, setFresh] = useState(false);

  useEffect(() => {
    setFresh(saved);
    if (!saved) return;
    const timer = setTimeout(() => setFresh(false), SAVED_MS);
    return () => clearTimeout(timer);
  }, [saved]);

  const count = changedKeys.length;
  if (!count && !saving && !fresh && !error && !returning) return null;

  let status = '';
  if (error) status = error;
  else if (count) status = msg('settingsChangedCount', String(count));
  else if (fresh) status = msg('settingsSaved');

  return (
    <div className="save-bar">
      <div>
        <span role="status" className={error ? 'status bad' : fresh && !count ? 'status ok' : ''}>
          {status}
        </span>
        {saving && <div className="loading-inline" />}
        {(count > 0 || error) && (
          <button type="button" className="button" disabled={saving} onClick={draft.discard}>
            {msg('DLG_BTN_CANCEL')}
          </button>
        )}
        <button
          type="button"
          className="button primary"
          disabled={saving || draft.blocked || (!count && !error && !returning)}
          onClick={onSave}
        >
          {msg('save')}
        </button>
      </div>
    </div>
  );
});

const SettingsView = observer(() => {
  const draft = useDraft();
  const location = useLocation();
  const [query, setQuery] = useState('');
  const [serverState, loadServer] = useServerSettings();
  const returnTo = RETURN_TO[location.hash];

  const section = SECTIONS.find(({ path }) => path === location.pathname);
  const searching = query.trim() !== '';

  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (draft.dirty) e.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [draft]);

  const save = async () => {
    // A failed check can be tried again without changing anything
    const verify = returnTo !== undefined || draft.error !== '';
    const moved = draft.changedKeys.some((key) => CONNECTION_KEYS.has(key));
    const ok = await draft.save(verify);
    if (ok && returnTo) {
      window.location.href = returnTo;
      return;
    }
    // Another server, or one that may answer by now: what was said of it is old
    if (moved || serverState === 'error') loadServer();
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    const target = e.target as HTMLElement;
    if (e.key !== 'Enter' || e.nativeEvent.isComposing) return;
    // The list editors are forms: there, Enter adds an entry
    if (!(target instanceof HTMLInputElement) || target.type === 'search' || target.form) return;
    if (draft.dirty || returnTo) void save();
  };

  if (!section) {
    // What used to be one long page for the whole server is now four
    return <Navigate to={location.pathname === '/server' ? '/downloads' : '/'} replace />;
  }

  return (
    <div className="settings">
      <Menu searching={searching} onNavigate={() => setQuery('')} />
      <div className="page">
        {/* Not everything in there is an observer. The draft is kept above it */}
        <main key={getLanguage()} onKeyDown={handleKeyDown}>
          <div className="top">
            <h1>{msg(searching ? 'search' : section.title)}</h1>
            <label className="field find">
              <Icon name="search" size={16} />
              <input
                type="search"
                aria-label={msg('settingsSearch')}
                placeholder={msg('settingsSearch')}
                value={query}
                onChange={(e) => setQuery(e.currentTarget.value)}
              />
            </label>
          </div>
          {!searching && section.group === 'optServer' && (
            <ServerNotice state={serverState} onRetry={loadServer} />
          )}
          {searching ? (
            <SearchView query={query} />
          ) : (
            <SectionView key={section.path} section={section} />
          )}
        </main>
        <SaveBar returning={returnTo !== undefined} onSave={() => void save()} />
      </div>
    </div>
  );
});

const SettingsPage = () => {
  const rootStore = useRootStore();
  const draft = useMemo(() => new SettingsDraft(rootStore), [rootStore]);

  // Shown before it is saved: a theme cannot be judged from its name
  const preview = useMemo(
    () => ({
      get theme() {
        return draft.value('theme');
      },
    }),
    [draft]
  );
  useTheme(preview);
  useLanguage(rootStore.config);

  return (
    <DraftContext.Provider value={draft}>
      <HashRouter>
        <SettingsView />
      </HashRouter>
    </DraftContext.Provider>
  );
};

export default SettingsPage;
