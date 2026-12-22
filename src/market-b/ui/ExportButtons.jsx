import React from 'react';
import { saveRows } from '../exportRows.js';

/** Saves what the table shows, as CSV or JSON. */
export function ExportButtons({ name, columns, rows }) {
  const save = kind => { if (kind) saveRows(name, kind, columns.filter(column => !column.plain), rows); };
  return <select aria-label="Export this table" value="" disabled={!rows.length} onChange={event => save(event.target.value)}><option value="">Export</option><option value="csv">CSV</option><option value="json">JSON</option></select>;
}
