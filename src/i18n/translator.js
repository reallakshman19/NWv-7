/**
 * Finds the translation of a text the app shows.
 *
 * Keys are the English texts. In a key, {n} (or {n1}, {n2}) stands for a number, {when} for a date or time,
 * {short} for up to four words, any other {name} for any text, and [s] for letters that may be missing, as in
 * "{n} item[s]". Use the narrowest one: a text that fits no key stays as it is, and headlines must not fit.
 */
const escape = text => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const NUMBER = '[-−+]?\\d[\\d.,]*';
const SHORT = '[^\\s:]+(?: [^\\s:]+){0,3}';
const isNumber = name => /^n\d?$/.test(name);
const partOf = (name, when) => (isNumber(name) ? NUMBER : name === 'when' ? when : name === 'short' ? SHORT : '.+?');

function compile(key, value, when) {
  const names = [];
  const source = key.split(/(\{\w+\}|\[[^\]]+\])/).map(part => {
    const name = /^\{(\w+)\}$/.exec(part)?.[1];
    if (name) { names.push(name); return `(${partOf(name, when)})`; }
    return /^\[/.test(part) ? `(?:${escape(part.slice(1, -1))})?` : escape(part);
  }).join('');
  return { test: new RegExp(`^${source}$`, 'su'), names, value, weight: key.replace(/\{\w+\}/g, '').length };
}

const LIMIT = 4000;

export function createTranslator({ phrases, dateWords, labels = null }) {
  const exact = new Map();
  const folded = new Map();
  const patterns = [];
  // A date is translated only when the whole text is one, never inside a sentence.
  const words = Object.keys(dateWords).sort((a, b) => b.length - a.length).map(escape).join('|');
  const dateWord = new RegExp(`\\b(?:${words})\\b`, 'g');
  const wholeDate = new RegExp(`^(?:\\b(?:${words}|at|to|UTC|GMT|IST|GST|[AaPp]\\.?[Mm]\\.?)(?![\\p{L}])|\\d+(?:st|nd|rd|th)?|[\\s,:./+–—-])+$`, 'u');
  const when = `(?:\\b(?:${words}|today|tomorrow|yesterday|ago|city time|just now|mins?|minutes?|hours?|days?|at|to|UTC|GMT|IST|GST|[AaPp][Mm])\\b|\\d+[hmd]?|[\\s,:./()+–—-])+`;

  for (const [key, value] of Object.entries(phrases)) {
    if (/\{\w+\}|\[[^\]]+\]/.test(key)) patterns.push(compile(key, value, when));
    else { exact.set(key, value); folded.set(key.toLowerCase(), value); }
  }
  patterns.sort((a, b) => b.weight - a.weight);

  const date = text => {
    if (!wholeDate.test(text)) return null;
    dateWord.lastIndex = 0;
    if (!dateWord.test(text)) return null;
    return text.replace(dateWord, word => dateWords[word]).replace(/ at /g, ', ').replace(/ to /g, ' – ');
  };

  const cache = new Map();
  const known = text => exact.get(text) ?? folded.get(text.toLowerCase());

  function find(text, depth) {
    const whole = known(text) ?? date(text);
    if (whole != null) return whole;
    for (const pattern of patterns) {
      const match = pattern.test.exec(text);
      if (!match) continue;
      return pattern.value.replace(/\{(\w+)\}/g, (_, name) => {
        const part = match[pattern.names.indexOf(name) + 1] ?? '';
        return isNumber(name) || depth > 4 ? part : lookup(part, depth + 1);
      });
    }
    return null;
  }

  function lookup(text, depth = 0) {
    if (!/\p{Script=Latin}/u.test(text)) return text;
    const found = find(text, depth);
    if (found != null) return found;
    // Signs around the words: "+ Add item", "← Following", "Details ↗", "Loading…".
    const [, before, inner, after] = /^((?:[^\p{L}\p{N}]|ℹ)*)(.*?)([^\p{L}\p{N})%?!”"]*)$/su.exec(text);
    if ((before || after) && inner) {
      const bare = find(inner, depth);
      if (bare != null) return before + bare + after;
    }
    // Several texts in one line: "Partly cloudy · Feels 30°".
    if (depth < 3 && / [·|•] |; /.test(text)) {
      const parts = text.split(/( [·|•] |; )/).map((part, i) => (i % 2 ? part : [part, lookup(part, depth + 1)]));
      // A line with a sentence nobody translated is a headline: "… for logjam | Analysis".
      if (!parts.some(part => Array.isArray(part) && part[0] === part[1] && part[0].split(' ').length > (text.includes(' | ') ? 4 : 8))) return parts.map(part => (Array.isArray(part) ? part[1] : part)).join('');
    }
    // A place or source and its state: "Muscat: Some sources not confirmed".
    const colon = text.indexOf(': ');
    if (depth < 3 && colon > 0) {
      const [who, state] = [text.slice(0, colon), text.slice(colon + 2)];
      const [name, found] = [find(who, depth + 1), date(state) ? null : find(state, depth + 1)];
      if (found != null && (name != null || who.split(' ').length < 4)) return `${name ?? who}: ${found}`;
    }
    // A list of places: "Chennai, Muscat".
    if (text.includes(', ')) {
      const parts = text.split(', ').map(known);
      if (parts.every(part => part != null)) return parts.join(', ');
    }
    return text;
  }

  function translate(value) {
    const text = String(value ?? '');
    const core = text.trim().replace(/\s+/g, ' ');
    if (!core || core.length > 700) return text;
    let result = cache.get(core);
    if (result === undefined) {
      result = lookup(core);
      if (cache.size >= LIMIT) cache.clear();
      cache.set(core, result);
    }
    return result === core ? text : /^\s*/.exec(text)[0] + result + /\s*$/.exec(text)[0];
  }

  // For what a screen reader says about a control: the page's texts, and labels too loose to use on the page.
  translate.label = labels ? createTranslator({ phrases: { ...phrases, ...labels }, dateWords }) : translate;
  return translate;
}
