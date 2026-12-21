import { getLocale } from './i18n';

const UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
  ['day', 86400],
  ['hour', 3600],
  ['minute', 60],
  ['second', 1],
];

/** "5 min. ago", "in 20 min.", "now", in the language of the interface */
export default function relativeTime(seconds: number): string {
  const format = new Intl.RelativeTimeFormat(getLocale(), { style: 'short', numeric: 'auto' });
  const [unit, size] = UNITS.find(([, length]) => Math.abs(seconds) >= length) ?? UNITS[3];
  return format.format(Math.trunc(seconds / size), unit);
}
