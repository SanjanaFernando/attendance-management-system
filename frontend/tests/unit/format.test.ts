import { describe, expect, it } from 'vitest';
import {
  elapsedSeconds,
  formatClock,
  formatDuration,
  formatTime,
  formatWorkDate,
} from '@/lib/format';

describe('formatTime', () => {
  it('shows the time in the company timezone, not the browser’s', () => {
    // 03:32 UTC is 09:02 in Kolkata (UTC+05:30)
    expect(formatTime('2026-03-02T03:32:00.000Z', 'Asia/Kolkata')).toBe('09:02');
    expect(formatTime('2026-03-02T03:32:00.000Z', 'UTC')).toBe('03:32');
  });

  it('uses a 24-hour clock', () => {
    expect(formatTime('2026-03-02T12:30:00.000Z', 'Asia/Kolkata')).toBe('18:00');
  });
});

describe('formatWorkDate', () => {
  it('formats the calendar date without shifting it by any timezone', () => {
    expect(formatWorkDate('2026-03-02')).toBe('Mon, 2 Mar 2026');
    expect(formatWorkDate('2026-12-31')).toBe('Thu, 31 Dec 2026');
  });
});

describe('formatDuration', () => {
  it.each([
    [0, '0m'],
    [59, '0m'],
    [60, '1m'],
    [45 * 60, '45m'],
    [3600, '1h 00m'],
    [8 * 3600 + 5 * 60 + 59, '8h 05m'],
    [14_295, '3h 58m'],
    [27 * 3600, '27h 00m'],
    [-5, '0m'],
  ])('%d s -> %s', (seconds, text) => {
    expect(formatDuration(seconds)).toBe(text);
  });
});

describe('formatClock', () => {
  it.each([
    [0, '0:00:00'],
    [249, '0:04:09'],
    [45_000, '12:30:00'],
    [-3, '0:00:00'],
  ])('%d s -> %s', (seconds, text) => {
    expect(formatClock(seconds)).toBe(text);
  });
});

describe('elapsedSeconds', () => {
  const since = '2026-03-02T03:00:00.000Z';
  it('counts whole seconds since the instant', () => {
    expect(elapsedSeconds(since, Date.parse('2026-03-02T03:00:59.900Z'))).toBe(59);
  });
  it('never goes negative when the client clock is behind the server', () => {
    expect(elapsedSeconds(since, Date.parse('2026-03-02T02:59:00.000Z'))).toBe(0);
  });
});
