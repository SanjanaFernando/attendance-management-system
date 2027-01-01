export type CsvCell = string | number | boolean | null;

/** Characters that make spreadsheet apps treat a cell as a formula (OWASP "CSV injection"). */
const FORMULA_START = /^[=+\-@\t\r]/;

/**
 * One CSV field (RFC 4180). Text that a spreadsheet would run as a formula gets a leading apostrophe,
 * so a name like `=HYPERLINK(...)` is shown as text. Only strings are guarded: numbers and booleans
 * come from the server, never from user input.
 */
export function csvField(value: CsvCell): string {
  if (value === null) return '';
  if (typeof value !== 'string') return String(value);
  const text = FORMULA_START.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

/**
 * A complete CSV document: CRLF line endings (RFC 4180) and a UTF-8 byte order mark, without which
 * Excel misreads non-ASCII names.
 */
/** UTF-8 byte order mark, written as an escape so the source has no invisible characters. */
const BOM = String.fromCharCode(0xfeff);

export function toCsv(header: readonly string[], rows: readonly (readonly CsvCell[])[]): string {
  const lines = [header, ...rows].map((cells) => cells.map(csvField).join(','));
  return `${BOM}${lines.join('\r\n')}\r\n`;
}
