import React, {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from 'react';
import { observer } from 'mobx-react';
import useRootStore from '../../hooks/useRootStore';
import LanguageSelect from '../../components/LanguageSelect';
import logo from '../../assets/icons/icon_128.png';
import callApi from '../../tools/callApi';
import getLogger from '../../tools/getLogger';
import report from '../../tools/reportAction';
import { parseBackup, readBackup } from '../../stores/backupText';
import { loadCloudBackup, saveCloudBackup } from '../../tools/cloudBackup';
import { storageSet } from '../../tools/chromeStorage';
import { getMessage } from '../../tools/i18n';
import serverCandidates, { DEFAULT_PORT, DEFAULT_RPC_PATH } from '../../tools/serverCandidates';
import type { ServerConnection } from '../../tools/serverUrl';
import type { ProbeResult, ProbeStatus } from '../../types/probe';
import Icon, { type IconName } from '../Options/settings/icons';
import { clearDraft, readDraft, saveDraft } from './draftAddress';

const logger = getLogger('FirstRun');

type Step = 'backup' | 'address' | 'account' | 'ready';
type Failure =
  Exclude<ProbeStatus, 'ok' | 'auth'> | 'missing' | 'account' | 'backup' | 'unexpected';

interface Account {
  login: string;
  password: string;
}

type Backup = Record<string, unknown>;

/** What each failure says, and what to do about it */
const FAILURES: Record<Failure, { icon: IconName; title: string; hint?: string }> = {
  unreachable: { icon: 'warning', title: 'setupUnreachable', hint: 'setupUnreachableHint' },
  denied: { icon: 'ban', title: 'setupDenied', hint: 'setupDeniedHint' },
  host: { icon: 'ban', title: 'setupHostRefused', hint: 'setupHostRefusedHint' },
  notTransmission: {
    icon: 'warning',
    title: 'setupNotTransmission',
    hint: 'setupNotTransmissionHint',
  },
  account: { icon: 'warning', title: 'setupWrongAccount', hint: 'setupWrongAccountHint' },
  missing: { icon: 'warning', title: 'addressMissing' },
  backup: { icon: 'warning', title: 'setupBackupFailed' },
  unexpected: { icon: 'warning', title: 'unexpectedError' },
};

/** The online backup, if there is one with a server in it */
async function findBackup(): Promise<Backup | null> {
  try {
    const text = await loadCloudBackup();
    const backup = text ? parseBackup(text).config : null;
    return backup?.hostname ? backup : null;
  } catch (err) {
    logger.warn('no usable online backup', err);
    return null;
  }
}

/** The fallbacks are the defaults of ConfigStore, for a key that was never stored */
const serverOf = (backup: Backup): ServerConnection => ({
  hostname: String(backup.hostname),
  ssl: (backup.ssl as boolean | undefined) ?? true,
  port: (backup.port as number | undefined) ?? DEFAULT_PORT,
  pathname: (backup.pathname as string | undefined) ?? DEFAULT_RPC_PATH,
});

const accountOf = (backup: Backup): Account | undefined =>
  backup.authenticationRequired === false
    ? undefined
    : {
        login: (backup.login as string | undefined) ?? '',
        password: (backup.password as string | undefined) ?? '',
      };

const hostOf = ({ hostname, port }: ServerConnection): string =>
  `${hostname.includes(':') ? `[${hostname}]` : hostname}:${port}`;

const addressOf = (server: ServerConnection): string =>
  `${server.ssl ? 'https' : 'http'}://${hostOf(server)}${
    server.pathname === DEFAULT_RPC_PATH ? '' : server.pathname
  }`;

const STEPS: { step: Step; title: string }[] = [
  { step: 'address', title: 'setupStepAddress' },
  { step: 'account', title: 'panelAccount' },
  { step: 'ready', title: 'setupStepReady' },
];

const Steps = ({ step }: { step: Step | null }) => {
  if (step === 'backup') {
    return (
      <ol>
        <li className="active" aria-current="step">
          <b>
            <Icon name="save" size={14} />
          </b>
          <span>{getMessage('setupStepBackup')}</span>
        </li>
      </ol>
    );
  }
  const current = STEPS.findIndex((item) => item.step === step);
  return (
    <ol>
      {STEPS.map(({ step: name, title }, index) => {
        const done = index < current;
        const active = index === current;
        return (
          <li
            key={name}
            className={active ? 'active' : done ? 'done' : ''}
            aria-current={active ? 'step' : undefined}
          >
            <b>{done ? <Icon name="tick" size={14} /> : index + 1}</b>
            <span>{getMessage(title)}</span>
          </li>
        );
      })}
    </ol>
  );
};

interface ScreenProps {
  title: string;
  intro: string;
  children?: ReactNode;
  /** At the end of the bar; the main button submits */
  actions: ReactNode;
  /** At its start */
  aside?: ReactNode;
  onSubmit: () => void;
}

const Screen = ({ title, intro, children, actions, aside, onSubmit }: ScreenProps) => (
  <form
    className="screen"
    noValidate
    onSubmit={(e: FormEvent) => {
      e.preventDefault();
      onSubmit();
    }}
  >
    <div className="body">
      <h1>{title}</h1>
      <p className="lead">{intro}</p>
      {children}
    </div>
    <div className="foot">
      {aside}
      <div className="actions">{actions}</div>
    </div>
  </form>
);

const FailureNote = ({ failure, https }: { failure: Failure | null; https?: boolean }) => {
  if (!failure) return null;
  const { icon, title, hint } = FAILURES[failure];
  return (
    <div className="note bad" id="setup-failure" role="alert">
      <Icon name={icon} />
      <div>
        <strong>{getMessage(title)}</strong>
        {hint && <p>{getMessage(hint)}</p>}
        {/* The browser does not tell a refused certificate from a silent server */}
        {failure === 'unreachable' && https && <p>{getMessage('setupCertificateHint')}</p>}
      </div>
    </div>
  );
};

interface FirstRunProps {
  onDone: () => void;
}

/**
 * The popup of an extension that knows no server yet: gives back the online
 * backup, or asks for the address, then for the account if the server wants
 * one. A typed address is only saved once the server has answered.
 */
const FirstRun = observer(({ onDone }: FirstRunProps) => {
  const config = useRootStore().config;
  const [step, setStep] = useState<Step | null>(null);
  const [backup, setBackup] = useState<Backup | null>(null);
  const [address, setAddress] = useState('');
  const [server, setServer] = useState<ServerConnection | null>(null);
  const [account, setAccount] = useState<Account>({ login: '', password: '' });
  const [shown, setShown] = useState(false);
  const [keepBackup, setKeepBackup] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<Failure | null>(null);
  /** Counts the attempts, so that the answer to a cancelled one is dropped */
  const attempt = useRef(0);
  /** The step on screen, for a backup that the browser brings while it waits */
  const shownStep = useRef(step);
  useEffect(() => {
    shownStep.current = step;
  }, [step]);

  const go = useCallback((next: Step, why: Failure | null = null) => {
    setStep(next);
    setFailure(why);
    setBusy(false);
  }, []);

  // The browser closes the popup as soon as one clicks outside, such as to go
  // and copy the address: what was typed is still there on the way back
  useEffect(() => {
    let gone = false;
    void Promise.all([findBackup(), readDraft()]).then(([found, draft]) => {
      if (gone) return;
      setBackup(found);
      setAddress(draft);
      setStep(found && !draft ? 'backup' : 'address');
    });
    return () => {
      gone = true;
    };
  }, []);

  // On a new computer, the browser may still be fetching the backup
  useEffect(() => {
    const handleChange = (_changes: unknown, area: string) => {
      if (area !== 'sync') return;
      void findBackup().then((found) => {
        setBackup(found);
        if (busy) return;
        // Through go: a message about the screen one leaves must not follow
        const now = shownStep.current;
        if (found && now === 'address' && !address) go('backup');
        else if (!found && now === 'backup') go('address');
      });
    };
    chrome.storage.onChanged.addListener(handleChange);
    return () => chrome.storage.onChanged.removeListener(handleChange);
  }, [address, busy, go]);

  if (!config) return null;

  /** Null once the user has moved on */
  const probe = async (servers: ServerConnection[], as?: Account): Promise<ProbeResult | null> => {
    const mine = ++attempt.current;
    setBusy(true);
    setFailure(null);
    try {
      const result = await callApi<ProbeResult>({ action: 'probeServer', servers, account: as });
      return mine === attempt.current ? result : null;
    } catch (err) {
      // Failing late, a try the user left must not speak over the next one
      if (mine !== attempt.current) return null;
      throw err;
    }
  };

  const cancel = () => {
    attempt.current++;
    setBusy(false);
  };

  /** A failure nobody planned for is shown too, and the buttons come back */
  const run = (action: () => Promise<void>) => {
    action().catch((err) => {
      logger.error('setup error', err);
      setBusy(false);
      setFailure('unexpected');
    });
  };

  const connected = async (found: ServerConnection, as?: Account) => {
    await config.setOptions({
      ...found,
      authenticationRequired: as !== undefined,
      login: as?.login ?? '',
      password: as?.password ?? '',
    });
    clearDraft();
    setServer(found);
    go('ready');
  };

  const typeAddress = (value: string) => {
    setAddress(value);
    setFailure(null);
    saveDraft(value);
  };

  const restore = () =>
    run(async () => {
      if (!backup) return;
      const from = serverOf(backup);
      const as = accountOf(backup);
      setBusy(true);
      // Everything but the server at once, into this page too: its own copy
      // only follows the storage later. The server waits for its answer, or a
      // popup closed now would open next time on a server that is not there.
      const settings = { ...backup, hostname: '' };
      config.setKeyValue(settings);
      await storageSet(settings);
      const result = await probe([from], as);
      if (!result) return;
      if (result.status === 'ok') {
        config.setKeyValue({ hostname: backup.hostname });
        await storageSet({ hostname: backup.hostname });
        onDone();
        return;
      }
      setServer(from);
      setAddress(addressOf(from));
      setAccount(as ?? { login: '', password: '' });
      if (result.status === 'auth') go('account', as ? 'account' : null);
      else go('address', result.status);
    });

  const sendAddress = () =>
    run(async () => {
      if (!address.trim()) {
        setFailure('missing');
        return;
      }
      const result = await probe(serverCandidates(address));
      if (!result) return;
      if (result.status === 'ok' && result.server) {
        await connected(result.server);
      } else if (result.status === 'auth' && result.server) {
        setServer(result.server);
        go('account');
      } else {
        go('address', result.status as Failure);
      }
    });

  const sendAccount = () =>
    run(async () => {
      if (!server) return;
      const result = await probe([server], account);
      if (!result) return;
      if (result.status === 'ok') await connected(server, account);
      else go('account', result.status === 'auth' ? 'account' : result.status);
    });

  const finish = () =>
    run(async () => {
      if (keepBackup) {
        setBusy(true);
        try {
          await saveCloudBackup(await readBackup());
        } catch (err) {
          logger.error('saveCloudBackup error', err);
          // Said once: the list is one more click away, without the backup
          setKeepBackup(false);
          go('ready', 'backup');
          return;
        }
      }
      onDone();
    });

  const mainButton = (label: string) => (
    <button type="submit" className="button primary" disabled={busy}>
      {busy && <span className="spinner" aria-hidden="true" />}
      {getMessage(busy ? 'setupConnecting' : label)}
    </button>
  );
  const button = (label: string, onClick: () => void) => (
    <button type="button" className="button" onClick={onClick}>
      {getMessage(label)}
    </button>
  );
  const cancelButton = busy ? button('DLG_BTN_CANCEL', cancel) : null;

  let screen: ReactNode = null;
  if (step === 'backup' && backup) {
    screen = (
      <Screen
        key="backup"
        title={getMessage('setupBackupTitle')}
        intro={getMessage('setupBackupHint')}
        onSubmit={restore}
        actions={
          <>
            {!busy && button('setupManual', () => go('address'))}
            {mainButton('toRestore')}
          </>
        }
      >
        <ul className="card">
          <li>
            <span className="disc">
              <Icon name="server" />
            </span>
            <div>
              <strong>
                <bdi dir="ltr">{hostOf(serverOf(backup))}</bdi>
              </strong>
              <p>{getMessage(backup.password ? 'setupBackupServer' : 'optServer')}</p>
            </div>
          </li>
          <li>
            <span className="disc">
              <Icon name="sun" />
            </span>
            <div>
              <strong>{getMessage('setupBackupPrefs')}</strong>
              <p>{getMessage('setupBackupPrefsHint')}</p>
            </div>
          </li>
        </ul>
        <FailureNote failure={failure} />
      </Screen>
    );
  } else if (step === 'address') {
    screen = (
      <Screen
        key="address"
        title={getMessage('setupAddressTitle')}
        intro={getMessage('setupAddressIntro')}
        onSubmit={sendAddress}
        aside={
          !busy && (
            <button type="button" className="link" onClick={() => chrome.runtime.openOptionsPage()}>
              {getMessage('openOptions')}
            </button>
          )
        }
        actions={
          <>
            {cancelButton}
            {!busy && backup && button('toRestore', () => go('backup'))}
            {mainButton(failure && failure !== 'missing' ? 'errorRetry' : 'setupContinue')}
          </>
        }
      >
        <label htmlFor="setup-address">{getMessage('setupAddressLabel')}</label>
        <div className={failure ? 'field invalid' : 'field'}>
          <input
            id="setup-address"
            type="text"
            dir="ltr"
            placeholder="192.168.1.10:9091"
            autoFocus
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            readOnly={busy}
            aria-invalid={failure !== null}
            aria-describedby={failure ? 'setup-failure' : 'setup-address-hint'}
            value={address}
            onChange={(e) => typeAddress(e.currentTarget.value)}
          />
        </div>
        <p className="hint" id="setup-address-hint">
          {getMessage('setupAddressHint')}
        </p>
        <FailureNote failure={failure} https={/^\s*https:/i.test(address)} />
      </Screen>
    );
  } else if (step === 'account' && server) {
    const type = (value: Partial<Account>) => {
      setAccount({ ...account, ...value });
      setFailure(null);
    };
    const toggleName = getMessage(shown ? 'hidePassword' : 'showPassword');
    const refused = failure === 'account';
    const field = refused ? 'field invalid' : 'field';
    const described = failure ? 'setup-failure' : undefined;
    screen = (
      <Screen
        key="account"
        title={getMessage('setupAccountTitle')}
        intro={getMessage('setupAccountHint', hostOf(server))}
        onSubmit={sendAccount}
        actions={
          <>
            {cancelButton ?? button('setupBack', () => go('address'))}
            {mainButton('setupConnect')}
          </>
        }
      >
        <label htmlFor="setup-login">{getMessage('DLG_SETTINGS_4_CONN_16')}</label>
        <div className={field}>
          <input
            id="setup-login"
            type="text"
            autoFocus
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            readOnly={busy}
            aria-invalid={refused}
            aria-describedby={described}
            value={account.login}
            onChange={(e) => type({ login: e.currentTarget.value })}
          />
        </div>
        <label htmlFor="setup-password">{getMessage('DLG_SETTINGS_4_CONN_18')}</label>
        <div className={field}>
          <input
            id="setup-password"
            type={shown ? 'text' : 'password'}
            autoComplete="off"
            spellCheck={false}
            readOnly={busy}
            aria-invalid={refused}
            aria-describedby={described}
            value={account.password}
            onChange={(e) => type({ password: e.currentTarget.value })}
          />
          <button
            type="button"
            className="eye"
            aria-label={toggleName}
            title={toggleName}
            onClick={() => setShown(!shown)}
          >
            <Icon name={shown ? 'eyeOff' : 'eye'} size={18} />
          </button>
        </div>
        <FailureNote failure={failure} />
        {!server.ssl && (
          <div className="note">
            <Icon name="warning" />
            <p>{getMessage('warningBasicAuthNoSsl')}</p>
          </div>
        )}
      </Screen>
    );
  } else if (step === 'ready' && server) {
    screen = (
      <Screen
        key="ready"
        title={getMessage('setupReadyTitle')}
        intro={getMessage('setupReadyHint', hostOf(server))}
        onSubmit={finish}
        actions={
          <button type="submit" className="button primary" disabled={busy} autoFocus>
            {getMessage('setupOpenList')}
          </button>
        }
      >
        <div className="layouts" role="radiogroup" aria-label={getMessage('layout')}>
          {(['classic', 'modern'] as const).map((layout) => (
            <label key={layout} className={config.layout === layout ? 'picked' : ''}>
              <span className={`shot ${layout}`} />
              <span className="name">
                <input
                  type="radio"
                  name="layout"
                  checked={config.layout === layout}
                  onChange={() => report(config.setOptions({ layout }))}
                />
                {getMessage(layout === 'classic' ? 'layoutClassic' : 'layoutModern')}
              </span>
            </label>
          ))}
        </div>
        <label className="keep">
          <input
            type="checkbox"
            checked={keepBackup}
            onChange={(e) => setKeepBackup(e.currentTarget.checked)}
          />
          <span>
            {getMessage('setupKeepBackup')}
            <small>{getMessage('setupKeepBackupHint')}</small>
          </span>
        </label>
        <FailureNote failure={failure} />
      </Screen>
    );
  }

  return (
    <div className="first-run">
      <div className="rail">
        <img src={logo} alt="" />
        <div className="app">{getMessage('appName')}</div>
        <Steps step={step} />
        <LanguageSelect />
      </div>
      <main>{screen}</main>
    </div>
  );
});

export default FirstRun;
