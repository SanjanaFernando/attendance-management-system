import { describe, expect, it } from 'vitest';
import { durationSeconds, toLocalDateTime, toWorkDate } from '../../../src/lib/time.js';

describe('toWorkDate (BR-08, ADR-006)', () => {
  it.each([
    // Asia/Kolkata is UTC+05:30, so the local day starts at 18:30 UTC the day before.
    ['2026-03-01T18:29:59.999Z', 'Asia/Kolkata', '2026-03-01'],
    ['2026-03-01T18:30:00.000Z', 'Asia/Kolkata', '2026-03-02'],
    ['2026-03-01T00:00:00.000Z', 'Asia/Kolkata', '2026-03-01'],
    ['2026-03-01T23:59:59.999Z', 'UTC', '2026-03-01'],
    ['2026-03-02T00:00:00.000Z', 'UTC', '2026-03-02'],
    // Year and month boundaries.
    ['2026-12-31T18:30:00.000Z', 'Asia/Kolkata', '2027-01-01'],
    ['2024-02-28T18:30:00.000Z', 'Asia/Kolkata', '2024-02-29'],
  ])('%s in %s -> %s', (iso, tz, expected) => {
    expect(toWorkDate(new Date(iso), tz)).toBe(expected);
  });

  describe('DST (Europe/London, EC-20)', () => {
    it.each([
      // Winter (GMT, UTC+0)
      ['2026-01-15T23:30:00.000Z', '2026-01-15'],
      // Summer (BST, UTC+1): 23:30 UTC is already the next local day
      ['2026-06-30T23:30:00.000Z', '2026-07-01'],
      // Around the spring-forward night (29 March 2026, 01:00 UTC)
      ['2026-03-28T23:30:00.000Z', '2026-03-28'],
      ['2026-03-29T23:30:00.000Z', '2026-03-30'],
      // Around the fall-back night (25 October 2026, 01:00 UTC)
      ['2026-10-24T23:30:00.000Z', '2026-10-25'],
      ['2026-10-25T23:30:00.000Z', '2026-10-25'],
    ])('%s -> %s', (iso, expected) => {
      expect(toWorkDate(new Date(iso), 'Europe/London')).toBe(expected);
    });
  });

  it('always returns zero-padded YYYY-MM-DD', () => {
    expect(toWorkDate(new Date('2026-01-05T06:00:00.000Z'), 'Asia/Kolkata')).toMatch(
      /^\d{4}-\d{2}-\d{2}$/,
    );
    expect(toWorkDate(new Date('2026-01-05T06:00:00.000Z'), 'Asia/Kolkata')).toBe('2026-01-05');
  });

  it('throws on an invalid Date', () => {
    expect(() => toWorkDate(new Date('nope'), 'UTC')).toThrow(RangeError);
  });

  it('throws on an unknown timezone', () => {
    expect(() => toWorkDate(new Date(), 'Mars/Olympus')).toThrow(RangeError);
  });
});

describe('durationSeconds (BR-09)', () => {
  const at = (iso: string) => new Date(iso);

  it('returns whole seconds, rounding down', () => {
    expect(durationSeconds(at('2026-03-02T03:32:00.000Z'), at('2026-03-02T07:30:15.999Z'))).toBe(
      14_295,
    );
  });

  it('is 0 for an instant check-out (EC-07)', () => {
    expect(durationSeconds(at('2026-03-02T03:32:00.000Z'), at('2026-03-02T03:32:00.400Z'))).toBe(0);
  });

  it('spans midnight and days (EC-06, EC-08)', () => {
    expect(durationSeconds(at('2026-03-01T18:20:00.000Z'), at('2026-03-01T18:50:00.000Z'))).toBe(
      1800,
    );
    expect(durationSeconds(at('2026-03-01T00:00:00.000Z'), at('2026-03-04T00:00:00.000Z'))).toBe(
      259_200,
    );
  });
});

describe('toLocalDateTime', () => {
  it.each([
    ['2026-03-02T03:32:00.000Z', 'Asia/Kolkata', '2026-03-02 09:02'],
    // Midnight is 00, never 24 (hourCycle h23).
    ['2026-03-01T18:30:00.000Z', 'Asia/Kolkata', '2026-03-02 00:00'],
    ['2026-03-01T23:59:59.999Z', 'UTC', '2026-03-01 23:59'],
    // London DST starts 2026-03-29 01:00 UTC.
    ['2026-03-29T00:30:00.000Z', 'Europe/London', '2026-03-29 00:30'],
    ['2026-03-29T01:30:00.000Z', 'Europe/London', '2026-03-29 02:30'],
  ])('%s in %s → %s', (iso, tz, expected) => {
    expect(toLocalDateTime(new Date(iso), tz)).toBe(expected);
  });

  it('rejects an invalid Date', () => {
    expect(() => toLocalDateTime(new Date('nope'), 'UTC')).toThrow(RangeError);
  });
});
