import React, { useId, useState } from 'react';
import { COMPARISONS, FIELDS, fromRows, read, toRows } from '../rules.js';

const GROUPS = [...new Set([...FIELDS.values()].map(field => field.group))];
const START = 'PRICE > SMA20';

function FieldOptions({ allowText = true }) {
  return GROUPS.map(group => <optgroup key={group} label={group}>
    {[...FIELDS.values()].filter(field => field.group === group && (allowText || field.kind !== 'text')).map(field => <option key={field.name} value={field.name}>{field.label}</option>)}
  </optgroup>);
}
/** A field from the list, or anything you write yourself. */
function Side({ value, onChange, label, number }) {
  const known = FIELDS.has(value);
  return <span className="mb-side">
    <select aria-label={label} value={known ? value : ''} onChange={event => onChange(event.target.value || (number ? '0' : 'PRICE * 1'))}>
      <option value="">{number ? 'Number or formula' : 'Formula'}</option><FieldOptions />
    </select>
    {!known && <input type="text" value={value} aria-label={label + ', written'} spellCheck="false" onChange={event => onChange(event.target.value)} />}
  </span>;
}

/** One rule, clicked together or written. Used by scans, alerts and colours. */
export function RuleEditor({ value, onChange, label = 'Rule' }) {
  const id = useId();
  const parts = toRows(value);
  const [writing, setWriting] = useState(!parts);
  const { error } = read(value);
  const byHand = writing || !parts;
  const change = rows => onChange(fromRows({ ...parts, rows }));
  const set = (index, patch) => change(parts.rows.map((row, at) => (at === index ? { ...row, ...patch } : row)));
  return <div className="mb-rule" role="group" aria-label={label}>
    {byHand ? <>
      <textarea id={id} rows={2} value={value} spellCheck="false" aria-label={label} aria-invalid={Boolean(error)} aria-describedby={id + '-help'} onChange={event => onChange(event.target.value)} />
      <p id={id + '-help'} className={error ? 'ms-warn' : 'ms-note'}>{error ?? 'You can use and, or, not, + − × ÷ and brackets, and min, max, abs, round, if, between, known.'}</p>
    </> : <>
      {parts.rows.map((row, index) => <div key={index} className="mb-condition">
        <span>{index === 0 ? 'When' : <select aria-label="Join the conditions with" value={parts.join} onChange={event => onChange(fromRows({ ...parts, join: event.target.value }))}><option value="and">and</option><option value="or">or</option></select>}</span>
        <Side label="Value" value={row.left} onChange={left => set(index, { left })} />
        <select aria-label="Comparison" value={row.sign} onChange={event => set(index, { sign: event.target.value })}>{Object.entries(COMPARISONS).map(([sign, words]) => <option key={sign} value={sign}>{words}</option>)}</select>
        <Side label="Compared with" number value={row.right} onChange={right => set(index, { right })} />
        {parts.rows.length > 1 && <button type="button" aria-label="Remove this condition" onClick={() => change(parts.rows.filter((_, at) => at !== index))}>Remove</button>}
      </div>)}
    </>}
    <div className="mb-tools">
      {!byHand && <button type="button" onClick={() => change([...parts.rows, { left: 'CHANGE', sign: '>', right: '1' }])}>+ Condition</button>}
      {byHand && <select aria-label="Put a value into the rule" value="" onChange={event => onChange(`${value} ${event.target.value}`.trim())}><option value="">Insert a value</option><FieldOptions /></select>}
      <button type="button" disabled={byHand && !parts} title={byHand && !parts ? 'This rule is too free to be shown as rows' : undefined} onClick={() => setWriting(!writing)}>{byHand ? 'Show as rows' : 'Write it yourself'}</button>
      {error && <button type="button" onClick={() => onChange(START)}>Start again</button>}
    </div>
  </div>;
}
