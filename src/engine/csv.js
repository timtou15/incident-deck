/**
 * CSV export with spreadsheet formula-injection protection (OWASP "CSV Injection").
 * A cell starting with = + - @ (or a tab / carriage return) would run as a formula
 * in Excel or Sheets, so it is prefixed with a single quote. Plain negative numbers
 * are numbers, not text, and are left as they are.
 */
const DANGEROUS = /^[=+\-@\t\r]/;

export function sanitizeCell(value) {
  if (value == null) return '';
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : '';
  let text = String(value);
  if (DANGEROUS.test(text)) text = `'${text}`;
  if (/[",\n\r;]/.test(text)) text = `"${text.replace(/"/g, '""')}"`;
  return text;
}

export function toCsv(headers, rows) {
  return [headers, ...rows].map((row) => row.map(sanitizeCell).join(',')).join('\r\n');
}
