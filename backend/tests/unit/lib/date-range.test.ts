import { describe, expect, it } from 'vitest';
import { addDays, daysInclusive, resolveDateRange } from '../../../src/lib/date-range.js';
import { AppError } from '../../../src/lib/errors.js';

describe('addDays', () => {
  it.each([
    ['2026-03-31', 1, '2026-04-01'],
    ['2026-03-01', -1, '2026-02-28'],
    ['2024-03-01', -1, '2024-02-29'],
    ['2026-12-31', 1, '2027-01-01'],
    ['2026-03-31', -29, '2026-03-02'],
  ])('%s %+d -> %s', (date, days, expected) => {
    expect(addDays(date, days)).toBe(expected);
  });
});

describe('daysInclusive', () => {
  it('counts both ends', () => {
    expect(daysInclusive('2026-03-01', '2026-03-01')).toBe(1);
    expect(daysInclusive('2026-03-01', '2026-03-31')).toBe(31);
    expect(daysInclusive('2024-01-01', '2024-12-31')).toBe(366);
  });
});

function issue(fn: () => unknown): { path: string; message: string } | undefined {
  try {
    fn();
  } catch (err) {
    expect(err).toBeInstanceOf(AppError);
    expect((err as AppError).code).toBe('VALIDATION_ERROR');
    return ((err as AppError).details as { path: string; message: string }[])[0];
  }
  return undefined;
}

describe('resolveDateRange', () => {
  const today = '2026-03-31';

  it('defaults to the last 30 days ending today', () => {
    expect(resolveDateRange({}, today)).toEqual({ from: '2026-03-02', to: '2026-03-31' });
  });

  it('defaults from to 30 days ending at a given to', () => {
    expect(resolveDateRange({ to: '2026-02-15' }, today)).toEqual({
      from: '2026-01-17',
      to: '2026-02-15',
    });
  });

  it('defaults to to today when only from is given', () => {
    expect(resolveDateRange({ from: '2026-01-01' }, today)).toEqual({
      from: '2026-01-01',
      to: '2026-03-31',
    });
  });

  it('keeps an explicit range, including a single day', () => {
    expect(resolveDateRange({ from: '2026-03-05', to: '2026-03-05' }, today)).toEqual({
      from: '2026-03-05',
      to: '2026-03-05',
    });
  });

  it('allows exactly 366 days', () => {
    expect(() => resolveDateRange({ from: '2024-01-01', to: '2024-12-31' }, today)).not.toThrow();
  });

  it('rejects from after to (EC-17)', () => {
    expect(issue(() => resolveDateRange({ from: '2026-03-10', to: '2026-03-09' }, today))).toEqual({
      path: 'query.from',
      message: 'must not be after to',
    });
  });

  it('rejects from in the future when to defaults to today', () => {
    expect(issue(() => resolveDateRange({ from: '2026-04-01' }, today))?.path).toBe('query.from');
  });

  it('rejects a range longer than 366 days (EC-17)', () => {
    expect(issue(() => resolveDateRange({ from: '2025-01-01', to: '2026-01-02' }, today))).toEqual({
      path: 'query.to',
      message: 'range must not exceed 366 days',
    });
  });
});
