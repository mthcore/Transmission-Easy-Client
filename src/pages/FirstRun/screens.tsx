import React, { useLayoutEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { getMessage } from '../../tools/i18n';
import type { ServerConnection } from '../../tools/serverUrl';
import type { ProbeStatus } from '../../types/probe';
import Icon, { type IconName } from '../Options/settings/icons';

export type Failure =
  Exclude<ProbeStatus, 'ok' | 'auth'> | 'missing' | 'account' | 'backup' | 'unexpected';

export interface Account {
  login: string;
  password: string;
}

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

export const hostOf = ({ hostname, port }: ServerConnection): string => {
  const host = hostname.includes(':') ? `[${hostname}]` : hostname;
  return `${host}:${port}`;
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

const Screen = ({ title, intro, children, actions, aside, onSubmit }: ScreenProps) => {
  const form = useRef<HTMLFormElement>(null);
  // Each step is a new screen: the keyboard starts at what it asks for
  useLayoutEffect(() => form.current?.querySelector<HTMLElement>('[data-autofocus]')?.focus(), []);
  return (
    <form
      ref={form}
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
};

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

const MainButton = ({ label, busy }: { label: string; busy: boolean }) => (
  <button type="submit" className="button primary" disabled={busy}>
    {busy && <span className="spinner" aria-hidden="true" />}
    {getMessage(busy ? 'setupConnecting' : label)}
  </button>
);

const Button = ({ label, onClick }: { label: string; onClick: () => void }) => (
  <button type="button" className="button" onClick={onClick}>
    {getMessage(label)}
  </button>
);

/** What every step shows and does */
interface StepProps {
  busy: boolean;
  failure: Failure | null;
  onSubmit: () => void;
}

interface BackupScreenProps extends StepProps {
  server: ServerConnection;
  hasAccount: boolean;
  onManual: () => void;
}

export const BackupScreen = ({
  busy,
  failure,
  server,
  hasAccount,
  onManual,
  onSubmit,
}: BackupScreenProps) => (
  <Screen
    title={getMessage('setupBackupTitle')}
    intro={getMessage('setupBackupHint')}
    onSubmit={onSubmit}
    actions={
      <>
        {!busy && <Button label="setupManual" onClick={onManual} />}
        <MainButton label="toRestore" busy={busy} />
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
            <bdi dir="ltr">{hostOf(server)}</bdi>
          </strong>
          <p>{getMessage(hasAccount ? 'setupBackupServer' : 'optServer')}</p>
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

interface AddressScreenProps extends StepProps {
  address: string;
  onType: (address: string) => void;
  onCancel: () => void;
  /** Back to the online backup, when there is one */
  onBackup?: () => void;
}

export const AddressScreen = ({
  busy,
  failure,
  address,
  onType,
  onCancel,
  onBackup,
  onSubmit,
}: AddressScreenProps) => (
  <Screen
    title={getMessage('setupAddressTitle')}
    intro={getMessage('setupAddressIntro')}
    onSubmit={onSubmit}
    aside={
      !busy && (
        <button type="button" className="link" onClick={() => chrome.runtime.openOptionsPage()}>
          {getMessage('openOptions')}
        </button>
      )
    }
    actions={
      <>
        {busy && <Button label="DLG_BTN_CANCEL" onClick={onCancel} />}
        {!busy && onBackup && <Button label="toRestore" onClick={onBackup} />}
        <MainButton
          label={failure && failure !== 'missing' ? 'errorRetry' : 'setupContinue'}
          busy={busy}
        />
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
        data-autofocus
        autoComplete="off"
        autoCapitalize="off"
        spellCheck={false}
        readOnly={busy}
        aria-invalid={failure !== null}
        aria-describedby={failure ? 'setup-failure' : 'setup-address-hint'}
        value={address}
        onChange={(e) => onType(e.currentTarget.value)}
      />
    </div>
    <p className="hint" id="setup-address-hint">
      {getMessage('setupAddressHint')}
    </p>
    <FailureNote failure={failure} https={/^\s*https:/i.test(address)} />
  </Screen>
);

interface AccountScreenProps extends StepProps {
  server: ServerConnection;
  account: Account;
  onType: (account: Partial<Account>) => void;
  onCancel: () => void;
  onBack: () => void;
}

export const AccountScreen = ({
  busy,
  failure,
  server,
  account,
  onType,
  onCancel,
  onBack,
  onSubmit,
}: AccountScreenProps) => {
  const [shown, setShown] = useState(false);
  const toggleName = getMessage(shown ? 'hidePassword' : 'showPassword');
  const refused = failure === 'account';
  const field = refused ? 'field invalid' : 'field';
  const described = failure ? 'setup-failure' : undefined;
  return (
    <Screen
      title={getMessage('setupAccountTitle')}
      intro={getMessage('setupAccountHint', hostOf(server))}
      onSubmit={onSubmit}
      actions={
        <>
          {busy ? (
            <Button label="DLG_BTN_CANCEL" onClick={onCancel} />
          ) : (
            <Button label="setupBack" onClick={onBack} />
          )}
          <MainButton label="setupConnect" busy={busy} />
        </>
      }
    >
      <label htmlFor="setup-login">{getMessage('DLG_SETTINGS_4_CONN_16')}</label>
      <div className={field}>
        <input
          id="setup-login"
          type="text"
          data-autofocus
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
          readOnly={busy}
          aria-invalid={refused}
          aria-describedby={described}
          value={account.login}
          onChange={(e) => onType({ login: e.currentTarget.value })}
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
          onChange={(e) => onType({ password: e.currentTarget.value })}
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
};

type Layout = 'classic' | 'modern';

interface ReadyScreenProps extends StepProps {
  server: ServerConnection;
  layout: string;
  onLayout: (layout: Layout) => void;
  keepBackup: boolean;
  onKeepBackup: (keep: boolean) => void;
}

export const ReadyScreen = ({
  busy,
  failure,
  server,
  layout,
  onLayout,
  keepBackup,
  onKeepBackup,
  onSubmit,
}: ReadyScreenProps) => (
  <Screen
    title={getMessage('setupReadyTitle')}
    intro={getMessage('setupReadyHint', hostOf(server))}
    onSubmit={onSubmit}
    actions={
      <button type="submit" className="button primary" disabled={busy} data-autofocus>
        {getMessage('setupOpenList')}
      </button>
    }
  >
    <div className="layouts" role="radiogroup" aria-label={getMessage('layout')}>
      {(['classic', 'modern'] as const).map((name) => (
        <label key={name} className={layout === name ? 'picked' : ''}>
          <span className={`shot ${name}`} />
          <span className="name">
            <input
              type="radio"
              name="layout"
              checked={layout === name}
              onChange={() => onLayout(name)}
            />
            {getMessage(name === 'classic' ? 'layoutClassic' : 'layoutModern')}
          </span>
        </label>
      ))}
    </div>
    <label className="keep">
      <input
        type="checkbox"
        checked={keepBackup}
        onChange={(e) => onKeepBackup(e.currentTarget.checked)}
      />
      <span>
        {getMessage('setupKeepBackup')}
        <small>{getMessage('setupKeepBackupHint')}</small>
      </span>
    </label>
    <FailureNote failure={failure} />
  </Screen>
);
