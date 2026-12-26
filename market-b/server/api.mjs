/** What the page can ask for. Everything is under /api/mb/v1 and needs the sign-in cookie. */
import { mineMatcher } from '../../src/market-s/data/news.js';
import { pairView } from '../../src/market-s/data/rates.js';
import { RANKS } from './fundBook.mjs';
import { fieldList } from './calc/fields.mjs';
import { compile, FUNCTION_NAMES } from './calc/formula.mjs';
import { FIELDS } from './calc/fields.mjs';
import { compareLines } from './calc/line.mjs';
import { addDays, dayNumber } from './clock.mjs';
import { isListed } from './live.mjs';

const DOC_KINDS = new Set(['layout', 'list', 'scan', 'view', 'note', 'settings', 'goal', 'transfer', 'plan']);
const fail = (message, status = 400) => { throw Object.assign(new Error(message), { status }); };
const isKey = value => typeof value === 'string' && value.length < 120 && /^[A-Z_]+\|[^<>"\\]+$/.test(value);
const keysOf = value => { const keys = Array.isArray(value) ? value : fail('Send a list of symbols'); if (keys.length > 2_000 || !keys.every(isKey)) fail('That list has a symbol that can\'t be read'); return [...new Set(keys)]; };
const idOf = value => (/^[\w-]{1,60}$/.test(value ?? '') ? value : fail('That name can\'t be used'));
const codeOf = key => { const code = Number(String(key).slice(5)); return Number.isInteger(code) && code > 0 && code < 1e8 ? code : fail('Choose a fund'); };
const accountOf = query => String(query.get('account') ?? '').slice(0, 40) || null;
const idsOf = value => { const ids = Array.isArray(value) ? value.slice(0, 5_000).map(String) : []; return ids.length ? ids : fail('Choose at least one row'); };
const number = (value, least, most, otherwise) => { const parsed = value === null || value === undefined || value === '' ? NaN : Number(value); return Number.isFinite(parsed) ? Math.min(most, Math.max(least, Math.trunc(parsed))) : otherwise; };

export function createApi(app) {
  const { store, clock, live, symbols, history, board, scans, alerts, phone, past, options, world, jobs, health, upstox, tokens, companies, funds, fundBook, portfolio } = app;

  /** Checks what is kept, so a broken file or an old page can't leave something the screens can't open. */
  function checkDoc(kind, body) {
    if (!body || typeof body !== 'object' || Array.isArray(body) || JSON.stringify(body).length > 200_000) fail('That can\'t be kept');
    if (kind === 'list') return { name: String(body.name ?? '').trim().slice(0, 60) || 'List', keys: keysOf(body.keys ?? []).slice(0, 500) };
    if (kind === 'scan') {
      const clean = { name: String(body.name ?? '').trim().slice(0, 60) || 'Scan', rule: String(body.rule ?? ''), universe: String(body.universe ?? 'all'), columns: (body.columns ?? ['PRICE', 'CHANGE']).slice(0, 24).map(String), sort: body.sort ? String(body.sort) : null, down: body.down !== false, ...(body.screen ? { screen: true } : {}), labels: Object.fromEntries(Object.entries(body.labels ?? {}).slice(0, 24).map(([rule, label]) => [String(rule).slice(0, 400), String(label).trim().slice(0, 40)])) };
      for (const text of [clean.rule, ...clean.columns, ...(clean.sort ? [clean.sort] : [])]) compile(text, FIELDS);
      return clean;
    }
    return body;
  }

  const routes = {
    'GET /state': () => ({
      ...live.status(), now: clock.now(), token: tokens.status(), board: board.info(), symbols: symbols.count(), history: { ...history.backlog(), ...history.totals() },
      sources: health.list().filter(row => row.error).map(row => row.label), alerts: store.get('SELECT COUNT(*) AS count FROM alert_log WHERE t>?', clock.now() - 86_400_000).count, size: store.size(), room: store.room(), newer: app.newer.found(),
    }),
    /** Funds come after shares and the rest, unless only one kind is wanted. */
    'GET /search': ({ query }) => {
      const text = String(query.get('q') ?? '').slice(0, 60), limit = number(query.get('limit'), 1, 40, 12), only = query.get('only');
      if (only === 'funds') return fundBook.search(text, limit);
      const found = symbols.search(text, only ? 40 : limit);
      if (only === 'shares') return found.filter(row => /_EQ\|/.test(row.key)).slice(0, limit);
      if (only === 'owned') return [...found.filter(row => /_EQ\|/.test(row.key)).slice(0, 7), ...fundBook.search(text, limit)].slice(0, limit);
      const some = fundBook.search(text, 5);
      return [...found.slice(0, some.length ? Math.max(limit - some.length, 5) : limit), ...some].slice(0, limit);
    },
    'POST /follow': ({ body }) => live.follow(String(body.screen), keysOf(body.keys)) ?? fail('This page is not connected yet', 409),
    /** What a table needs besides live prices. The page works out its columns itself, with the same rule language. */
    'POST /about': ({ body }) => ({
      elapsed: board.elapsed(),
      rows: keysOf(body.keys).slice(0, 1_000).map(key => { const row = symbols.get(key); return { key, i: { symbol: row?.symbol ?? key.split('|')[1], name: row?.name ?? '', isin: row?.isin ?? null, lot: row?.lot ?? null, expiry: row?.expiry ?? null }, q: live.get(key), s: key.startsWith('FUND|') ? fundBook.statsOf(Number(key.slice(5))) : history.statsOf(key), or: board.range(key), f: row?.isin ? companies.figures(row.isin) : null }; }),
    }),
    'GET /bars': async ({ query }) => {
      const key = query.get('key'); if (!isKey(key)) fail('Choose a symbol');
      const size = isListed(key) ? number(query.get('size'), 0, 240, 0) : 0;
      if (key.startsWith('FUND|')) await funds.history(codeOf(key));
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
    /** Would this rule have made money? The answer comes later, and the live line says when. */
    'GET /past-test': () => past.status(),
    'POST /past-test': ({ body }) => past.start(body),
    'DELETE /past-test': () => past.stop(),
    'GET /scans': () => ({ scans: scans.list(), counts: scans.counts() }),

    'GET /docs/:kind': ({ kind }) => (DOC_KINDS.has(kind) ? store.docs(kind) : fail('There is no such thing to list', 404)),
    'GET /docs/:kind/:id': ({ kind, id }) => (DOC_KINDS.has(kind) ? store.doc(kind, idOf(id)) : fail('There is no such thing', 404)),
    'PUT /docs/:kind/:id': ({ kind, id, body }) => {
      if (!DOC_KINDS.has(kind)) fail('That can\'t be kept', 404);
      const saved = store.putDoc(kind, idOf(id), checkDoc(kind, body));
      if (kind === 'list') { app.keepLists(); alerts.load(); }
      if (kind === 'plan') portfolio.changed();
      live.tell('doc', { kind, id });
      return saved;
    },
    'DELETE /docs/:kind/:id': ({ kind, id }) => {
      if (!DOC_KINDS.has(kind)) fail('There is no such thing', 404);
      const gone = store.dropDoc(kind, idOf(id));
      if (kind === 'list') { app.keepLists(); alerts.load(); }
      if (kind === 'plan') portfolio.changed();
      live.tell('doc', { kind, id });
      return { gone };
    },

    'GET /sectors': () => app.sectors(),
    'GET /brief': ({ query }) => { const day = query.get('day'); return app.brief.of(day ? (/^20\d{6}$/.test(day) ? Number(day) : fail('Choose a day')) : null); },
    'GET /in-use': () => app.inUse(),
    'GET /exports': () => ({ ...app.exports.settings(), choices: app.exports.choices(), folder: app.exports.folder, days: app.exports.days() }),
    'POST /exports': ({ body }) => ({ note: app.exports.write(Array.isArray(body.tables) ? body.tables.map(String).slice(0, 100) : undefined, body.kind === 'json' ? 'json' : body.kind === 'csv' ? 'csv' : undefined) }),
    'GET /setup': () => app.exports.setup(DOC_KINDS, alerts.list()),
    /** Everything is checked before anything is kept. What is on this PC and not in the file stays. */
    'POST /setup': ({ body }) => {
      const file = app.exports.readSetup(String(body.text ?? '')), left = [];
      const docs = file.docs.flatMap(({ kind, id, value }) => { try { if (!DOC_KINDS.has(kind)) fail('unknown kind'); return [[kind, idOf(id), checkDoc(kind, value)]]; } catch (error) { left.push(`${kind}: ${error.message}`); return []; } });
      store.together(() => { for (const doc of docs) store.putDoc(...doc); });
      app.keepLists(); let rules = 0;
      for (const { id, value } of file.alerts) { try { alerts.save(idOf(id), value); rules += 1; } catch (error) { left.push(`Alert "${value?.name || value?.rule || id}": ${error.message}`); } }
      portfolio.changed(); live.tell('restored', {});
      return { kept: docs.length, alerts: rules, left: left.slice(0, 20) };
    },

    'GET /shared': async () => { await app.knowNames(); return app.shared.look(); },
    'POST /shared/add': async ({ body }) => { await app.knowNames(); const made = await app.shared.make(String(body.kind), String(body.name)); const doc = store.putDoc(made.kind, made.id, checkDoc(made.kind, made.value)); app.keepLists(); live.tell('doc', { kind: made.kind, id: made.id }); return { name: doc.name }; },
    'POST /shared/text': ({ body }) => app.shared.write(Array.isArray(body.chosen) ? body.chosen.slice(0, 100).map(String) : []),

    'GET /alerts': () => ({ rules: alerts.list().map(({ was: _, ...rule }) => rule), log: alerts.log(200) }),
    'PUT /alerts/:id': ({ id, body }) => { const { was: _, ...saved } = alerts.save(idOf(id), body); return saved; },
    'POST /alerts/:id/turn': ({ id, body }) => { const { was: _, ...saved } = alerts.turn(idOf(id), Boolean(body.on)); return saved; },
    'DELETE /alerts/:id': ({ id }) => ({ gone: alerts.remove(idOf(id)) }),
    'DELETE /alert-log': () => ({ gone: alerts.clearLog() }),
    'GET /phone': () => phone.status(),
    'PUT /phone': ({ body }) => phone.set({ on: body.on, brief: body.brief, day: body.day, fresh: body.fresh === true }),
    'POST /phone/test': () => phone.test(),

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

    'GET /company': ({ query }) => app.company(isKey(query.get('key')) ? query.get('key') : fail('Choose a share')),
    'GET /index-value': () => ({ rows: app.indexValue() }),
    'GET /index-value/:name': ({ name }) => store.all('SELECT day,close,pe,pb,dy FROM index_value WHERE name=? ORDER BY day', name),
    'GET /fund-kinds': () => ({ kinds: fundBook.kinds(), ranks: RANKS }),
    'GET /funds': ({ query }) => fundBook.table({ group: query.get('group') ?? 'Equity', kind: query.get('kind') || null, plan: query.get('plan') === 'regular' ? 'regular' : 'direct', option: query.get('option') === 'payout' ? 'payout' : 'growth' }, query.get('by')),
    'GET /fund': ({ query }) => fundBook.page(codeOf('FUND|' + query.get('code'))),
    /** Up to ten symbols of any kind from one starting point. */
    'POST /compare': async ({ body }) => {
      const keys = keysOf(body.keys).slice(0, 10), from = number(body.from, 0, 21_000_101, 0), lines = [], failed = [];
      await Promise.all(keys.map(async (key, index) => {
        try { if (key.startsWith('FUND|')) await funds.history(codeOf(key)); lines[index] = await history.days(key); } catch (error) { failed.push({ key, message: error.message }); }
      }));
      const held = keys.map((key, index) => ({ key, rows: lines[index] ?? [] })).filter(item => item.rows.length > 1), result = held.length ? compareLines(held.map(item => item.rows), from) : null;
      return { from: result?.from ?? null, to: result?.to ?? null, days: result?.days ?? [], alike: result?.alike ?? [], failed, lines: held.map((item, index) => ({ key: item.key, symbol: symbols.get(item.key)?.symbol ?? item.key.split('|')[1], first: item.rows[0].day, ...(result ? { ...result.lines[index], points: result.lines[index].points.map(value => Math.round(value * 100) / 100) } : { points: [] }) })) };
    },
    /** What the currency page lists. Prices of these come over the live line. */
    'GET /board': () => {
      const world = symbols.indices().filter(row => row.segment.startsWith('GLOBAL')), seen = new Set(), today = dayNumber(clock.today());
      const mcx = symbols.futures().filter(row => row.segment === 'MCX_FO' && row.expiry >= today && !seen.has(row.underlying ?? row.name) && seen.add(row.underlying ?? row.name));
      return { mcx: mcx.map(row => row.key), world: world.map(row => row.key) };
    },
    /** Dividends, splits, bonuses and rights of your own shares, or of every share whose events are held. */
    'GET /events': ({ query }) => {
      const today = clock.today(), mine = query.get('who') !== 'all', from = number(query.get('from'), 20_000_101, 21_000_101, dayNumber(addDays(today, -400))), to = number(query.get('to'), 20_000_101, 21_000_101, dayNumber(addDays(today, 365)));
      const shares = mine ? app.ownShares() : companies.withActions();
      return { rows: companies.events(shares, from, to), shares: shares.length, waiting: mine ? shares.filter(share => !companies.partsOf(share.isin).actionsAt).length : 0 };
    },
    'GET /portfolio': ({ query }) => portfolio.overview(accountOf(query)),
    'GET /portfolio/returns': ({ query }) => portfolio.returns(accountOf(query), isKey(query.get('index')) ? query.get('index') : undefined),
    'GET /portfolio/tax': ({ query }) => portfolio.tax(accountOf(query)),
    'POST /portfolio/try': ({ body }) => portfolio.trySale(body),
    'GET /portfolio/missing': ({ query }) => portfolio.suggested(accountOf(query)),
    'POST /portfolio/missing': ({ body }) => (body.dismiss ? portfolio.dismiss(idsOf(body.ids)) : portfolio.takeSuggested(idsOf(body.ids))),
    'POST /portfolio/holding': ({ body }) => (body.is ? portfolio.rename(keysOf([body.key])[0], keysOf([body.is])[0]) : portfolio.setHolding({ ...body, key: keysOf([body.key])[0] })),
    'POST /portfolio/open': async ({ body }) => {
      const complete = await app.knowNames(), seen = portfolio.open(String(body.name ?? ''), body.text, body.account);
      if (!complete && seen.unknown.length) fail('The lists of shares and funds have not arrived yet, so the names in this file can\'t be matched. Check the internet connection and choose the file again in a few minutes', 503);
      return seen;
    },
    'POST /portfolio/preview': ({ body }) => portfolio.preview(body),
    'POST /portfolio/import': ({ body }) => { const result = portfolio.take(body); app.keepLists(); alerts.load(); return result; },
    'GET /portfolio/imports': () => portfolio.imports(),
    'DELETE /portfolio/imports/:id': ({ id }) => { const result = portfolio.undo(idOf(id)); app.keepLists(); alerts.load(); return result; },
    'GET /trades': ({ query }) => portfolio.trades(accountOf(query)),
    'POST /trades': ({ body }) => portfolio.save(body),
    'POST /trades/remove': ({ body }) => portfolio.remove(idsOf(body.ids)),

    'GET /ipos/:id': async ({ id }) => app.ipo(id),
    'GET /results': ({ query }) => app.results(query.get('who') === 'all'),
    'GET /ipos': () => store.all('SELECT id,status,json,t FROM ipos').map(row => ({ ...JSON.parse(row.json), id: row.id, status: row.status, t: row.t })),
    'GET /coming': () => app.coming(),
    'GET /flows': () => store.all('SELECT kind,day,buy,sell FROM flows ORDER BY day DESC LIMIT 2000'),
    'GET /news': ({ query }) => {
      const words = String(query.get('q') ?? '').slice(0, 80).replace(/[%_]/g, ' ').trim(), key = query.get('key'), topic = query.get('topic'), limit = number(query.get('limit'), 1, 300, 100);
      // A story carries the shares it was filed under, so the page can name them.
      const about = rows => rows.map(row => ({ ...row, shares: row.keys.split(',').filter(Boolean).slice(0, 4).map(each => ({ key: each, symbol: symbols.get(each)?.symbol ?? each.split('|')[1] })) }));
      if (query.get('who') === 'mine') {
        const own = app.ownShares(), held = new Set(own.map(share => share.key)), named = mineMatcher(own.map(share => 'NSE:' + share.symbol), portfolio.keys().filter(each => each.startsWith('FUND|')).map(each => symbols.get(each)?.name)), found = text => !words || text.toLowerCase().includes(words.toLowerCase());
        return about(store.all('SELECT * FROM news ORDER BY t DESC LIMIT 5000').filter(row => (row.keys.split(',').some(each => held.has(each)) || named(row.title)) && found(row.title)).slice(0, limit));
      }
      if (topic) return about(store.all('SELECT * FROM news WHERE topics LIKE ? AND title LIKE ? ORDER BY t DESC LIMIT ?', `%${topic.replace(/[^\w ]/g, '')}%`, `%${words}%`, limit));
      if (key) return about(store.all("SELECT * FROM news WHERE ','||keys||',' LIKE ? ORDER BY t DESC LIMIT ?", `%,${key},%`, limit));
      return about(store.all('SELECT * FROM news WHERE title LIKE ? ORDER BY t DESC LIMIT ?', `%${words}%`, limit));
    },
    'GET /world': () => {
      const rates = world.value('rates');
      return { pairs: ['USD', 'OMR', 'EUR', 'GBP', 'AED'].map(code => pairView(rates, code + '/INR')).filter(Boolean), policy: world.value('policy'), inflation: world.value('inflation'), growth: world.value('growth') };
    },

    'GET /data': () => ({
      sources: health.list(), limits: upstox.limits(), stream: live.status().stream, jobs: jobs.list(), backlog: { ...history.backlog(), ...history.totals() }, companies: companies.backlog(),
      gaps: history.gaps(60), backups: app.backups(), size: store.size(), room: store.room(), home: app.paths.home, token: tokens.status(),
    }),
    'POST /jobs/:id/run': async ({ id }) => jobs.runNow(id),
    'POST /fill': async ({ body }) => { const key = keysOf([body.key])[0]; if (!isListed(key)) fail('That has no history to fetch'); await history.fillDays(key, { background: false }); return history.coverage(key); },
    'POST /backup': () => ({ note: app.backup(clock.today() + '-' + String(clock.minutes()).padStart(4, '0')), backups: app.backups() }),
    'POST /restore': async ({ body }) => { await past.stop(); app.restore(String(body.name)); live.tell('restored', {}); return { ok: true }; },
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
