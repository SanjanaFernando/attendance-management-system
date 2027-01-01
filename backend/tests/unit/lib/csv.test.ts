import { describe, expect, it } from 'vitest';
import { csvField, toCsv } from '../../../src/lib/csv.js';

describe('csvField (RFC 4180 + CSV-injection guard)', () => {
  it.each([
    ['plain', 'plain'],
    ['with, comma', '"with, comma"'],
    ['say "hi"', '"say ""hi"""'],
    ['two\nlines', '"two\nlines"'],
    ['', ''],
  ])('%j → %j', (input, expected) => {
    expect(csvField(input)).toBe(expected);
  });

  it.each(['=1+1', '+1', '-1', '@SUM(A1)', '\tx', '\rx', '=HYPERLINK("http://x","y")'])(
    'neutralises formula-like text %j with a leading apostrophe',
    (input) => {
      expect(csvField(input).replace(/^"/, '').startsWith("'")).toBe(true);
    },
  );

  it('quotes a guarded value that also needs quoting', () => {
    expect(csvField('=A1,B1')).toBe(`"'=A1,B1"`);
  });

  it('writes numbers, booleans and null without guarding', () => {
    expect([csvField(-5), csvField(0), csvField(true), csvField(null)]).toEqual([
      '-5',
      '0',
      'true',
      '',
    ]);
  });
});

describe('toCsv', () => {
  it('starts with a UTF-8 BOM and uses CRLF line endings', () => {
    expect(
      toCsv(
        ['a', 'b'],
        [
          [1, 'x'],
          [2, null],
        ],
      ),
    ).toBe('\uFEFFa,b\r\n1,x\r\n2,\r\n');
  });

  it('writes only the header for no rows', () => {
    expect(toCsv(['a'], [])).toBe('\uFEFFa\r\n');
  });
});
