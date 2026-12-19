import React, { useCallback, useEffect, useRef, useState } from 'react';
import getLogger from '../../../tools/getLogger';
import { storageGet, storageSet } from '../../../tools/chromeStorage';
import { migrateConfig } from '../../../tools/loadConfig';
import {
  BACKUP_EXCLUDE_KEYS,
  getConnectionChanges,
  sanitizeRestoreConfig,
} from '../../../stores/backupSanitize';
import {
  saveCloudBackup,
  loadCloudBackup,
  hasCloudBackup,
  clearCloudBackup,
} from '../../../tools/cloudBackup';
import { PanelFrame } from './Panel';
import { getMessage } from '../../../tools/i18n';

const logger = getLogger('BackupPanels');

const msg = (key: string, value?: string): string => getMessage(key, value);

// Storage rejections are chrome.runtime.lastError-like objects, not Errors
const errorMessage = (err: unknown): string => {
  const message = (err as { message?: unknown } | null)?.message;
  return typeof message === 'string' ? message : String(err);
};

/** How long a tick stays before the panel goes quiet again */
const DONE_MS = 2500;

interface Report {
  text: string;
  bad?: boolean;
}

/** The outcome shown beside a panel's buttons; a success fades, an error stays */
function useReport() {
  const [report, setReport] = useState<Report | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const show = useCallback((next: Report | null, fades = false) => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = fades ? setTimeout(() => setReport(null), DONE_MS) : null;
    setReport(next);
  }, []);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    []
  );

  const done = useCallback(() => show({ text: '✓' }, true), [show]);
  const fail = useCallback(
    (err: unknown) => show({ text: `${msg('OV_FL_ERROR')}: ${errorMessage(err)}`, bad: true }),
    [show]
  );
  return { report, show, done, fail };
}

const ReportLine = ({ report }: { report: Report | null }) => (
  <span role="status" className={report?.bad ? 'status bad' : 'status ok'}>
    {report?.text}
  </span>
);

interface StorageData {
  configVersion?: number;
  [key: string]: unknown;
}

/** What is in storage, without the local-only keys a backup must not carry */
async function readConfig(): Promise<string> {
  const raw: StorageData = await storageGet(null);
  for (const key of Object.keys(raw)) {
    // Background bookkeeping is '_'-prefixed and can be large: the
    // completion-notify record holds every torrent hash on the server
    if (BACKUP_EXCLUDE_KEYS.includes(key) || key.startsWith('_')) delete raw[key];
  }
  return JSON.stringify(raw, null, 2);
}

/** A backup as typed or pasted, down to the keys that may enter storage */
function parseBackup(text: string) {
  const parsed = JSON.parse(text);
  // Older backups may still hold the local-only keys
  for (const key of BACKUP_EXCLUDE_KEYS) delete parsed[key];
  const config: StorageData = { configVersion: 1, ...parsed };
  if (config.configVersion !== 2) {
    config.configVersion = 2;
    migrateConfig(config as Record<string, unknown>, config as Record<string, unknown>);
  }
  return sanitizeRestoreConfig(config as Record<string, unknown>);
}

const BackupPanels = () => {
  const [config, setConfig] = useState('');
  const [backup, setBackup] = useState('');
  const [busy, setBusy] = useState(false);
  const [hasCloud, setHasCloud] = useState(false);
  const save = useReport();
  const restore = useReport();
  const { fail: failSave } = save;

  const loadConfig = useCallback(async () => {
    try {
      setConfig(await readConfig());
    } catch (err) {
      failSave(err);
    }
  }, [failSave]);

  useEffect(() => {
    void loadConfig();
    hasCloudBackup().then(setHasCloud, (err) => logger.error('hasCloudBackup error', err));
  }, [loadConfig]);

  /** One action at a time, with its failure shown: the logger is silent in production */
  const run = async (action: () => Promise<void>, fail: (err: unknown) => void) => {
    setBusy(true);
    try {
      await action();
    } catch (err) {
      fail(err);
    } finally {
      setBusy(false);
    }
  };

  const saveToCloud = () =>
    run(async () => {
      await saveCloudBackup(config);
      setHasCloud(true);
      save.done();
    }, save.fail);

  const loadFromCloud = () =>
    run(async () => {
      const stored = await loadCloudBackup();
      if (!stored) {
        setHasCloud(false);
        throw new Error(msg('unexpectedError'));
      }
      setBackup(stored);
      // Also clears the error of an earlier try
      restore.show(null);
    }, restore.fail);

  const clearCloud = () => {
    if (!window.confirm(msg('confirmClearCloud'))) return;
    void run(async () => {
      await clearCloudBackup();
      setHasCloud(false);
      restore.done();
    }, restore.fail);
  };

  const applyBackup = () => {
    if (!window.confirm(msg('confirmRestore'))) return;
    void run(async () => {
      const { config: clean, droppedKeys } = parseBackup(backup);
      // A restore that repoints the extension at another server deserves its
      // own confirmation: the Basic-auth header follows the hostname. The
      // fallbacks mirror ConfigStore's defaults, or a key that was never
      // stored would show up as a change (e.g. "port: 0 → 9091").
      const current = await storageGet({
        hostname: '',
        port: 9091,
        ssl: true,
        pathname: '/transmission/rpc',
        webPathname: '',
        login: '',
        authenticationRequired: true,
      });
      const changes = getConnectionChanges(clean, current);
      if (changes.length && !window.confirm(msg('restoreConnectionChanged', changes.join(', ')))) {
        return;
      }
      await storageSet(clean);
      if (droppedKeys.length) {
        // Applied, but not all of it: say so instead of an unqualified tick
        restore.show({
          text: `${msg('restoreSkippedKeys')}: ${droppedKeys.join(', ')}`,
          bad: true,
        });
      } else {
        restore.done();
      }
      await loadConfig();
    }, restore.fail);
  };

  return (
    <>
      <PanelFrame title="backup" hint="backupIncludesCredentials" icon="save">
        <div className="pad">
          <div className="field area">
            <textarea
              aria-label={msg('configData')}
              placeholder={msg('clickLoadConfig')}
              spellCheck={false}
              value={config}
              onChange={(e) => setConfig(e.currentTarget.value)}
            />
          </div>
          <div className="actions">
            <button
              type="button"
              className="button"
              disabled={busy}
              onClick={() => void loadConfig()}
            >
              {msg('loadCurrentConfig')}
            </button>
            <button
              type="button"
              className="button"
              disabled={busy || !config.trim()}
              onClick={() => void saveToCloud()}
            >
              {msg('optSaveInCloud')}
            </button>
            <ReportLine report={save.report} />
          </div>
        </div>
      </PanelFrame>

      <PanelFrame title="restore" hint="restoreHint" icon="route">
        <div className="pad">
          <div className="field area">
            <textarea
              aria-label={msg('restore')}
              placeholder={msg('restorePlaceholder')}
              spellCheck={false}
              value={backup}
              onChange={(e) => setBackup(e.currentTarget.value)}
            />
          </div>
          <div className="actions">
            <button
              type="button"
              className="button"
              disabled={busy || !hasCloud}
              onClick={() => void loadFromCloud()}
            >
              {msg('optGetFromCloud')}
            </button>
            <button
              type="button"
              className="button"
              disabled={busy || !backup.trim()}
              onClick={applyBackup}
            >
              {msg('toRestore')}
            </button>
            <button
              type="button"
              className="button"
              disabled={busy || !hasCloud}
              onClick={clearCloud}
            >
              {msg('optClearCloudStorage')}
            </button>
            <ReportLine report={restore.report} />
          </div>
        </div>
      </PanelFrame>
    </>
  );
};

export default BackupPanels;
