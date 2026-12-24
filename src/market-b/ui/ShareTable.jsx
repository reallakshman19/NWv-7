import React, { useMemo, useState } from 'react';
import { readerOf } from '../../../market-b/server/calc/fields.mjs';
import { query, useData, useDoc, useQuotes } from '../client.js';
import { FIELDS, read } from '../rules.js';
import { ExportButtons } from './ExportButtons.jsx';
import { Table } from './Table.jsx';
import { ColourEditor, ColumnEditor } from './ViewEditor.jsx';

/** Rows of shares or anything else with a price. Its columns are rules, so each one follows the live price. */
export function ShareTable({ view, name, keys, columns: ready, sort: firstSort, onPick, picked, empty, extra = [], tools, fields = null }) {
  const [kept, keep] = useDoc('view', view, null);
  const [editing, setEditing] = useState(null);
  const about = useData(keys.length ? query('/about', { keys }) : null, { every: 300_000, on: 'board' });
  const quote = useQuotes(keys);
  const specs = kept?.columns ?? ready, colours = kept?.colours ?? [];
  const save = patch => keep({ columns: specs, colours, sort: kept?.sort ?? firstSort ?? null, ...patch });

  const known = useMemo(() => new Map((about.data?.rows ?? []).map(row => [row.key, row])), [about.data]);
  const elapsed = about.data?.elapsed ?? 0;
  const rows = keys.map(key => {
    const own = known.get(key);
    return { key, symbol: own?.i.symbol ?? key.split('|')[1], name: own?.i.name ?? '', trend: own?.s?.trend ?? null, read: readerOf({ i: own?.i, s: own?.s, f: fields?.get(own?.i.isin) ?? own?.f, or: own?.or, q: quote(key) ?? own?.q, elapsed }) };
  });
  const columns = [
    { id: 'symbol', label: 'Symbol', kind: 'text', get: row => row.symbol, render: row => <span title={row.name}>{row.symbol}</span> },
    ...specs.map((spec, index) => {
      const field = FIELDS.get(spec.rule), rule = read(spec.rule);
      return { id: `${index}-${spec.rule}`, label: spec.label || field?.short || field?.label || spec.rule, title: field?.label ?? spec.rule, kind: spec.kind ?? field?.kind ?? 'number', digits: spec.digits, get: row => rule.run(row.read) };
    }),
    ...extra,
  ];
  const tests = colours.map(item => [read(item.rule), item.tone]);
  const toneOf = row => tests.find(([rule]) => rule.run(row.read) === true)?.[1];
  const sort = kept ? kept.sort : firstSort;
  return <>
    <Table label={name} columns={columns} rows={rows} sort={sort} onSort={next => save({ sort: next })} onPick={onPick} picked={picked} toneOf={toneOf} empty={empty} />
    <div className="mb-tools">{tools}
      <button type="button" onClick={() => setEditing('columns')}>Columns</button><button type="button" onClick={() => setEditing('colours')}>Colours</button>
      <ExportButtons name={name} columns={columns} rows={rows} />
    </div>
    {editing === 'columns' && <ColumnEditor columns={specs} onChange={next => save({ columns: next, sort: null })} onReset={() => save({ columns: ready, sort: firstSort ?? null })} onClose={() => setEditing(null)} />}
    {editing === 'colours' && <ColourEditor rules={colours} onChange={next => save({ colours: next })} onClose={() => setEditing(null)} />}
  </>;
}
