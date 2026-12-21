import '../../assets/css/options.scss';
import React, { useEffect } from 'react';
import { autorun } from 'mobx';
import RootStore from '../../stores/RootStore';
import { createRoot } from 'react-dom/client';
import { observer } from 'mobx-react';
import RootStoreCtx from '../../tools/rootStoreCtx';
import useRootStore from '../../hooks/useRootStore';
import applyStoredTheme, { applyLocaleDirection } from '../../tools/applyStoredTheme';
import SettingsPage from './SettingsPage';
import { getMessage, loadStoredLanguage } from '../../tools/i18n';

// Before React renders, so an explicit theme doesn't flash the OS one first
applyStoredTheme();
autorun(applyLocaleDirection);

const Options = observer(() => {
  const rootStore = useRootStore();

  useEffect(() => {
    rootStore.init();
  }, [rootStore]);

  // 'idle' is the pre-init first paint — showing the raw state string flashed
  // the untranslated text "Loading: idle" on every open
  if (rootStore.state === 'pending' || rootStore.state === 'idle') {
    return <div className="loading" />;
  }

  // Retry parity with the main page: this is the page a user with a broken
  // setup needs most, and it used to dead-end on the literal 'Loading: error'
  if (rootStore.state !== 'done') {
    return (
      <div className="startup-error" role="alert">
        <p>{getMessage('OV_FL_ERROR')}</p>
        <button type="button" onClick={() => rootStore.retryInit()}>
          {getMessage('errorRetry')}
        </button>
      </div>
    );
  }

  return <SettingsPage />;
});

declare global {
  interface Window {
    rootStore: ReturnType<typeof RootStore.create>;
  }
}

const rootStore = (window.rootStore = RootStore.create());

const rootElement = document.getElementById('root');
if (!rootElement) throw new Error('Root element not found');
const root = createRoot(rootElement);
void loadStoredLanguage().then(() =>
  root.render(
    <RootStoreCtx.Provider value={rootStore}>
      <Options />
    </RootStoreCtx.Provider>
  )
);
