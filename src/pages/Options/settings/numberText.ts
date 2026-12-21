import type { NumberSpec } from './settingKeys';
import { getLanguage } from '../../../tools/i18n';

function decimalSeparator(): string {
  try {
    // Latin digits in every locale: they are what parseNumber reads back
    const parts = new Intl.NumberFormat(getLanguage(), { numberingSystem: 'latn' }).formatToParts(
      1.5
    );
    return parts.find((part) => part.type === 'decimal')?.value ?? '.';
  } catch {
    return '.';
  }
}

/** A number as the user writes it, without float noise such as 2.1000000000000001 */
export function formatNumber(value: number): string {
  return String(Math.round(value * 1000) / 1000).replace('.', decimalSeparator());
}

/**
 * Reads a number typed with a comma or a point; NaN for anything else. In a
 * whole-number field either can only be a thousands sign: '1,000' is no 1
 */
export function parseNumber(text: string, spec?: NumberSpec): number {
  const trimmed = text.trim();
  if (spec?.integer && /[.,]/.test(trimmed)) return Number.NaN;
  return /^\d+(?:[.,]\d+)?$/.test(trimmed) ? Number(trimmed.replace(',', '.')) : NaN;
}

export function isInRange(value: number, spec: NumberSpec): boolean {
  return value >= spec.min && value <= spec.max && (!spec.integer || Number.isInteger(value));
}

export const toStored = (value: number, spec: NumberSpec): number =>
  spec.scale === 1 ? value : Math.round(value * spec.scale);

/** Never below the minimum: an older version could store an interval under it */
export const toShown = (stored: number, spec: NumberSpec): number =>
  Math.max(spec.min, stored / spec.scale);
