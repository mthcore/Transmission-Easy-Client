import { describe, it, expect } from 'vitest';
import {
  MAX_SEED_TIME_HOURS,
  announceHost,
  hostMatches,
  isSeedTimeRule,
  parseTrackerHost,
  seedTimeLimitFor,
} from '../seedTimeRules';

describe('parseTrackerHost', () => {
  it('takes a bare host, lowercased', () => {
    expect(parseTrackerHost('  Tracker.Example.org ')).toBe('tracker.example.org');
  });

  it('takes the host out of a pasted announce URL, passkey and port included', () => {
    expect(parseTrackerHost('https://tracker.example.org:443/abc123/announce')).toBe(
      'tracker.example.org'
    );
    expect(parseTrackerHost('udp://open.example.org:6969')).toBe('open.example.org');
    expect(parseTrackerHost('tracker.example.org/announce')).toBe('tracker.example.org');
  });

  it('writes a host in another script the way its announce URLs give it', () => {
    const host = parseTrackerHost('Трекер.рф');
    expect(host).toBe(announceHost('https://трекер.рф/announce'));
    expect(seedTimeLimitFor([host ?? ''], [{ tracker: host ?? '', hours: 1, enabled: true }])).toBe(
      3600
    );
    expect(isSeedTimeRule({ tracker: host, hours: 1, enabled: true })).toBe(true);
  });

  it('takes a tracker known by its IPv6 address, with or without brackets', () => {
    const announced = announceHost('http://[2001:db8::1]:6969/announce');
    expect(parseTrackerHost('2001:DB8::1')).toBe(announced);
    expect(parseTrackerHost('http://[2001:db8::1]:6969/announce')).toBe(announced);
    expect(isSeedTimeRule({ tracker: announced, hours: 1, enabled: true })).toBe(true);
  });

  it('drops a trailing dot', () => {
    expect(parseTrackerHost('example.org.')).toBe('example.org');
  });

  it('refuses what is not a host', () => {
    expect(parseTrackerHost('')).toBeNull();
    expect(parseTrackerHost('not a host')).toBeNull();
    expect(parseTrackerHost('http://')).toBeNull();
  });
});

describe('announceHost', () => {
  it('reads the host of an announce URL', () => {
    expect(announceHost('http://Tracker.Example.org:80/announce')).toBe('tracker.example.org');
  });

  it('returns null for one that does not parse', () => {
    expect(announceHost('garbage')).toBeNull();
  });
});

describe('hostMatches', () => {
  it('covers the host itself and its subdomains', () => {
    expect(hostMatches('example.org', 'example.org')).toBe(true);
    expect(hostMatches('tracker.example.org', 'example.org')).toBe(true);
  });

  it('does not cover a host that only ends with the same letters', () => {
    expect(hostMatches('badexample.org', 'example.org')).toBe(false);
    expect(hostMatches('example.org', 'tracker.example.org')).toBe(false);
  });
});

describe('seedTimeLimitFor', () => {
  const rules = [
    { tracker: 'example.org', hours: 72, enabled: true },
    { tracker: 'fast.example.org', hours: 24, enabled: true },
    { tracker: 'other.net', hours: 1, enabled: false },
  ];

  it('is the shortest enabled rule that covers one of the hosts, in seconds', () => {
    expect(seedTimeLimitFor(['fast.example.org'], rules)).toBe(24 * 3600);
    expect(seedTimeLimitFor(['slow.example.org'], rules)).toBe(72 * 3600);
  });

  it('is null when no enabled rule applies', () => {
    expect(seedTimeLimitFor(['other.net'], rules)).toBeNull();
    expect(seedTimeLimitFor([], rules)).toBeNull();
  });
});

describe('isSeedTimeRule', () => {
  it('accepts a well-formed rule', () => {
    expect(isSeedTimeRule({ tracker: 'example.org', hours: 48, enabled: true })).toBe(true);
  });

  it.each([
    null,
    'example.org',
    { tracker: 'Example.org', hours: 48, enabled: true },
    { tracker: 'example.org', hours: 0, enabled: true },
    { tracker: 'example.org', hours: 1.5, enabled: true },
    { tracker: 'example.org', hours: MAX_SEED_TIME_HOURS + 1, enabled: true },
    { tracker: 'example.org', hours: 48, enabled: 'yes' },
    { tracker: 'example.org', hours: '48', enabled: true },
  ])('refuses %j', (value) => {
    expect(isSeedTimeRule(value)).toBe(false);
  });
});
