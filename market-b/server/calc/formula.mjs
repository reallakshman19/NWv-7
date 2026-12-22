/**
 * The one language behind scans, screens, alerts and your own columns.
 *
 *   VOLUME_X > 2 and PRICE > VWAP and CHANGE > 1
 *   0.4 * ROCE + 0.3 * min(PROFIT_3Y, 40) - PE / 10
 *
 * Text is read into a tree and the tree is walked. It is never run as code, so a formula can only
 * use the names it is given, the operators below and the functions below.
 */
export const LIMITS = Object.freeze({ length: 2_000, parts: 400, depth: 40 });
const FUNCTIONS = {
  abs: [1, 1, Math.abs], round: [1, 2, (value, digits = 0) => { const scale = 10 ** Math.max(0, Math.min(8, Math.trunc(digits))); return Math.round(value * scale) / scale; }],
  min: [2, 12, Math.min], max: [2, 12, Math.max], sqrt: [1, 1, Math.sqrt], log: [1, 1, Math.log], pow: [2, 2, (a, b) => a ** b],
};
export const FUNCTION_NAMES = Object.freeze([...Object.keys(FUNCTIONS), 'if', 'between', 'known']);

export class FormulaError extends Error {
  constructor(message, at) { super(message); this.name = 'FormulaError'; this.at = at; this.status = 400; }
}

function split(text) {
  if (typeof text !== 'string' || !text.trim()) throw new FormulaError('Write a rule first', 0);
  if (text.length > LIMITS.length) throw new FormulaError(`A rule can have at most ${LIMITS.length} characters`, LIMITS.length);
  const parts = [];
  const pattern = /\s*(?:(\d+(?:\.\d+)?|\.\d+)(%?)|([A-Za-z_][A-Za-z0-9_]*)|"([^"]{0,80})"|(<=|>=|!=|<>|==|&&|\|\||[-+*/(),<>=!]))/y;
  while (pattern.lastIndex < text.length) {
    const start = pattern.lastIndex;
    if (/^\s*$/.test(text.slice(start))) break;
    const match = pattern.exec(text);
    if (!match) throw new FormulaError(`"${text.slice(start).trim()[0]}" can't be used here`, start);
    const at = pattern.lastIndex - match[0].trimStart().length;
    if (match[1]) parts.push({ kind: 'number', value: Number(match[1]), at });
    else if (match[3]) {
      const word = match[3].toLowerCase();
      parts.push(['and', 'or', 'not'].includes(word) ? { kind: 'sign', value: word, at } : { kind: 'name', value: match[3], at });
    } else if (match[4] !== undefined) parts.push({ kind: 'text', value: match[4], at });
    else parts.push({ kind: 'sign', value: { '&&': 'and', '||': 'or', '!': 'not', '==': '=', '<>': '!=' }[match[5]] ?? match[5], at });
    if (parts.length > LIMITS.parts) throw new FormulaError('That rule is too long', at);
  }
  return parts;
}

/** `fields` maps upper-case names to anything. Unknown names are refused here, before a rule is kept. */
export function compile(text, fields) {
  const parts = split(text);
  const used = new Set();
  let index = 0, depth = 0;
  const peek = (...signs) => parts[index]?.kind === 'sign' && signs.includes(parts[index].value);
  const take = (...signs) => (peek(...signs) ? parts[index++].value : null);
  const need = sign => { if (!take(sign)) throw new FormulaError(`"${sign}" is missing`, parts[index]?.at ?? text.length); };
  const deeper = read => { depth += 1; if (depth > LIMITS.depth) throw new FormulaError('That rule has too many levels of brackets', parts[index]?.at ?? 0); const node = read(); depth -= 1; return node; };
  // Left to right, one level for each strength of operator.
  const level = (next, ...signs) => () => { let left = next(); for (let sign; (sign = take(...signs));) left = { op: sign, left, right: next() }; return left; };
  const single = () => {
    const part = parts[index];
    if (!part) throw new FormulaError('The rule stops too early', text.length);
    if (take('(')) { const node = deeper(either); need(')'); return node; }
    if (take('-')) return { op: 'neg', left: deeper(single) };
    if (take('+')) return deeper(single);
    index += 1;
    if (part.kind === 'number') return { value: part.value };
    if (part.kind === 'text') return { value: part.value };
    if (part.kind !== 'name') throw new FormulaError(`"${part.value}" can't be used here`, part.at);
    if (peek('(')) {
      const name = part.value.toLowerCase();
      if (!FUNCTION_NAMES.includes(name)) throw new FormulaError(`There is no function called ${part.value}`, part.at);
      index += 1;
      const inputs = [];
      if (!peek(')')) do inputs.push(deeper(either)); while (take(','));
      need(')');
      const [least, most] = { if: [3, 3], between: [3, 3], known: [1, 1] }[name] ?? FUNCTIONS[name];
      if (inputs.length < least || inputs.length > most) throw new FormulaError(`${name}() needs ${least === most ? least : least + ' to ' + most} values`, part.at);
      return { op: 'call', name, inputs };
    }
    const name = part.value.toUpperCase();
    if (name === 'TRUE' || name === 'FALSE') return { value: name === 'TRUE' };
    if (!(fields instanceof Map ? fields.has(name) : Object.hasOwn(fields, name))) throw new FormulaError(`There is no value called ${part.value}`, part.at);
    used.add(name);
    return { field: name };
  };
  const product = level(single, '*', '/'), sum = level(product, '+', '-');
  const compare = () => {
    let left = sum();
    const sign = take('<', '>', '<=', '>=', '=', '!=');
    if (sign) left = { op: sign, left, right: sum() };
    if (peek('<', '>', '<=', '>=', '=', '!=')) throw new FormulaError('Join two comparisons with "and"', parts[index].at);
    return left;
  };
  const negate = () => (take('not') ? { op: 'not', left: deeper(negate) } : compare());
  const both = level(negate, 'and');
  function either() { return level(both, 'or')(); }
  const tree = either();
  if (index < parts.length) throw new FormulaError(`"${parts[index].value}" is not expected here`, parts[index].at);
  return { tree, fields: [...used], run: context => run(tree, context) };
}

/** A missing figure makes a sum missing and a comparison false, never zero. */
function run(node, context) {
  if ('value' in node) return node.value;
  if (node.field) { const value = context(node.field); return value === undefined || Number.isNaN(value) ? null : value; }
  if (node.op === 'and') return truth(run(node.left, context)) && truth(run(node.right, context));
  if (node.op === 'or') return truth(run(node.left, context)) || truth(run(node.right, context));
  if (node.op === 'not') { const value = run(node.left, context); return value === null ? false : !truth(value); }
  if (node.op === 'call') {
    if (node.name === 'if') return run(truth(run(node.inputs[0], context)) ? node.inputs[1] : node.inputs[2], context);
    if (node.name === 'known') return run(node.inputs[0], context) !== null;
    const values = node.inputs.map(input => run(input, context));
    if (values.some(value => typeof value !== 'number')) return node.name === 'between' ? false : null;
    if (node.name === 'between') return values[0] >= values[1] && values[0] <= values[2];
    return finite(FUNCTIONS[node.name][2](...values));
  }
  const left = run(node.left, context);
  if (node.op === 'neg') return typeof left === 'number' ? -left : null;
  const right = run(node.right, context);
  const comparing = ['<', '>', '<=', '>=', '=', '!='].includes(node.op);
  if (left === null || right === null) return comparing ? false : null;
  if (typeof left === 'string' || typeof right === 'string') {
    const [a, b] = [left, right].map(value => String(value).toLowerCase());
    return node.op === '=' ? a === b : node.op === '!=' ? a !== b : comparing ? false : null;
  }
  switch (node.op) {
    case '+': return finite(left + right);
    case '-': return finite(left - right);
    case '*': return finite(left * right);
    case '/': return right === 0 ? null : finite(left / right);
    case '<': return left < right;
    case '>': return left > right;
    case '<=': return left <= right;
    case '>=': return left >= right;
    case '=': return left === right;
    default: return left !== right;
  }
}
const finite = value => (Number.isFinite(value) ? value : null);
const truth = value => value === true || (typeof value === 'number' && value !== 0);
