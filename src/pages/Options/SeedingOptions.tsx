import React, { useCallback, useEffect, useState, type FormEvent } from 'react';
import { observer } from 'mobx-react';
import { useOptionsPage } from '../../hooks/useOptionsPage';
import callApi from '../../tools/callApi';
import { MAX_SEED_TIME_HOURS, parseTrackerHost } from '../../tools/seedTimeRules';
import type { SeedTimeRule } from '../../types/seedTimeLimit';

interface ConfigStore {
  seedTimeLimits: SeedTimeRule[];
  setOptions: (options: Record<string, unknown>) => unknown;
}

const DEFAULT_HOURS = 48;

/**
 * Turning a rule on can stop torrents at once: those that already seeded
 * longer. Say how many first, and let the user back out.
 */
async function confirmRule(rule: SeedTimeRule): Promise<boolean> {
  let count: number;
  try {
    count = await callApi<number>({ action: 'previewSeedTimeRule', rule });
  } catch {
    // No daemon to count with: still warn, without a number
    return window.confirm(chrome.i18n.getMessage('seedTimeConfirmUnknown'));
  }
  if (!count) return true;
  return window.confirm(chrome.i18n.getMessage('seedTimeConfirmStop', String(count)));
}

const SeedingOptions = observer(() => {
  const { configStore } = useOptionsPage<ConfigStore>();
  const rules = configStore.seedTimeLimits.map((rule) => ({
    tracker: rule.tracker,
    hours: rule.hours,
    enabled: rule.enabled,
  }));

  const [trackers, setTrackers] = useState<string[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    callApi<string[]>({ action: 'getSeedTimeTrackers' })
      .then((hosts) => {
        if (live && Array.isArray(hosts)) setTrackers(hosts);
      })
      .catch(() => {
        // Only suggestions: typing the host still works
      });
    return () => {
      live = false;
    };
  }, []);

  const save = useCallback(
    (next: SeedTimeRule[]) => configStore.setOptions({ seedTimeLimits: next }),
    [configStore]
  );

  const handleSubmit = useCallback(
    async (e: FormEvent<HTMLFormElement>) => {
      e.preventDefault();
      const form = e.currentTarget;
      const trackerField = form.elements.namedItem('tracker') as HTMLInputElement;
      const hoursField = form.elements.namedItem('hours') as HTMLInputElement;

      const tracker = parseTrackerHost(trackerField.value);
      if (!tracker) {
        setError(chrome.i18n.getMessage('seedTimeInvalidTracker'));
        return;
      }
      const hours = Number(hoursField.value);
      if (!Number.isInteger(hours) || hours < 1 || hours > MAX_SEED_TIME_HOURS) {
        setError(chrome.i18n.getMessage('seedTimeInvalidHours', String(MAX_SEED_TIME_HOURS)));
        return;
      }
      if (rules.some((rule) => rule.tracker === tracker)) {
        setError(chrome.i18n.getMessage('seedTimeDuplicate'));
        return;
      }
      setError('');

      const rule = { tracker, hours, enabled: true };
      setBusy(true);
      try {
        if (!(await confirmRule(rule))) return;
        save([...rules, rule]);
        trackerField.value = '';
        hoursField.value = String(DEFAULT_HOURS);
      } finally {
        setBusy(false);
      }
    },
    [rules, save]
  );

  const handleToggle = useCallback(
    async (index: number, enabled: boolean) => {
      const rule = { ...rules[index], enabled };
      if (enabled && !(await confirmRule(rule))) return;
      save(rules.map((current, i) => (i === index ? rule : current)));
    },
    [rules, save]
  );

  const handleRemove = useCallback(
    (index: number) => save(rules.filter((_rule, i) => i !== index)),
    [rules, save]
  );

  return (
    <div className="page seeding">
      <h2>{chrome.i18n.getMessage('optSeeding')}</h2>
      <div className="dir-manager">
        <h3>{chrome.i18n.getMessage('seedTimeTitle')}</h3>
        <p className="section-hint">{chrome.i18n.getMessage('seedTimeHint')}</p>
        <form onSubmit={handleSubmit} autoComplete="off" className="dir-form seed-time-form">
          <div className="dir-form-row">
            <input
              name="tracker"
              type="text"
              required
              list="seedTimeTrackers"
              onChange={() => setError('')}
              placeholder={chrome.i18n.getMessage('seedTimeTracker')}
              aria-label={chrome.i18n.getMessage('seedTimeTracker')}
            />
            <datalist id="seedTimeTrackers">
              {trackers.map((host) => (
                <option key={host} value={host} />
              ))}
            </datalist>
            <input
              name="hours"
              type="number"
              required
              min={1}
              max={MAX_SEED_TIME_HOURS}
              step={1}
              defaultValue={DEFAULT_HOURS}
              onChange={() => setError('')}
              title={chrome.i18n.getMessage('seedTimeHours')}
              aria-label={chrome.i18n.getMessage('seedTimeHours')}
            />
            <button type="submit" disabled={busy}>
              {chrome.i18n.getMessage('add')}
            </button>
          </div>
          {error && <p className="red">{error}</p>}
        </form>
        {rules.length ? (
          <ul className="seed-time-rules">
            {rules.map((rule, index) => (
              <li key={rule.tracker}>
                <label>
                  <input
                    type="checkbox"
                    checked={rule.enabled}
                    onChange={(e) => handleToggle(index, e.currentTarget.checked)}
                  />
                  <span className="seed-time-tracker">{rule.tracker}</span>
                  <span className="seed-time-hours">
                    {chrome.i18n.getMessage('seedTimeRuleHours', String(rule.hours))}
                  </span>
                </label>
                <button
                  type="button"
                  onClick={() => handleRemove(index)}
                  title={chrome.i18n.getMessage('ML_REMOVE')}
                  aria-label={chrome.i18n.getMessage('ML_REMOVE')}
                >
                  ✕
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="section-hint">{chrome.i18n.getMessage('seedTimeNone')}</p>
        )}
      </div>
    </div>
  );
});

export default SeedingOptions;
