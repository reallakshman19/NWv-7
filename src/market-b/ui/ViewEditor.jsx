import React, { useState } from 'react';
import { KINDS } from '../format.js';
import { FIELDS, read } from '../rules.js';
import { Dialog } from './Parts.jsx';
import { RuleEditor } from './RuleEditor.jsx';

const GROUPS = [...new Set([...FIELDS.values()].map(field => field.group))];
export const TONES = Object.freeze({ good: 'Green', bad: 'Red', notice: 'Amber', cool: 'Blue' });
const move = (list, from, to) => { const next = [...list]; next.splice(to, 0, ...next.splice(from, 1)); return next; };

/** Choose, order, name and format columns, or write your own. */
export function ColumnEditor({ columns, onChange, onClose, onReset }) {
  const [formula, setFormula] = useState({ rule: '', label: '', kind: 'number' });
  const problem = formula.rule ? read(formula.rule).error : null;
  const set = (index, patch) => onChange(columns.map((column, at) => (at === index ? { ...column, ...patch } : column)));
  return <Dialog title="Columns" onClose={onClose} wide>
    <ol className="mb-columns">{columns.map((column, index) => {
      const field = FIELDS.get(column.rule);
      return <li key={index}>
        <input type="text" aria-label="Column name" value={column.label ?? ''} placeholder={field?.label ?? column.rule} maxLength={40} onChange={event => set(index, { label: event.target.value })} />
        <code className="ms-clip" title={column.rule}>{column.rule}</code>
        <select aria-label="Format" value={column.kind ?? field?.kind ?? 'number'} onChange={event => set(index, { kind: event.target.value })}>{Object.entries(KINDS).map(([id, text]) => <option key={id} value={id}>{text}</option>)}</select>
        <button type="button" disabled={index === 0} aria-label={`Move ${column.label || field?.label || column.rule} left`} onClick={() => onChange(move(columns, index, index - 1))}>↑</button>
        <button type="button" disabled={index === columns.length - 1} aria-label={`Move ${column.label || field?.label || column.rule} right`} onClick={() => onChange(move(columns, index, index + 1))}>↓</button>
        <button type="button" disabled={columns.length === 1} onClick={() => onChange(columns.filter((_, at) => at !== index))}>Remove</button>
      </li>;
    })}</ol>
    <div className="mb-tools">
      <select aria-label="Add a column" value="" onChange={event => onChange([...columns, { rule: event.target.value }])}><option value="">+ Add a column</option>
        {GROUPS.map(group => <optgroup key={group} label={group}>{[...FIELDS.values()].filter(field => field.group === group).map(field => <option key={field.name} value={field.name}>{field.label}</option>)}</optgroup>)}
      </select>
      {onReset && <button type="button" onClick={onReset}>Back to the ready-made columns</button>}
    </div>
    <form className="mb-form" onSubmit={event => { event.preventDefault(); if (!formula.rule || problem) return; onChange([...columns, formula]); setFormula({ rule: '', label: '', kind: 'number' }); }}>
      <h3>Your own formula</h3>
      <label>Formula <input type="text" value={formula.rule} placeholder="(PRICE / SMA200 - 1) * 100" spellCheck="false" onChange={event => setFormula({ ...formula, rule: event.target.value })} /></label>
      <label>Name <input type="text" value={formula.label} maxLength={40} onChange={event => setFormula({ ...formula, label: event.target.value })} /></label>
      <label>Format <select value={formula.kind} onChange={event => setFormula({ ...formula, kind: event.target.value })}>{Object.entries(KINDS).map(([id, text]) => <option key={id} value={id}>{text}</option>)}</select></label>
      <button type="submit" disabled={!formula.rule || Boolean(problem)}>Add the column</button>
      {problem && <p className="ms-warn">{problem}</p>}
    </form>
  </Dialog>;
}

/** Rows that match a rule get a colour. The first rule that matches wins. */
export function ColourEditor({ rules, onChange, onClose }) {
  return <Dialog title="Colours" onClose={onClose} wide>
    {!rules.length && <p className="ms-quiet">Rows can take a colour when a rule is true, for example when volume is twice the usual.</p>}
    {rules.map((item, index) => <section key={index} className="mb-colour">
      <label>Colour <select value={item.tone} onChange={event => onChange(rules.map((other, at) => (at === index ? { ...other, tone: event.target.value } : other)))}>{Object.entries(TONES).map(([id, text]) => <option key={id} value={id}>{text}</option>)}</select></label>
      <RuleEditor label={`Colour rule ${index + 1}`} value={item.rule} onChange={rule => onChange(rules.map((other, at) => (at === index ? { ...other, rule } : other)))} />
      <button type="button" onClick={() => onChange(rules.filter((_, at) => at !== index))}>Remove this colour</button>
    </section>)}
    <div className="mb-tools"><button type="button" onClick={() => onChange([...rules, { rule: 'VOLUME_X > 2', tone: 'good' }])}>+ Add a colour</button></div>
  </Dialog>;
}
