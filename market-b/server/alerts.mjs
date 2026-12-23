/**
 * Alerts. A rule fires when it becomes true, not for as long as it stays true. A rule that is
 * already true when you add it waits until it has been false once.
 */
import { istDate } from './clock.mjs';

const REPEATS = new Set(['once', 'daily', 'every']);
const EVERY_GAP_MS = 60_000;

export function createAlerts({ store, clock, live, scans, symbols, mine = () => [], log = () => {}, onFire = () => {} }) {
  let rules = [];
  const memory = new Map();
  /** The keys of a list, or of what you hold. */
  const listed = id => (id === 'holdings' ? mine() : store.doc('list', id)?.keys ?? []);

  function load() {
    rules = store.docs('alert');
    for (const rule of rules) if (!memory.has(rule.id)) memory.set(rule.id, new Map(Object.entries(rule.was ?? {})));
    keepWatched();
  }
  const keepWatched = () => live.keep('alerts', keysOf(rules.filter(rule => rule.on)));
  const keysOf = list => [...new Set(list.flatMap(rule => (rule.on === false ? [] : rule.scope === 'list' ? listed(rule.target) : rule.scope === 'symbol' ? [rule.target] : [])))];

  function check(rule) {
    const clean = {
      name: String(rule.name ?? '').trim().slice(0, 120), on: rule.on !== false, scope: rule.scope, target: String(rule.target ?? '').slice(0, 200),
      rule: ['scan', 'news', 'ipo'].includes(rule.scope) ? '' : String(rule.rule ?? ''), ...(rule.scope === 'news' ? { official: Boolean(rule.official) } : {}), repeat: rule.repeat, sound: rule.sound !== false, phone: rule.phone !== false,
    };
    const refuse = message => { throw Object.assign(new Error(message), { status: 400 }); };
    if (!['symbol', 'list', 'scan', 'news', 'ipo'].includes(clean.scope)) refuse('Choose what the alert watches');
    if (!clean.target) refuse('Choose what the alert watches');
    if (!REPEATS.has(clean.repeat)) refuse('Choose how often it may fire');
    if (clean.scope === 'scan') { if (!scans.list().some(scan => scan.id === clean.target)) refuse('That scan no longer exists'); }
    else if (clean.scope === 'news') { if (clean.target.trim().length < 3) refuse('Write at least three letters of what the headline should hold'); }
    else if (clean.scope !== 'ipo') scans.check(clean.rule);
    if (clean.scope === 'list' && clean.target !== 'holdings' && !store.doc('list', clean.target)) refuse('That list no longer exists');
    return clean;
  }
  function save(id, input) {
    const saved = store.putDoc('alert', id, { ...check(input), fired: store.doc('alert', id)?.fired ?? null, count: store.doc('alert', id)?.count ?? 0, was: {} });
    memory.delete(id); load();
    // Look once now, so a rule that is already true does not fire at the next price.
    for (const key of keysOf([saved])) memory.get(id).set(key, isTrue(saved, key));
    remember(id);
    return store.doc('alert', id);
  }
  const isTrue = (rule, key) => { try { return scans.valueFor(rule.rule, key) === true; } catch { return false; } };
  /** Kept on disk, so a restart does not fire the same alert again. */
  function remember(id, patch = {}) {
    const rule = now(id);
    if (!rule) return;
    const next = { ...rule, ...patch, was: Object.fromEntries(memory.get(id) ?? []) };
    rules = rules.map(item => (item.id === id ? next : item));
    try { store.putDoc('alert', id, next); } catch (error) { log('An alert\'s state was not kept: ' + error.message); }
  }
  /** The rule as it is at this moment. While a price batch runs, the list in hand can be older. */
  function now(id) { return rules.find(rule => rule.id === id) ?? null; }

  function mayFire(rule, key) {
    if (!rule.fired) return true;
    if (rule.repeat === 'once') return false;
    if (rule.repeat === 'daily') return istDate(rule.fired) !== clock.today();
    return clock.now() - (lastFor.get(rule.id + '|' + key) ?? 0) >= EVERY_GAP_MS;
  }
  const lastFor = new Map();
  const figure = (value, digits = 2) => Number(value).toLocaleString('en-IN', { minimumFractionDigits: digits, maximumFractionDigits: Math.max(digits, Math.abs(value) < 10 ? 4 : digits) });
  function fire(rule, key, extra = '') {
    const quote = live.get(key), item = symbols.get(key);
    const change = quote?.prev ? (quote.ltp / quote.prev - 1) * 100 : null;
    const title = rule.name || `${item?.symbol ?? key}: ${rule.rule}`;
    const detail = `${item?.symbol ?? key.split('|')[1]}${quote?.ltp ? ` ${figure(quote.ltp)}` : ''}${change === null ? '' : ` (${change >= 0 ? '+' : ''}${change.toFixed(1)}%)`}${extra}`;
    send(rule, key, title, detail);
  }
  function send(rule, key, title, detail) {
    const at = clock.now();
    lastFor.set(rule.id + '|' + key, at);
    // The message goes out even when it can't be written down.
    let row = -at;
    try { row = Number(store.run('INSERT INTO alert_log (rule,t,title,detail) VALUES (?,?,?,?)', rule.id, at, title, detail).lastInsertRowid); } catch (error) { log(`Alert "${title}" is not in the history: ${error.message}`); }
    remember(rule.id, { fired: at, count: (rule.count ?? 0) + 1, ...(rule.repeat === 'once' ? { on: false } : {}) });
    const event = { id: row, rule: rule.id, t: at, title, detail, key, sound: rule.sound, phone: rule.phone !== false };
    live.tell('alert', event);
    onFire(event);
    if (rule.repeat === 'once') keepWatched();
  }

  /** Called with the keys whose price just changed. */
  function onPrices(keys) {
    for (const rule of rules) {
      if (!rule.on || !['symbol', 'list'].includes(rule.scope)) continue;
      const watched = rule.scope === 'symbol' ? [rule.target] : listed(rule.target);
      for (const key of watched) {
        if (!keys.has(key)) continue;
        const own = memory.get(rule.id), before = own.get(key), holds = isTrue(rule, key);
        if (before === holds) continue;
        own.set(key, holds);
        const latest = now(rule.id) ?? rule;
        if (holds && before === false && mayFire(latest, key)) { fire(latest, key); if (rule.repeat === 'once') break; } else remember(rule.id);
      }
    }
  }
  /** Called after the saved scans ran, with the shares that are new in each. */
  function onScans(results) {
    for (const rule of rules) {
      if (!rule.on || rule.scope !== 'scan') continue;
      const result = results.find(item => item.scan.id === rule.target);
      for (const row of result?.fresh ?? []) { if (!mayFire(now(rule.id) ?? rule, row.key)) break; fire(now(rule.id) ?? rule, row.key, `, new in "${result.scan.name}"`); if (rule.repeat !== 'every') break; }
    }
  }
  /** Called with headlines that were not there before. Every word of the target must be in the headline. */
  function onNews(rows) {
    for (const rule of rules) {
      if (!rule.on || rule.scope !== 'news') continue;
      const words = rule.target.toLowerCase().split(/\s+/).filter(Boolean);
      for (const row of rows) {
        if (rule.official && !/official/.test(row.topics)) continue;
        const text = row.title.toLowerCase(), own = now(rule.id) ?? rule;
        if (!words.every(word => text.includes(word)) || !mayFire(own, 'news')) continue;
        send(own, null, rule.name || `News: ${rule.target}`, `${row.title} (${row.source})`);
        if (rule.repeat !== 'every') break;
      }
    }
  }
  /** Called once a morning with the IPOs that close today. The target is one issue, or 'all'. */
  function onIpos(issues) {
    for (const rule of rules) {
      if (!rule.on || rule.scope !== 'ipo') continue;
      const mine = issues.filter(issue => rule.target === 'all' || String(issue.id) === rule.target), own = now(rule.id) ?? rule;
      if (mine.length && (!own.fired || istDate(own.fired) !== clock.today())) send({ ...own, repeat: rule.target === 'all' ? own.repeat : 'once' }, null, rule.name || 'An IPO closes today', mine.map(issue => issue.name ?? issue.symbol).join(', ') + (mine.length > 1 ? ' close today' : ' closes today'));
    }
  }
  return {
    load, save, onNews, onIpos, onPrices: keys => { try { onPrices(keys); } catch (error) { log('Alerts failed: ' + error.message); } }, onScans,
    list: () => rules,
    remove(id) { memory.delete(id); const gone = store.dropDoc('alert', id); load(); return gone; },
    turn(id, on) { const rule = store.doc('alert', id); if (!rule) throw Object.assign(new Error('That alert no longer exists'), { status: 404 }); return save(id, { ...rule, on }); },
    log: (limit = 200) => store.all('SELECT * FROM alert_log ORDER BY t DESC, id DESC LIMIT ?', limit),
    clearLog: () => store.run('DELETE FROM alert_log').changes,
  };
}
