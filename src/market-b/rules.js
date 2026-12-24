/** Turns a written rule into rows you can click together, and back. */
import { compile } from '../../market-b/server/calc/formula.mjs';
import { FIELDS } from '../../market-b/server/calc/fields.mjs';
import { untestable } from '../../market-b/server/calc/past.mjs';

export { FIELDS };
export const COMPARISONS = Object.freeze({ '>': 'above', '<': 'below', '>=': 'at least', '<=': 'at most', '=': 'equal to', '!=': 'not' });
const STRENGTH = { or: 1, and: 2, not: 3, '<': 4, '>': 4, '<=': 4, '>=': 4, '=': 4, '!=': 4, '+': 5, '-': 5, '*': 6, '/': 6, neg: 7 };

export function print(node, around = 0) {
  if ('value' in node) return typeof node.value === 'string' ? `"${node.value}"` : typeof node.value === 'boolean' ? String(node.value).toUpperCase() : String(node.value);
  if (node.field) return node.field;
  if (node.op === 'call') return `${node.name}(${node.inputs.map(input => print(input)).join(', ')})`;
  const own = STRENGTH[node.op];
  const text = node.op === 'neg' ? '-' + print(node.left, own) : node.op === 'not' ? 'not ' + print(node.left, own) : `${print(node.left, own)} ${node.op} ${print(node.right, own + 1)}`;
  return own < around ? `(${text})` : text;
}

const compiled = new Map();
/** The compiled rule, or null with the reason. Rules are compiled once. */
export function read(text) {
  if (!compiled.has(text)) {
    if (compiled.size > 1_000) compiled.clear();
    try { compiled.set(text, { ...compile(text, FIELDS), error: null }); } catch (error) { compiled.set(text, { run: () => null, tree: null, fields: [], error: error.message, at: error.at }); }
  }
  return compiled.get(text);
}

/** { join, rows: [{ left, sign, right }] } when the rule is a plain list of comparisons, else null. */
export function toRows(text) {
  const { tree } = read(text);
  if (!tree) return null;
  const join = tree.op === 'or' ? 'or' : 'and', rows = [];
  const walk = node => {
    if (node.op === join) return walk(node.left) && walk(node.right);
    if (!COMPARISONS[node.op]) return false;
    rows.push({ left: print(node.left, 5), sign: node.op, right: print(node.right, 5) });
    return true;
  };
  return walk(tree) ? { join, rows } : null;
}
export const fromRows = ({ join, rows }) => rows.map(row => `${row.left} ${row.sign} ${row.right}`).join(` ${join} `);

/** A rule in plain words, for lists of alerts and scans. */
export function inWords(text) {
  const parts = toRows(text);
  if (!parts) return text;
  const word = side => FIELDS.get(side)?.label.replace(/^./, first => first.toLowerCase()) ?? side;
  return parts.rows.map(row => `${word(row.left)} ${COMPARISONS[row.sign]} ${word(row.right)}`).join(` ${parts.join} `).replace(/^./, first => first.toUpperCase());
}

/** What a rule uses that has no known past, and the rule without those conditions when that is possible. */
export function pastOfRule(text) {
  const names = untestable(read(text).fields).map(name => FIELDS.get(name).label), parts = names.length ? toRows(text) : null;
  const rows = parts?.join === 'and' ? parts.rows.filter(row => !untestable(read(`${row.left} ${row.sign} ${row.right}`).fields).length) : [];
  return { names, rule: names.length ? (rows.length ? fromRows({ join: 'and', rows }) : null) : text };
}
