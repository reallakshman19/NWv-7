import React, { useState } from 'react';
import { ExportButtons } from './ExportButtons.jsx';
import { directionOf, formatKind } from '../format.js';

const PAGE = 200;
const ranked = (rows, column, down) => rows.map(row => [column.get(row), row]).sort(([a], [b]) => {
  // Rows without a figure stay at the bottom whichever way the list runs.
  const [x, y] = [a, b].map(value => value === null || value === undefined || value === '');
  if (x || y) return x - y;
  return (down ? -1 : 1) * (typeof a === 'string' ? a.localeCompare(b) : a - b);
}).map(([, row]) => row);

/**
 * columns: [{ id, label, kind, get(row), render?(row), title? }]. rows need a `key`.
 * Click a heading to sort. Click a row to pick it. `file` names the file its Export writes.
 */
export function Table({ columns, rows, sort: start, onSort, onPick, picked, toneOf, empty = 'Nothing here yet', label, file }) {
  const [own, setOwn] = useState(start ?? null);
  const [shown, setShown] = useState(PAGE);
  const sort = onSort ? start : own;
  const by = columns.find(column => column.id === sort?.id);
  const list = by ? ranked(rows, by, sort.down) : rows;
  const change = column => {
    const next = { id: column.id, down: sort?.id === column.id ? !sort.down : column.kind !== 'text' };
    if (onSort) onSort(next); else setOwn(next);
  };
  if (!rows.length) return <p className="ms-quiet">{empty}</p>;
  const table = <div className="mb-scroll" tabIndex={0} role="region" aria-label={label}>
    <table className="mb-table">
      <thead><tr>{columns.map(column => <th key={column.id} data-kind={column.kind} title={column.title} aria-sort={sort?.id === column.id ? (sort.down ? 'descending' : 'ascending') : undefined}>
        {column.plain ? column.label : <button type="button" onClick={() => change(column)}>{column.label}{sort?.id === column.id && <span aria-hidden="true">{sort.down ? ' ↓' : ' ↑'}</span>}</button>}
      </th>)}</tr></thead>
      <tbody>{list.slice(0, shown).map(row => <tr key={row.key} data-tone={toneOf?.(row) || undefined} data-picked={picked === row.key || undefined} className={onPick ? 'mb-pickable' : undefined} onClick={onPick ? () => onPick(row) : undefined}>
        {columns.map((column, index) => {
          const value = column.get(row);
          const text = column.render ? column.render(row, value) : formatKind(value, column.kind, { key: row.key, digits: column.digits });
          return <td key={column.id} data-kind={column.kind} data-dir={column.kind === 'change' && !column.render ? directionOf(value) : undefined}>
            {index === 0 && onPick ? <button type="button" className="mb-link" onClick={event => { event.stopPropagation(); onPick(row); }}>{text}</button> : text}
          </td>;
        })}
      </tr>)}</tbody>
    </table>
    {list.length > shown && <button type="button" onClick={() => setShown(shown + PAGE)}>Show more. {list.length - shown} left</button>}
  </div>;
  return file ? <>{table}<div className="mb-tools"><ExportButtons name={file} columns={columns} rows={list} /></div></> : table;
}
