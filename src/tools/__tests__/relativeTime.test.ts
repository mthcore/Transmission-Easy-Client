import { describe, expect, it, vi } from 'vitest';

vi.mock('../i18n', () => ({ getLocale: () => 'en' }));

import relativeTime from '../relativeTime';

describe('relativeTime', () => {
  it.each([
    [0, 'now'],
    [-45, '45 sec. ago'],
    [-119, '1 min. ago'],
    [1800, 'in 30 min.'],
    [7300, 'in 2 hr.'],
    [-3 * 86400, '3 days ago'],
  ])('%i seconds reads "%s"', (seconds, expected) => {
    expect(relativeTime(seconds)).toBe(expected);
  });
});
