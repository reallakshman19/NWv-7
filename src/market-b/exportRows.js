/** Puts the rows on screen into a file. */
const cell = value => {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number') return Number.isFinite(value) ? String(Math.round(value * 1e6) / 1e6) : '';
  // A spreadsheet runs text that starts like a formula, so mark it as text.
  const text = /^[=+\-@\t\r]/.test(value) ? "'" + value : String(value);
  return /[",\n\r]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
};
export const toCsv = (columns, rows) => '\uFEFF' + [columns.map(column => cell(column.label)), ...rows.map(row => columns.map(column => cell(column.get(row))))].map(line => line.join(',')).join('\r\n') + '\r\n';
export const toJson = (columns, rows) => JSON.stringify(rows.map(row => Object.fromEntries(columns.map(column => [column.label, column.get(row) ?? null]))), null, 2);

/** Columns for rows that are plain lists of values. */
export const plainColumns = labels => labels.map((label, index) => ({ label, get: row => row[index] }));

export function saveRows(name, kind, columns, rows) {
  const text = kind === 'csv' ? toCsv(columns, rows) : toJson(columns, rows);
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([text], { type: kind === 'csv' ? 'text/csv;charset=utf-8' : 'application/json' }));
  link.download = `${name.replace(/[^\w-]+/g, '-').toLowerCase()}-${new Date().toISOString().slice(0, 10)}.${kind}`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
}
