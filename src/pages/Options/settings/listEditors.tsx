import React, { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { observer } from 'mobx-react';
import callApi from '../../../tools/callApi';
import { kilobytesPerSecond } from '../../../tools/format';
import normalizeFolderPath from '../../../tools/normalizeFolderPath';
import { MAX_SEED_TIME_HOURS, parseTrackerHost } from '../../../tools/seedTimeRules';
import type { SeedTimeRule } from '../../../types/seedTimeLimit';
import { useDraft } from './draftContext';
import { Switch } from './fields';
import Icon, { type IconName } from './icons';
import type { GroupValue } from './settingKeys';
import { getMessage } from '../../../tools/i18n';

const msg = (key: string, value?: string): string => getMessage(key, value);

interface ToolButtonProps {
  icon: IconName;
  name: string;
  disabled?: boolean;
  onClick: () => void;
}

const ToolButton = ({ icon, name, disabled, onClick }: ToolButtonProps) => (
  <button
    type="button"
    className="tool"
    aria-label={name}
    title={name}
    disabled={disabled}
    onClick={onClick}
  >
    <Icon name={icon} size={16} />
  </button>
);

interface ItemProps {
  title: string;
  detail?: string;
  children: ReactNode;
}

const Item = ({ title, detail, children }: ItemProps) => (
  <li className="row item-row">
    <div className="text">
      {title}
      {detail && <div className="hint">{detail}</div>}
    </div>
    <div className="control">{children}</div>
  </li>
);

const Empty = ({ children }: { children: ReactNode }) => <p className="row empty">{children}</p>;

interface AddFormProps {
  error: string;
  disabled?: boolean;
  onSubmit: () => void;
  children: ReactNode;
}

const AddForm = ({ error, disabled, onSubmit, children }: AddFormProps) => (
  <form
    className="row add-form"
    autoComplete="off"
    onSubmit={(e: FormEvent) => {
      e.preventDefault();
      onSubmit();
    }}
  >
    {children}
    <button type="submit" className="button primary" disabled={disabled}>
      {msg('add')}
    </button>
    {error && (
      <p role="alert" className="problem">
        {error}
      </p>
    )}
  </form>
);

interface AddFieldProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  required?: boolean;
  placeholder?: string;
  unit?: string;
  list?: string;
  wide?: boolean;
}

const AddField = ({ label, value, onChange, unit, wide, ...input }: AddFieldProps) => (
  <label className={wide ? 'add-field wide' : 'add-field'}>
    <span>{label}</span>
    <span className="field">
      <input
        type="text"
        spellCheck={false}
        value={value}
        onChange={(e) => onChange(e.currentTarget.value)}
        {...input}
      />
      {unit && <span className="unit">{unit}</span>}
    </span>
  </label>
);

export const FoldersEditor = observer(() => {
  const draft = useDraft();
  const folders = draft.value('folders');
  const [path, setPath] = useState('');
  const [name, setName] = useState('');
  const [error, setError] = useState('');

  const add = () => {
    const folder = { name: name.trim(), path: normalizeFolderPath(path) };
    if (!folder.path) return;
    if (folders.some((other) => other.path === folder.path)) {
      setError(msg('folderAlreadyExists'));
      return;
    }
    draft.set('folders', [...folders, folder]);
    setPath('');
    setName('');
  };

  const move = (index: number, by: 1 | -1) => {
    const next = [...folders];
    const [folder] = next.splice(index, 1);
    next.splice(index + by, 0, folder);
    draft.set('folders', next);
  };

  const remove = (index: number) =>
    draft.set(
      'folders',
      folders.filter((_folder, i) => i !== index)
    );

  return (
    <>
      {folders.length === 0 && <Empty>{msg('foldersEmpty')}</Empty>}
      <ul>
        {folders.map((folder, index) => (
          <Item
            key={`${folder.path} ${folder.name}`}
            title={folder.name || folder.path}
            detail={folder.name ? folder.path : undefined}
          >
            <ToolButton
              icon="up"
              name={`${msg('up')}: ${folder.path}`}
              disabled={index === 0}
              onClick={() => move(index, -1)}
            />
            <ToolButton
              icon="down"
              name={`${msg('down')}: ${folder.path}`}
              disabled={index === folders.length - 1}
              onClick={() => move(index, 1)}
            />
            <ToolButton
              icon="trash"
              name={msg('removeItem', folder.path)}
              onClick={() => remove(index)}
            />
          </Item>
        ))}
      </ul>
      <AddForm error={error} onSubmit={add}>
        <AddField
          wide
          required
          label={msg('folderPath')}
          placeholder="/data/films"
          value={path}
          onChange={(value) => {
            setPath(value);
            setError('');
          }}
        />
        <AddField label={msg('shortName')} value={name} onChange={setName} />
      </AddForm>
    </>
  );
});

const DEFAULT_HOURS = '48';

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
    return window.confirm(msg('seedTimeConfirmUnknown'));
  }
  if (!count) return true;
  return window.confirm(msg('seedTimeConfirmStop', String(count)));
}

export const SeedRulesEditor = observer(() => {
  const draft = useDraft();
  const rules = draft.value('seedTimeLimits');
  const [hosts, setHosts] = useState<string[]>([]);
  const [tracker, setTracker] = useState('');
  const [hours, setHours] = useState(DEFAULT_HOURS);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    callApi<string[]>({ action: 'getSeedTimeTrackers' })
      .then((list) => {
        if (live && Array.isArray(list)) setHosts(list);
      })
      .catch(() => {
        // Only suggestions: typing the host still works
      });
    return () => {
      live = false;
    };
  }, []);

  const add = async () => {
    const host = parseTrackerHost(tracker);
    const count = Number(hours);
    if (!host) {
      setError(msg('seedTimeInvalidTracker'));
      return;
    }
    if (!Number.isInteger(count) || count < 1 || count > MAX_SEED_TIME_HOURS) {
      setError(msg('seedTimeInvalidHours', String(MAX_SEED_TIME_HOURS)));
      return;
    }
    if (rules.some((rule) => rule.tracker === host)) {
      setError(msg('seedTimeDuplicate'));
      return;
    }
    const rule = { tracker: host, hours: count, enabled: true };
    setBusy(true);
    try {
      if (!(await confirmRule(rule))) return;
      // Read again: the list may have changed while the count was running
      draft.set('seedTimeLimits', [...draft.value('seedTimeLimits'), rule]);
      setTracker('');
      setHours(DEFAULT_HOURS);
    } finally {
      setBusy(false);
    }
  };

  const toggle = async (rule: SeedTimeRule, enabled: boolean) => {
    if (enabled && !(await confirmRule({ ...rule, enabled }))) return;
    draft.set(
      'seedTimeLimits',
      draft
        .value('seedTimeLimits')
        .map((other) => (other.tracker === rule.tracker ? { ...other, enabled } : other))
    );
  };

  const remove = (rule: SeedTimeRule) =>
    draft.set(
      'seedTimeLimits',
      rules.filter((other) => other.tracker !== rule.tracker)
    );

  return (
    <>
      {rules.length === 0 && <Empty>{msg('seedTimeNone')}</Empty>}
      <ul>
        {rules.map((rule) => (
          <Item
            key={rule.tracker}
            title={rule.tracker}
            detail={msg('seedTimeRuleHours', String(rule.hours))}
          >
            <Switch
              aria-label={rule.tracker}
              checked={rule.enabled}
              onChange={(e) => void toggle(rule, e.currentTarget.checked)}
            />
            <ToolButton
              icon="trash"
              name={msg('removeItem', rule.tracker)}
              onClick={() => remove(rule)}
            />
          </Item>
        ))}
      </ul>
      <AddForm error={error} disabled={busy} onSubmit={() => void add()}>
        <AddField
          wide
          required
          list="seedTimeTrackers"
          label={msg('seedTimeTracker')}
          placeholder="tracker.example.org"
          value={tracker}
          onChange={(value) => {
            setTracker(value);
            setError('');
          }}
        />
        <datalist id="seedTimeTrackers">
          {hosts.map((host) => (
            <option key={host} value={host} />
          ))}
        </datalist>
        <AddField
          required
          label={msg('seedTimeHours')}
          value={hours}
          onChange={(value) => {
            setHours(value);
            setError('');
          }}
        />
      </AddForm>
    </>
  );
});

const NEW_GROUP: GroupValue = { name: '', down: '', up: '', honorsSessionLimits: true };

interface GroupLimitsProps {
  group: GroupValue;
  onChange: (change: Partial<GroupValue>) => void;
}

const GroupLimits = ({ group, onChange }: GroupLimitsProps) => (
  <>
    <AddField
      label={msg('DT_DOWNLOAD_LIMIT')}
      placeholder={msg('DT_UNLIMITED')}
      unit={kilobytesPerSecond()}
      value={group.down}
      onChange={(down) => onChange({ down: down.trim() })}
    />
    <AddField
      label={msg('DT_UPLOAD_LIMIT')}
      placeholder={msg('DT_UNLIMITED')}
      unit={kilobytesPerSecond()}
      value={group.up}
      onChange={(up) => onChange({ up: up.trim() })}
    />
  </>
);

/**
 * Bandwidth groups (Transmission 4.0+). There is no remove button: the daemon
 * can create and change a group, but has no call to delete one.
 */
export const GroupsEditor = observer(() => {
  const draft = useDraft();
  const [group, setGroup] = useState(NEW_GROUP);
  const [error, setError] = useState('');
  const [loadError, setLoadError] = useState('');

  useEffect(() => {
    let live = true;
    draft.loadGroups().catch((err: Error) => {
      if (live) setLoadError(`${err.name}: ${err.message}`);
    });
    return () => {
      live = false;
    };
  }, [draft]);

  if (!draft.groupsLoaded) {
    return (
      <div className="row empty">
        {loadError ? <p className="problem">{loadError}</p> : <div className="loading-inline" />}
      </div>
    );
  }

  const groups = draft.value('groups');

  const patch = (name: string, change: Partial<GroupValue>) =>
    draft.set(
      'groups',
      groups.map((other) => (other.name === name ? { ...other, ...change } : other))
    );

  const edit = (change: Partial<GroupValue>) => {
    setGroup({ ...group, ...change });
    setError('');
  };

  const add = () => {
    const next = { ...group, name: group.name.trim() };
    if (!next.name) return;
    if (groups.some((other) => other.name === next.name)) {
      setError(msg('groupDuplicate'));
      return;
    }
    if (!/^\d*$/.test(next.down) || !/^\d*$/.test(next.up)) {
      setError(msg('groupSpeedInvalid'));
      return;
    }
    draft.set('groups', [...groups, next]);
    setGroup(NEW_GROUP);
  };

  const problem = draft.problem('groups');

  return (
    <>
      {groups.length === 0 && <Empty>{msg('noGroupsYet')}</Empty>}
      <ul>
        {groups.map((item) => (
          <li key={item.name} className="group-item">
            <div className="row add-form" role="group" aria-label={item.name}>
              <div className="group-name">{item.name}</div>
              <GroupLimits group={item} onChange={(change) => patch(item.name, change)} />
              <label className="inline-switch">
                <Switch
                  checked={item.honorsSessionLimits}
                  onChange={(e) =>
                    patch(item.name, { honorsSessionLimits: e.currentTarget.checked })
                  }
                />
                <span>{msg('honorsSessionLimits')}</span>
              </label>
            </div>
          </li>
        ))}
      </ul>
      {problem && (
        <p role="alert" className="row problem">
          {problem}
        </p>
      )}
      <AddForm error={error} onSubmit={add}>
        <AddField
          wide
          required
          label={msg('bandwidthGroup')}
          value={group.name}
          onChange={(name) => edit({ name })}
        />
        <GroupLimits group={group} onChange={edit} />
      </AddForm>
    </>
  );
});

export const TrackersEditor = observer(() => {
  const draft = useDraft();
  return (
    <div className="pad">
      <div className="field area">
        <textarea
          aria-label={msg('defaultTrackers')}
          placeholder="https://tracker.example.org/announce"
          spellCheck={false}
          value={draft.value('defaultTrackers')}
          onChange={(e) => draft.set('defaultTrackers', e.currentTarget.value)}
        />
      </div>
    </div>
  );
});
