/** What the page can ask for. Everything is under /api/mb/v1 and needs the sign-in cookie. */
import { pairView } from '../../src/market-s/data/rates.js';
import { fieldList } from './calc/fields.mjs';
import { compile, FUNCTION_NAMES } from './calc/formula.mjs';
import { FIELDS } from './calc/fields.mjs';
import { dayNumber } from './clock.mjs';
import { isListed } from './live.mjs';

const DOC_KINDS = new Set(['layout', 'list', 'scan', 'view', 'note', 'settings']);
const fail = (message, status = 400) => { throw Object.assign(new Error(message), { status }); };
const isKey = value => typeof value === 'string' && value.length < 120 && /^[A-Z_]+\|[^<>"\\]+$/.test(value);
const keysOf = value => { const keys = Array.isArray(value) ? value : fail('Send a list of symbols'); if (keys.length > 2_000 || !keys.every(isKey)) fail('That list has a symbol that can\'t be read'); return [...new Set(keys)]; };
const idOf = value => (/^[\w-]{1,60}$/.test(value ?? '') ? value : fail('That name can\'t be used'));
const number = (value, least, most, otherwise) => { const parsed = Number(value); return Number.isFinite(parsed) ? Math.min(most, Math.max(least, Math.trunc(parsed))) : otherwise; };

export function createApi(app) {
  const { store, clock, live, symbols, history, board, scans, alerts, options, world, jobs, health, upstox, tokens } = app;

  /** Checks what is kept, so a broken file or an old page can't leave something the screens can't open. */
  function checkDoc(kind, body) {
    if (!body || typeof body !== 'object' || Array.isArray(body) || JSON.stringify(body).length > 200_000) fail('That can\'t be kept');
    if (kind === 'list') return { name: String(body.name ?? '').trim().slice(0, 60) || 'List', keys: keysOf(body.keys ?? []).slice(0, 500) };
    if (kind === 'scan') {
      const clean = { name: String(body.name ?? '').trim().slice(0, 60) || 'Scan', rule: String(body.rule ?? ''), universe: String(body.universe ?? 'all'), columns: (body.columns ?? ['PRICE', 'CHANGE']).slice(0, 24).map(String), sort: body.sort ? String(body.sort) : null, down: body.down !== false };
      for (const text of [clean.rule, ...clean.columns, ...(clean.sort ? [clean.sort] : [])]) compile(text, FIELDS);
      return clean;
    }
    return body;
  }

  const routes = {
    'GET /state': () => ({
      ...live.status(), now: clock.now(), token: tokens.status(), board: board.info(), symbols: symbols.count(), history: { ...history.backlog(), ...history.totals() },
      sources: health.list().filter(row => row.error).map(row => row.label), alerts: store.get('SELECT COUNT(*) AS count FROM alert_log WHERE t>?', clock.now() - 86_400_000).count, size: store.size(),
    }),
    'GET /search': ({ query }) => symbols.search(String(query.get('q') ?? '').slice(0, 60), number(query.get('limit'), 1, 40, 12)),
    'POST /follow': ({ body }) => live.follow(String(body.screen), keysOf(body.keys)) ?? fail('This page is not connected yet', 409),
    /** What a table needs besides live prices. The page works out its columns itself, with the same rule language. */
    'POST /about': ({ body }) => ({
      elapsed: board.elapsed(),
      rows: keysOf(body.keys).slice(0, 1_000).map(key => { const row = symbols.get(key); return { key, i: { symbol: row?.symbol ?? key.split('|')[1], name: row?.name ?? '', isin: row?.isin ?? null, lot: row?.lot ?? null, expiry: row?.expiry ?? null }, q: live.get(key), s: isListed(key) ? history.statsOf(key) : null, or: board.range(key), f: null }; }),
    }),
    'GET /bars': async ({ query }) => {
      const key = query.get('key'); if (!isKey(key)) fail('Choose a symbol');
      const size = number(query.get('size'), 0, 240, 0);
      const rows = size ? await history.minutes(key, { size, count: number(query.get('days'), 1, 90, 2) }) : await history.days(key, { count: number(query.get('count'), 1, 100_000, 100_000) });
      return { key, size, rows, about: symbols.get(key) };
    },
    'GET /levels': ({ query }) => app.levels(isKey(query.get('key')) ? query.get('key') : fail('Choose a symbol')),
    'GET /breadth': () => ({ now: board.breadth(), past: store.all('SELECT * FROM breadth ORDER BY day DESC LIMIT 260').reverse() }),
    'GET /fields': () => ({ fields: fieldList(), functions: FUNCTION_NAMES }),
    'POST /rule': ({ body }) => { try { return { ok: true, ...scans.check(String(body.rule ?? '')) }; } catch (error) { if (error.name !== 'FormulaError') throw error; return { ok: false, message: error.message, at: error.at }; } },
    'POST /scan': ({ body }) => {
      const result = scans.run({ rule: String(body.rule ?? ''), universe: String(body.universe ?? 'all'), columns: (body.columns ?? ['PRICE', 'CHANGE']).slice(0, 24).map(String), sort: body.sort ? String(body.sort) : null, down: body.down !== false, limit: number(body.limit, 1, 500, 200) });
      return { ...result, rows: result.rows.map(row => ({ ...row, since: body.id ? scans.since(body.id, row.key) : null })) };
    },
    'GET /scans': () => ({ scans: scans.list(), counts: scans.counts() }),

    'GET /docs/:kind': ({ kind }) => (DOC_KINDS.has(kind) ? store.docs(kind) : fail('There is no such thing to list', 404)),
    'GET /docs/:kind/:id': ({ kind, id }) => (DOC_KINDS.has(kind) ? store.doc(kind, idOf(id)) : fail('There is no such thing', 404)),
    'PUT /docs/:kind/:id': ({ kind, id, body }) => {
      if (!DOC_KINDS.has(kind)) fail('That can\'t be kept', 404);
      const saved = store.putDoc(kind, idOf(id), checkDoc(kind, body));
      if (kind === 'list') { app.keepLists(); alerts.load(); }
      live.tell('doc', { kind, id });
      return saved;
    },
    'DELETE /docs/:kind/:id': ({ kind, id }) => {
      if (!DOC_KINDS.has(kind)) fail('There is no such thing', 404);
      const gone = store.dropDoc(kind, idOf(id));
      if (kind === 'list') { app.keepLists(); alerts.load(); }
      live.tell('doc', { kind, id });
      return { gone };
    },

    'GET /alerts': () => ({ rules: alerts.list().map(({ was: _, ...rule }) => rule), log: alerts.log(200) }),
    'PUT /alerts/:id': ({ id, body }) => { const { was: _, ...saved } = alerts.save(idOf(id), body); return saved; },
    'POST /alerts/:id/turn': ({ id, body }) => { const { was: _, ...saved } = alerts.turn(idOf(id), Boolean(body.on)); return saved; },
    'DELETE /alerts/:id': ({ id }) => ({ gone: alerts.remove(idOf(id)) }),
    'DELETE /alert-log': () => ({ gone: alerts.clearLog() }),

    'GET /options': () => ({ unders: options.unders(), kept: options.keptKeys() }),
    'GET /options/expiries': ({ query }) => symbols.expiries(String(query.get('key'))),
    'GET /options/chain': ({ query }) => {
      const key = query.get('key'), expiry = number(query.get('expiry'), 20_000_101, 21_000_101, 0);
      if (!isKey(key) || !expiry) fail('Choose an expiry date');
      if (query.get('at')) return options.earlier(key, expiry, Number(query.get('at'))) ?? fail('Nothing was kept for that time', 404);
      return options.chain(key, expiry);
    },
    'GET /options/day': async ({ query }) => {
      const key = String(query.get('key')), expiry = Number(query.get('expiry')), date = /^\d{4}-\d{2}-\d{2}$/.test(query.get('date') ?? '') ? query.get('date') : clock.latestSession();
      return { date, before: clock.previousTradingDay(date), times: options.times(key, expiry, date), ...(await options.ratioDay(key, expiry, date)) };
    },
    'GET /futures': ({ query }) => options.futures({ segment: query.get('segment') === 'MCX_FO' ? 'MCX_FO' : 'NSE_FO', expiry: number(query.get('expiry'), 0, 21_000_101, 0) }),

    'GET /coming': () => app.coming(),
    'GET /flows': () => store.all('SELECT kind,day,buy,sell FROM flows ORDER BY day DESC LIMIT 2000'),
    'GET /news': ({ query }) => {
      const words = String(query.get('q') ?? '').slice(0, 80).replace(/[%_]/g, ' ').trim(), key = query.get('key'), limit = number(query.get('limit'), 1, 300, 100);
      if (key) return store.all("SELECT * FROM news WHERE ','||keys||',' LIKE ? ORDER BY t DESC LIMIT ?", `%,${key},%`, limit);
      return store.all('SELECT * FROM news WHERE title LIKE ? ORDER BY t DESC LIMIT ?', `%${words}%`, limit);
    },
    'GET /world': () => {
      const rates = world.value('rates');
      return { pairs: ['USD', 'OMR', 'EUR', 'GBP', 'AED'].map(code => pairView(rates, code + '/INR')).filter(Boolean), policy: world.value('policy'), inflation: world.value('inflation'), growth: world.value('growth') };
    },

    'GET /data': () => ({
      sources: health.list(), limits: upstox.limits(), stream: live.status().stream, jobs: jobs.list(), backlog: { ...history.backlog(), ...history.totals() },
      gaps: history.gaps(60), backups: app.backups(), size: store.size(), home: app.paths.home, token: tokens.status(),
    }),
    'POST /jobs/:id/run': async ({ id }) => jobs.runNow(id),
    'POST /fill': async ({ body }) => { const key = keysOf([body.key])[0]; if (!isListed(key)) fail('That has no history to fetch'); await history.fillDays(key, { background: false }); return history.coverage(key); },
    'POST /backup': () => ({ note: app.backup(clock.today() + '-' + String(clock.minutes()).padStart(4, '0')), backups: app.backups() }),
    'POST /restore': ({ body }) => { app.restore(String(body.name)); live.tell('restored', {}); return { ok: true }; },
    /** The answer never holds the token, only whether it works. */
    'PUT /token': async ({ body }) => {
      tokens.save(body.token);
      try { await upstox.test(); }
      catch (error) { if (error.code === 'token') { tokens.remove(); fail('Upstox refused that token. Copy it again from the Analytics tab', 400); } }
      live.reconnect(); app.runBoard(true).catch(error => app.log('First prices: ' + error.message)); jobs.check().catch(error => app.log('The timetable failed: ' + error.message));
      return tokens.status();
    },
    'DELETE /token': () => { tokens.remove(); live.reconnect(); return tokens.status(); },
  };
  const table = Object.entries(routes).map(([route, run]) => {
    const [method, path] = route.split(' ');
    const names = [...path.matchAll(/:(\w+)/g)].map(match => match[1]);
    return { method, pattern: new RegExp('^' + path.replace(/:\w+/g, '([^/]+)') + '$'), names, run };
  });
  return {
    today: () => dayNumber(clock.today()),
    async answer(method, path, query, body) {
      for (const route of table) {
        const match = route.method === method && route.pattern.exec(path);
        if (match) return route.run({ query, body: body ?? {}, ...Object.fromEntries(route.names.map((name, index) => [name, decodeURIComponent(match[index + 1])])) });
      }
      return fail('There is no such address', 404);
    },
  };
}
