import { describe, expect, it } from 'vitest';
import { monthStart, todayIn } from '@/lib/dates';

describe('todayIn', () => {
  it('returns the calendar date in the given timezone', () => {
    // 19:00 UTC on 1 March is already 2 March in Kolkata (UTC+05:30)
    const instant = new Date('2026-03-01T19:00:00.000Z');
    expect(todayIn('Asia/Kolkata', instant)).toBe('2026-03-02');
    expect(todayIn('UTC', instant)).toBe('2026-03-01');
  });
});

describe('monthStart', () => {
  it.each([
    ['2026-03-31', '2026-03-01'],
    ['2026-12-01', '2026-12-01'],
  ])('%s -> %s', (date, expected) => {
    expect(monthStart(date)).toBe(expected);
  });
});
