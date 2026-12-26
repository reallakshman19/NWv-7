/** Lists, scans and layouts that family and friends share in one public text file. Adding makes a copy here. Nothing is ever sent. */
import crypto from 'node:crypto';
import { readShared, SHARED_EDIT_PAGE, SHARED_MAX_BYTES, SHARED_URL } from '../../src/market-s/data/shared.js';
import { compile } from './calc/formula.mjs';
import { FIELDS } from './calc/fields.mjs';
import { request, SourceError } from './net.mjs';
import { READY_SCANS, READY_SCREENS } from './scans.mjs';

const READY = new Set([...READY_SCANS, ...READY_SCREENS].map(scan => scan.id)), GROUPS = new Set(['all', 'main', 'small', 'futures', 'top500', 'trusts']);
const refuse = (message, status = 400) => { throw Object.assign(new Error(message), { status }); };
const freshId = prefix => `${prefix}-${crypto.randomUUID().slice(0, 13)}`;
const whole = (value, least, most) => Math.min(most, Math.max(least, Math.trunc(Number(value)) || 0));
/** What a scan is made of. A group such as "my list" or "my holdings" means something only on one PC. */
const scanOf = ({ rule, universe, columns, sort, down, labels, screen }) => ({
  rule: String(rule ?? ''), universe: GROUPS.has(universe) ? universe : 'all', ...(Array.isArray(columns) ? { columns: columns.slice(0, 24).map(String) } : {}), ...(sort ? { sort: String(sort) } : {}), down: down !== false,
  ...(labels && typeof labels === 'object' ? { labels: Object.fromEntries(Object.entries(labels).slice(0, 24).map(([column, label]) => [column, String(label).slice(0, 40)])) } : {}), ...(screen ? { screen: true } : {}),
});
/** The place and kind of each panel. Its own title, list and symbol stay out. */
const panelOf = ({ type, x, y, w, h, group, scan, all, chart }) => ({
  type: String(type), x: whole(x, 0, 23), y: whole(y, 0, 2_000), w: whole(w, 4, 24), h: whole(h, 4, 60), group: /^[A-C]$/.test(group) ? group : 'A', ...(READY.has(scan) ? { scan } : {}), ...(all === true ? { all } : {}),
  ...(chart && typeof chart === 'object' ? { chart: { size: String(chart.size ?? '5').slice(0, 3), ...(Array.isArray(chart.studies) ? { studies: chart.studies.slice(0, 12).map(String) } : {}) } } : {}),
});
const panelsOf = value => (Array.isArray(value?.panels) ? value.panels : []).filter(panel => /^[a-z]{1,20}$/.test(panel?.type)).slice(0, 40).map(panelOf);
const named = text => String(text ?? '').replace(/[[\]\s]+/g, ' ').trim().slice(0, 60) || 'No name';

export function createShared({ store, symbols, health, fetchImpl = fetch }) {
  async function read() {
    try {
      const reply = await request(SHARED_URL, { fetchImpl, maxBytes: SHARED_MAX_BYTES, headers: { Accept: 'text/plain' } });
      if (reply.status !== 200 && reply.status !== 404) throw new SourceError('The shared lists answered ' + reply.status, { status: reply.status });
      health.ok('shared');
      return readShared(reply.status === 404 ? '' : reply.bytes.toString('utf8'));
    } catch (error) { health.failed('shared', error); throw error; }
  }
  /** One row for everything in the file, with what it would add here. */
  function rowsOf({ stocks, funds, scans, layouts }) {
    const mine = { list: store.docs('list'), scan: store.docs('scan'), layout: store.docs('layout') };
    const listRow = (kind, keyOf) => ({ name, items }) => {
      const found = items.map(item => [item, symbols.get(keyOf(item))]), here = found.filter(([, row]) => row), keys = here.map(([, row]) => row.key);
      return { kind, name, items: here.map(([, row]) => (kind === 'funds' ? row.name : row.symbol)), missing: found.filter(([, row]) => !row).map(([item]) => item), have: keys.length > 0 && mine.list.some(list => list.name === name && keys.every(key => list.keys?.includes(key))), value: { name, keys } };
    };
    return [
      ...stocks.map(listRow('stocks', symbol => symbols.bySymbol(symbol)?.key ?? '')), ...funds.map(listRow('funds', code => 'FUND|' + code)),
      ...scans.map(({ name, value }) => {
        const scan = scanOf(value); let problem = null;
        try { for (const text of [scan.rule, ...(scan.columns ?? []), ...(scan.sort ? [scan.sort] : [])]) compile(text, FIELDS); } catch (error) { problem = error.message; }
        return { kind: 'scan', name, screen: scan.screen === true, rule: scan.rule, problem, have: mine.scan.some(own => own.rule === scan.rule), value: { name, ...scan } };
      }),
      ...layouts.map(({ name, value }) => { const panels = panelsOf(value); return { kind: 'layout', name, panels: panels.map(panel => panel.type), problem: panels.length ? null : 'It has no panels', have: mine.layout.some(own => own.name === name), value: { name, panels } }; }),
    ];
  }
  return {
    async look() { return { rows: rowsOf(await read()).map(({ value: _, ...row }) => row), page: SHARED_EDIT_PAGE }; },
    /** What to keep, with a name of its own here, so nothing you have is replaced. */
    async make(kind, name) {
      const row = rowsOf(await read()).find(found => found.kind === kind && found.name === name) ?? refuse('That is no longer in the shared lists', 404);
      if (row.problem) refuse(row.problem);
      if (row.value.keys?.length === 0) refuse('Nothing in that list is known here');
      if (row.kind === 'layout') return { kind: 'layout', id: freshId('shared'), value: { name, panels: row.value.panels.map(panel => ({ id: freshId(panel.type), ...panel })) } };
      return { kind: row.kind === 'scan' ? 'scan' : 'list', id: freshId('shared'), value: row.value };
    },
    /** The text for the shared file. It has names, rules and places of panels: no amounts, notes or trades. */
    write(chosen) {
      const parts = [], left = [];
      for (const [kind, id] of chosen.map(text => text.split('|'))) {
        const doc = ['list', 'scan', 'layout'].includes(kind) ? store.doc(kind, id) : null; if (!doc) { left.push('One of them is gone'); continue; }
        const name = named(doc.name);
        if (kind === 'list') {
          const rows = (doc.keys ?? []).map(symbols.get).filter(Boolean), stocks = rows.filter(row => row.segment === 'NSE_EQ'), funds = rows.filter(row => String(row.key).startsWith('FUND|')), others = (doc.keys ?? []).length - stocks.length - funds.length;
          if (stocks.length) parts.push(`[Stocks: ${name}]\n${stocks.map(row => row.symbol).join(', ')}`);
          if (funds.length) parts.push(`[Funds: ${name}]\n${funds.map(row => `${row.key.slice(5)} ${row.name}`).join('\n')}`);
          if (others) left.push(`${name}: ${others} that are not NSE shares or funds`);
        } else if (kind === 'scan') { const { screen, ...scan } = scanOf(doc); parts.push(`[${screen ? 'Screen' : 'Scan'}: ${name}]\n${JSON.stringify(scan)}`); if (doc.universe && doc.universe !== scan.universe) left.push(`${name}: it will look at all shares, because your own lists and holdings stay here`); }
        else { const panels = panelsOf(doc); if (panels.length) parts.push(`[Layout: ${name}]\n${JSON.stringify({ panels })}`); if ((doc.panels ?? []).some(panel => panel.title || panel.list || (panel.scan && !READY.has(panel.scan)))) left.push(`${name}: titles, lists and own scans of its panels`); }
      }
      return { text: parts.length ? parts.join('\n\n') + '\n' : '', left, page: SHARED_EDIT_PAGE };
    },
  };
}
