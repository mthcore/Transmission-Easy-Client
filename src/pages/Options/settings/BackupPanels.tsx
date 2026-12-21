import React, { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import getLogger from '../../../tools/getLogger';
import { storageGet, storageSet } from '../../../tools/chromeStorage';
import { parseBackup, readBackup } from '../../../stores/backupText';
import { getConnectionChanges } from '../../../stores/backupSanitize';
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

/**
 * Kept outside the panels: a restore that changes the language remounts the
 * page under them, and the outcome of that restore must still be read
 */
const reports = new Map<string, Report | null>();
const fades = new Map<string, ReturnType<typeof setTimeout>>();
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
let mounted = 0;
/** Leaving the section forgets them; a remount puts the panels back at once */
const useReportsKept = () =>
  useEffect(() => {
    mounted++;
    return () => {
      mounted--;
      queueMicrotask(() => {
        if (mounted) return;
        fades.forEach((timer) => clearTimeout(timer));
        fades.clear();
        reports.clear();
      });
    };
  }, []);
const keep = (name: string, report: Report | null) => {
  reports.set(name, report);
  listeners.forEach((listener) => listener());
};

/** The outcome shown beside a panel's buttons; a success fades, an error stays */
function useReport(name: string) {
  const report = useSyncExternalStore(subscribe, () => reports.get(name) ?? null);

  const show = useCallback(
    (next: Report | null, fading = false) => {
      clearTimeout(fades.get(name));
      fades.delete(name);
      if (fading)
        fades.set(
          name,
          setTimeout(() => keep(name, null), DONE_MS)
        );
      keep(name, next);
    },
    [name]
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

const BackupPanels = () => {
  const [config, setConfig] = useState('');
  const [backup, setBackup] = useState('');
  const [busy, setBusy] = useState(false);
  const [hasCloud, setHasCloud] = useState(false);
  useReportsKept();
  const save = useReport('save');
  const restore = useReport('restore');
  const { fail: failSave } = save;

  const loadConfig = useCallback(async () => {
    try {
      setConfig(await readBackup());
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
      // Edited by hand, the text may no longer read: it must not replace
      // the copy online that does
      parseBackup(config);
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
