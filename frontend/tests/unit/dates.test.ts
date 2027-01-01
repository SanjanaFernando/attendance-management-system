import { describe, expect, it } from 'vitest';
import { addMonths, monthEnd, monthRange, monthStart, todayIn } from '@/lib/dates';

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

describe('monthEnd', () => {
  it.each([
    ['2026-01-15', '2026-01-31'],
    ['2026-02-01', '2026-02-28'],
    ['2028-02-10', '2028-02-29'],
    ['2026-04', '2026-04-30'],
    ['2026-12-31', '2026-12-31'],
  ])('%s -> %s', (date, expected) => {
    expect(monthEnd(date)).toBe(expected);
  });
});

describe('addMonths', () => {
  it.each([
    ['2027-01', -1, '2026-12'],
    ['2026-12', 1, '2027-01'],
    ['2026-03', 0, '2026-03'],
    ['2026-03', -14, '2025-01'],
  ])('%s %i -> %s', (ym, delta, expected) => {
    expect(addMonths(ym, delta)).toBe(expected);
  });
});

describe('monthRange', () => {
  it('covers a whole past month', () => {
    expect(monthRange('2026-02', '2026-03-10')).toEqual({ from: '2026-02-01', to: '2026-02-28' });
  });

  it('stops at today in the current month', () => {
    expect(monthRange('2026-03', '2026-03-10')).toEqual({ from: '2026-03-01', to: '2026-03-10' });
  });
});
