import React, { useState, type InputHTMLAttributes, type ReactNode } from 'react';
import { observer } from 'mobx-react';
import { useDraft, useRow } from './draftContext';
import { NUMBERS, type KeysOf, type NumberKey } from './settingKeys';
import { parseNumber } from './numberText';
import { badgeToHex, hexToBadge } from './badgeColor';
import Icon from './icons';
import { getMessage } from '../../../tools/i18n';

const msg = (key: string): string => getMessage(key);

const classes = (...names: (string | false | undefined)[]): string =>
  names.filter(Boolean).join(' ');

/** Minutes after midnight, as the daemon keeps a time of day */
const minutesToTime = (minutes: number): string =>
  `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;

export const Switch = (props: InputHTMLAttributes<HTMLInputElement>) => (
  <span className="switch">
    <input type="checkbox" role="switch" {...props} />
    <i aria-hidden="true" />
  </span>
);

interface SwitchFieldProps {
  name: KeysOf<boolean>;
}

export const SwitchField = observer(({ name }: SwitchFieldProps) => {
  const draft = useDraft();
  const row = useRow();
  return (
    <Switch
      id={row.control}
      aria-describedby={row.hint}
      checked={draft.value(name)}
      onChange={(e) => draft.set(name, e.currentTarget.checked)}
    />
  );
});

type TextKey = Exclude<KeysOf<string>, NumberKey>;

interface FieldProps {
  /** Names the field when it shares its row with a switch, which has the label */
  label?: string;
  /** A button joined to the end of the field */
  end?: ReactNode;
}

interface TextFieldProps extends FieldProps {
  name: TextKey;
  placeholder?: string;
}

export const TextField = observer(({ name, label, placeholder, end }: TextFieldProps) => {
  const draft = useDraft();
  const row = useRow();
  return (
    <span className="field wide">
      <input
        type="text"
        id={label ? undefined : row.control}
        aria-label={label}
        aria-describedby={row.hint}
        spellCheck={false}
        autoComplete="off"
        placeholder={placeholder}
        value={draft.value(name)}
        onChange={(e) => draft.set(name, e.currentTarget.value)}
      />
      {end}
    </span>
  );
});

export const PasswordField = observer(({ name }: { name: TextKey }) => {
  const draft = useDraft();
  const row = useRow();
  const [shown, setShown] = useState(false);
  const toggleName = msg(shown ? 'hidePassword' : 'showPassword');
  return (
    <span className="field wide">
      <input
        type={shown ? 'text' : 'password'}
        id={row.control}
        aria-describedby={row.hint}
        spellCheck={false}
        autoComplete="off"
        value={draft.value(name)}
        onChange={(e) => draft.set(name, e.currentTarget.value)}
      />
      <button
        type="button"
        className="inset eye"
        aria-label={toggleName}
        title={toggleName}
        onClick={() => setShown(!shown)}
      >
        <Icon name={shown ? 'eyeOff' : 'eye'} size={18} />
      </button>
    </span>
  );
});

interface NumberFieldProps extends FieldProps {
  name: NumberKey;
  unit?: string;
}

export const NumberField = observer(({ name, label, unit, end }: NumberFieldProps) => {
  const draft = useDraft();
  const row = useRow();
  const spec = NUMBERS[name];
  const { min, max } = spec;
  const text = draft.text(name);
  const value = parseNumber(text, spec);
  const invalid = draft.problem(name) !== '';
  return (
    <span className={classes('field number', invalid && 'invalid')}>
      <button
        type="button"
        className="inset"
        aria-label={msg('decrease')}
        disabled={value <= min}
        onClick={() => draft.step(name, -1)}
      >
        <Icon name="minus" size={14} />
      </button>
      {/* Text, not type=number: that one hides what was typed as soon as it is
          not a number, and refuses the comma half the languages here use */}
      <input
        type="text"
        inputMode="decimal"
        autoComplete="off"
        id={label ? undefined : row.control}
        aria-label={label}
        aria-describedby={row.hint}
        aria-invalid={invalid}
        value={text}
        onChange={(e) => draft.setText(name, e.currentTarget.value)}
        onKeyDown={(e) => {
          if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
          e.preventDefault();
          draft.step(name, e.key === 'ArrowUp' ? 1 : -1);
        }}
      />
      {unit && <span className="unit">{unit}</span>}
      <button
        type="button"
        className="inset"
        aria-label={msg('increase')}
        disabled={value >= max}
        onClick={() => draft.step(name, 1)}
      >
        <Icon name="plus" size={14} />
      </button>
      {end}
    </span>
  );
});

/** Host and port, side by side in one box */
export const AddressField = observer(() => {
  const draft = useDraft();
  const row = useRow();
  const badHost = draft.problem('hostname') !== '';
  const badPort = draft.problem('port') !== '';
  return (
    <span className={classes('field wide', (badHost || badPort) && 'invalid')}>
      <input
        type="text"
        id={row.control}
        aria-label={msg('PRS_COL_IP')}
        aria-describedby={row.hint}
        aria-invalid={badHost}
        spellCheck={false}
        autoComplete="off"
        placeholder="127.0.0.1"
        value={draft.value('hostname')}
        onChange={(e) => draft.set('hostname', e.currentTarget.value)}
        // A pasted URL splits over the fields as soon as the user moves on
        onBlur={() => draft.normalizeAddress()}
      />
      <input
        type="text"
        className="port"
        inputMode="numeric"
        autoComplete="off"
        aria-label={msg('PRS_COL_PORT')}
        aria-describedby={row.hint}
        aria-invalid={badPort}
        value={draft.text('port')}
        onChange={(e) => draft.setText('port', e.currentTarget.value)}
      />
    </span>
  );
});

interface ChoiceFieldProps {
  name: TextKey;
  options: { value: string; label: string }[];
}

export const ChoiceField = observer(({ name, options }: ChoiceFieldProps) => {
  const draft = useDraft();
  const row = useRow();
  const current = draft.value(name);
  return (
    <span className="choice" role="radiogroup" aria-labelledby={row.label}>
      {options.map(({ value, label }) => (
        <label key={value}>
          <input
            type="radio"
            name={name}
            value={value}
            checked={current === value}
            onChange={() => draft.set(name, value)}
          />
          <span>{msg(label)}</span>
        </label>
      ))}
    </span>
  );
});

export const ColorField = observer(() => {
  const draft = useDraft();
  const row = useRow();
  const stored = draft.value('badgeColor');
  const hex = badgeToHex(stored);
  return (
    <span className="field color">
      <span aria-hidden="true" className="swatch" style={{ backgroundColor: hex }} />
      <span aria-hidden="true" className="hex">
        {hex.toUpperCase()}
      </span>
      <input
        type="color"
        id={row.control}
        value={hex}
        onChange={(e) => draft.set('badgeColor', hexToBadge(e.currentTarget.value, stored))}
      />
    </span>
  );
});

export const ScheduleField = observer(() => {
  const draft = useDraft();
  const time = (name: 'altSpeedTimeBegin' | 'altSpeedTimeEnd') => (
    <input
      type="time"
      aria-label={msg(name)}
      value={minutesToTime(Number(draft.value(name)))}
      onChange={(e) => {
        const [hours, minutes] = e.currentTarget.value.split(':').map(Number);
        // Empty while a part of the time is being retyped
        if (Number.isFinite(hours) && Number.isFinite(minutes)) {
          draft.set(name, hours * 60 + minutes);
        }
      }}
    />
  );
  return (
    <span className="field time">
      {time('altSpeedTimeBegin')}
      <span aria-hidden="true" className="dash">
        –
      </span>
      {time('altSpeedTimeEnd')}
    </span>
  );
});

/** The daemon's bitfield, Sunday being bit 1; shown from Monday */
const DAYS = [
  { bit: 2, label: 'dayMonday' },
  { bit: 4, label: 'dayTuesday' },
  { bit: 8, label: 'dayWednesday' },
  { bit: 16, label: 'dayThursday' },
  { bit: 32, label: 'dayFriday' },
  { bit: 64, label: 'daySaturday' },
  { bit: 1, label: 'daySunday' },
] as const;

export const DaysField = observer(() => {
  const draft = useDraft();
  const row = useRow();
  const days = Number(draft.value('altSpeedTimeDay'));
  return (
    <span className="days" role="group" aria-labelledby={row.label}>
      {DAYS.map(({ bit, label }) => (
        <label key={label}>
          <input
            type="checkbox"
            checked={(days & bit) !== 0}
            onChange={() => draft.set('altSpeedTimeDay', days ^ bit)}
          />
          <span>{msg(label)}</span>
        </label>
      ))}
    </span>
  );
});
