import type { SeedTimeRule } from '../types/seedTimeLimit';

/** A year: past that a limit is a typo, and hours * 3600 stays exact */
export const MAX_SEED_TIME_HOURS = 24 * 365;

const HOST = /^[a-z0-9-]+(\.[a-z0-9-]+)*$/;

export function isSeedTimeRule(value: unknown): value is SeedTimeRule {
  if (typeof value !== 'object' || value === null) return false;
  const rule = value as Record<string, unknown>;
  return (
    typeof rule.tracker === 'string' &&
    HOST.test(rule.tracker) &&
    typeof rule.hours === 'number' &&
    Number.isInteger(rule.hours) &&
    rule.hours >= 1 &&
    rule.hours <= MAX_SEED_TIME_HOURS &&
    typeof rule.enabled === 'boolean'
  );
}

/** Normalise what the user typed: a host, or a pasted announce URL */
export function parseTrackerHost(input: string): string | null {
  const text = input.trim().toLowerCase();
  if (!text) return null;
  let host = text;
  if (text.includes('/') || text.includes(':')) {
    try {
      host = new URL(text.includes('://') ? text : `http://${text}`).hostname;
    } catch {
      return null;
    }
  }
  host = host.replace(/\.$/, '');
  return HOST.test(host) ? host : null;
}

/** Host of an announce URL, or null for one that does not parse */
export function announceHost(announce: string): string | null {
  try {
    const host = new URL(announce).hostname.toLowerCase().replace(/\.$/, '');
    return host || null;
  } catch {
    return null;
  }
}

/** A rule for "example.org" covers "tracker.example.org", not "badexample.org" */
export function hostMatches(host: string, tracker: string): boolean {
  return host === tracker || host.endsWith(`.${tracker}`);
}

/**
 * The limit, in seconds, that applies to a torrent announcing to these hosts:
 * the shortest among the enabled rules that cover one of them, or null.
 */
export function seedTimeLimitFor(hosts: string[], rules: SeedTimeRule[]): number | null {
  let hours: number | null = null;
  for (const rule of rules) {
    if (!rule.enabled) continue;
    if (!hosts.some((host) => hostMatches(host, rule.tracker))) continue;
    if (hours === null || rule.hours < hours) hours = rule.hours;
  }
  return hours === null ? null : hours * 3600;
}
