import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { getArchive, updateArchive } from '../src/archive.js';
import { DAY_MS, ecbWindow, isTargetOpen, shiftDate } from '../src/ecb-calendar.js';
import { fetchEcbFixings } from '../src/ecb.js';
import { handleRequest } from '../src/index.js';

const NOW = Date.parse('2026-11-30T18:00:00Z');
const MONDAY = '2026-11-30';
const FRIDAY = '2026-11-27';
const PAGES_ORIGIN = 'https://reallakshman19.github.io';
const ROUTE = 'http://127.0.0.1:8788/v1/fx/usd-inr';
const HEADER = 'KEY,FREQ,CURRENCY,CURRENCY_DENOM,EXR_TYPE,EXR_SUFFIX,TIME_PERIOD,OBS_VALUE';
const migration = readFileSync(new URL('../migrations/0001_ecb_reference.sql', import.meta.url), 'utf8');

// Exercise the shipped migration and statements on SQLite, with the same atomic batch behavior as D1.
function localDb(t) {
  const sqlite = new DatabaseSync(':memory:');
  t.after(() => sqlite.close());
  sqlite.exec(migration);

  const db = {
    prepare(sql) {
      return {
        bind(...values) {
          const args = [];
          let position = 0;
          const normalized = sql.replace(/\?(\d+)?/g, (parameter, numbered) => {
            args.push(values[numbered === undefined ? position++ : Number(numbered) - 1]);
            return '?';
          });
          const statement = sqlite.prepare(normalized);
          return {
            first(column) { return statement.get(...args)?.[column] ?? null; },
            all() { return { results: statement.all(...args) }; },
            run() { return { meta: { changes: statement.run(...args).changes } }; },
          };
        },
      };
    },
    batch(statements) {
      sqlite.exec('BEGIN');
      try {
        const result = statements.map(statement => statement.run());
        sqlite.exec('COMMIT');
        return result;
      } catch (error) {
        sqlite.exec('ROLLBACK');
        throw error;
      }
    },
  };
  return { db, sqlite };
}

function row(currency, date, value) {
  return `EXR.D.${currency}.EUR.SP00.A,D,${currency},EUR,SP00,A,${date},${value}`;
}

function pair(date, usd = '1.0957', inr = '96.5100') {
  return [row('INR', date, inr), row('USD', date, usd)];
}

function csv(rows) {
  return [HEADER, ...rows, ''].join('\r\n');
}

function payload(rows) {
  return () => new Response(csv(rows));
}

function check(db, rows, now = NOW) {
  return updateArchive(db, { clock: () => now, fetchImpl: payload(rows) });
}

test('ECB expected fixing respects Central European publication time and TARGET closures', () => {
  const window = value => ecbWindow(Date.parse(value)).expectedDate;
  assert.equal(window('2026-11-30T15:14:59Z'), FRIDAY);
  assert.equal(window('2026-11-30T15:15:00Z'), MONDAY);
  assert.equal(window('2026-07-06T14:15:00Z'), '2026-07-06');
  assert.equal(window('2026-04-06T18:00:00Z'), '2026-04-02');
  assert.equal(window('2026-05-01T18:00:00Z'), '2026-04-30');
  assert.equal(window('2026-12-27T18:00:00Z'), '2026-12-24');
  assert.equal(window('2027-03-29T18:00:00Z'), '2027-03-25');
});

test('direct ECB request uses a fixed HTTPS host, bounds the window and preserves exact decimal strings', async () => {
  let requests = 0;
  const legs = await fetchEcbFixings(NOW, {
    fetchImpl(url, options) {
      requests += 1;
      const request = new URL(url);
      assert.equal(request.origin, 'https://data-api.ecb.europa.eu');
      assert.equal(request.pathname, '/service/data/EXR/D.USD+INR.EUR.SP00.A');
      assert.equal(request.searchParams.get('startPeriod'), shiftDate(MONDAY, -134));
      assert.equal(request.searchParams.get('endPeriod'), MONDAY);
      assert.equal(request.searchParams.get('detail'), 'dataonly');
      assert.equal(request.searchParams.get('format'), 'csvdata');
      assert.equal(options.redirect, 'manual');
      assert.equal(options.cache, 'no-store');
      assert.ok(options.signal instanceof AbortSignal);
      return new Response(csv([...pair(MONDAY, '1.09000', '96.5100'), ...pair(FRIDAY)]));
    },
  });
  assert.equal(requests, 1);
  assert.deepEqual(legs, [
    { date: FRIDAY, usdPerEur: '1.0957', inrPerEur: '96.5100' },
    { date: MONDAY, usdPerEur: '1.09000', inrPerEur: '96.5100' },
  ]);
});

test('wrong, partial, late and oversized upstream payloads fail admission', async () => {
  for (const [rows, outcome] of [
    [pair(FRIDAY), 'late'],
    [[...pair(FRIDAY), row('USD', MONDAY, '1.10')], 'partial'],
    [[...pair(MONDAY), row('GBP', MONDAY, '1.10')], 'invalid'],
    [[...pair(MONDAY), row('INR', MONDAY, '96.51')], 'invalid'],
    [pair(MONDAY, '0'), 'invalid'],
    [pair(MONDAY, '1e1'), 'invalid'],
    [pair(MONDAY, '1.10 '), 'invalid'],
    [pair('2026-11-29'), 'invalid'],
    [pair('2026-11-31'), 'invalid'],
    [pair('2026-12-01'), 'invalid'],
  ]) {
    await assert.rejects(fetchEcbFixings(NOW, { fetchImpl: payload(rows) }), { outcome });
  }
  const oversized = () => new Response('x'.repeat(65_537));
  await assert.rejects(fetchEcbFixings(NOW, { fetchImpl: oversized }), { outcome: 'oversized' });
  const tooLong = () => new Response('', { headers: { 'content-length': '65537' } });
  await assert.rejects(fetchEcbFixings(NOW, { fetchImpl: tooLong }), { outcome: 'oversized' });
  await assert.rejects(fetchEcbFixings(NOW, { fetchImpl: () => new Response('', { status: 429 }) }),
    { outcome: 'upstream' });
  await assert.rejects(fetchEcbFixings(NOW, { fetchImpl: () => new Response(csv(pair(MONDAY)), { status: 206 }) }),
    { outcome: 'upstream' });
  const redirect = () => Response.redirect('https://example.org', 302);
  await assert.rejects(fetchEcbFixings(NOW, { fetchImpl: redirect }), { outcome: 'upstream' });
});

test('timeout covers reading the response body after headers', async () => {
  // Node unrefs the AbortSignal timeout, so keep this test process alive while the streamed body stalls.
  const keepAlive = setTimeout(() => {}, 1_000);
  try {
    await assert.rejects(fetchEcbFixings(NOW, {
      timeoutMs: 10,
      fetchImpl(_, { signal }) {
        const body = new ReadableStream({
          start(controller) {
            signal.addEventListener('abort', () => controller.error(signal.reason), { once: true });
          },
        });
        return new Response(body);
      },
    }), { outcome: 'timeout' });
  } finally {
    clearTimeout(keepAlive);
  }
});

test('seed retains 90 fixings, expiry prunes source health, and GET exposes calendar windows only', async t => {
  const { db, sqlite } = localDb(t);
  const request = (query = '', init) => new Request(ROUTE + query, init);
  assert.equal((await handleRequest(request(), db, NOW)).status, 503);
  sqlite.prepare(`INSERT INTO ecb_source_health (started_at_ms, outcome) VALUES (?, 'timeout')`)
    .run(NOW - 30 * DAY_MS);
  const rows = [];
  for (let date = shiftDate(MONDAY, -134); date <= MONDAY; date = shiftDate(date, 1)) {
    if (isTargetOpen(date)) rows.push(...pair(date));
  }
  assert.equal((await check(db, rows)).outcome, 'admitted');
  assert.equal(sqlite.prepare('SELECT COUNT(*) AS count FROM ecb_fixing').get().count, 90);
  assert.equal(sqlite.prepare('SELECT COUNT(*) AS count FROM ecb_source_health').get().count, 1);
  assert.equal(sqlite.prepare('SELECT usd_series FROM ecb_fixing LIMIT 1').get().usd_series, 'EXR.D.USD.EUR.SP00.A');

  const fresh = await handleRequest(request('?days=7', { headers: { Origin: PAGES_ORIGIN } }), db, NOW);
  assert.equal(fresh.status, 200);
  assert.equal(fresh.headers.get('Access-Control-Allow-Origin'), PAGES_ORIGIN);
  assert.equal(fresh.headers.get('Vary'), 'Origin');
  assert.equal(fresh.headers.get('Cache-Control'), 'public, max-age=60, must-revalidate');
  const archive = await fresh.json();
  assert.deepEqual(Object.keys(archive).sort(),
    ['checkedAt', 'instrument', 'observations', 'referenceProvider', 'schemaVersion']);
  assert.equal(archive.checkedAt, NOW);
  assert.equal(archive.instrument, 'FX:USD/INR');
  assert.equal(archive.referenceProvider, 'ecb');
  assert.deepEqual(archive.observations.map(item => item.date),
    ['2026-11-23', '2026-11-24', '2026-11-25', '2026-11-26', FRIDAY, MONDAY]);
  const stale = await handleRequest(request('?days=7'), db, NOW + 2 * DAY_MS);
  assert.equal(stale.headers.get('Cache-Control'), 'no-store');
  assert.deepEqual(await stale.json(), { ...archive, observations: archive.observations.slice(2) });
  const localhost = await handleRequest(request('?days=30', { headers: { Origin: 'http://127.0.0.1:4173' } }), db, NOW);
  assert.equal(localhost.status, 200);
  assert.equal(localhost.headers.get('Access-Control-Allow-Origin'), 'http://127.0.0.1:4173');
  const forbidden = await handleRequest(request('', { headers: { Origin: PAGES_ORIGIN + '.example' } }), db, NOW);
  assert.equal(forbidden.status, 403);
  assert.equal(forbidden.headers.get('Access-Control-Allow-Origin'), null);
  assert.equal((await handleRequest(request('', { method: 'POST' }), db, NOW)).status, 405);
  assert.equal((await handleRequest(request('', { method: 'OPTIONS' }), db, NOW)).status, 204);
  assert.equal((await handleRequest(request('?days=8'), db, NOW)).status, 400);
  assert.equal((await handleRequest(request('?days=7&days=30'), db, NOW)).status, 400);
  assert.equal((await handleRequest(request('?other=7'), db, NOW)).status, 400);
  assert.deepEqual(await (await handleRequest(request(), db, NOW)).json(), await getArchive(db, 90, NOW));
});

test('a correction wins over an older overlapping response and a later old-date replay', async t => {
  const { db, sqlite } = localDb(t);
  assert.equal((await check(db, pair(FRIDAY), NOW - 4 * DAY_MS)).outcome, 'invalid');
  const seededAt = Date.parse('2026-11-30T08:00:00Z');
  assert.equal((await check(db, pair(FRIDAY), seededAt)).outcome, 'admitted');
  let settleResponse;
  let startResponse;
  const queued = new Promise(resolve => { startResponse = resolve; });
  const older = updateArchive(db, {
    clock: () => NOW,
    fetchImpl: () => new Promise(resolve => {
      settleResponse = resolve;
      startResponse();
    }),
  });
  await queued;
  const corrected = [...pair(FRIDAY, '1.0900'), ...pair(MONDAY, '1.0981')];
  assert.equal((await check(db, corrected, NOW + 1)).outcome, 'admitted');
  settleResponse(new Response(csv([...pair(FRIDAY), ...pair(MONDAY)])));
  assert.equal((await older).outcome, 'superseded');
  assert.equal((await check(db, pair(FRIDAY), NOW + 2)).outcome, 'late');
  const archive = await getArchive(db, 7, NOW);
  assert.equal(archive.checkedAt, NOW + 1);
  assert.equal(archive.observations[0].usdPerEur, '1.0900');
  assert.equal(archive.observations[1].usdPerEur, '1.0981');
  assert.equal(sqlite.prepare('SELECT COUNT(*) AS count FROM ecb_fixing').get().count, 2);
});

test('keeps a newer fixing from an older overlapping request without undoing a correction', async t => {
  const { db } = localDb(t);
  let respond;
  let markRequested;
  const started = new Promise(resolve => { markRequested = resolve; });
  const beforeRelease = Date.parse('2026-11-30T15:00:00Z');
  let time = beforeRelease;
  const older = updateArchive(db, {
    clock: () => time,
    fetchImpl: () => new Promise(resolve => {
      respond = resolve;
      markRequested();
    }),
  });
  await started;
  assert.equal((await check(db, pair(FRIDAY, '1.0900'), beforeRelease + 1)).outcome, 'admitted');
  time = NOW;
  respond(new Response(csv([...pair(FRIDAY), ...pair(MONDAY, '1.0981')])));
  assert.equal((await older).outcome, 'admitted');
  const archive = await getArchive(db, 7, NOW);
  assert.equal(archive.checkedAt, NOW);
  assert.deepEqual(archive.observations.map(({ date, usdPerEur }) => [date, usdPerEur]),
    [[FRIDAY, '1.0900'], [MONDAY, '1.0981']]);
});

test('does not refresh checkedAt when last fixing arrives after the publication deadline', async t => {
  const { db } = localDb(t);
  const beforeRelease = Date.parse('2026-11-30T15:14:59Z');
  const afterRelease = beforeRelease + 1000;
  assert.equal((await check(db, pair(FRIDAY), beforeRelease)).outcome, 'admitted');
  let time = beforeRelease;
  const result = await updateArchive(db, {
    clock: () => time,
    fetchImpl: async () => {
      time = afterRelease;
      return new Response(csv(pair(FRIDAY)));
    },
  });
  assert.equal(result.outcome, 'late');
  assert.equal((await getArchive(db, 7, afterRelease)).checkedAt, beforeRelease);
});

test('invalid input and a failed atomic write preserve the previous payload, then recovery advances it', async t => {
  const { db, sqlite } = localDb(t);
  await check(db, pair(MONDAY));
  const original = await getArchive(db, 7, NOW);
  assert.equal((await check(db, [row('USD', MONDAY, '1.10')], NOW + 1)).outcome, 'partial');
  assert.deepEqual(await getArchive(db, 7, NOW), original);
  sqlite.exec(`
    CREATE TRIGGER reject_fixing_correction BEFORE UPDATE ON ecb_fixing
    BEGIN SELECT RAISE(ABORT, 'synthetic failed fixing write'); END
  `);
  await assert.rejects(check(db, pair(MONDAY, '1.0900'), NOW + 2), /Unable to publish the ECB archive/);
  assert.deepEqual(await getArchive(db, 7, NOW), original);
  assert.equal(sqlite.prepare('SELECT outcome FROM ecb_source_health ORDER BY attempt_id DESC LIMIT 1').get().outcome,
    'storage');
  sqlite.exec('DROP TRIGGER reject_fixing_correction');
  assert.equal((await check(db, pair(MONDAY, '1.0900'), NOW + 3)).outcome, 'admitted');
  assert.deepEqual(await getArchive(db, 7, NOW), {
    ...original, checkedAt: NOW + 3,
    observations: [{ date: MONDAY, usdPerEur: '1.0900', inrPerEur: '96.5100' }],
  });
});
