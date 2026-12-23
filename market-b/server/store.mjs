/** One SQLite file. Every table and every write goes through here. */
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const MIGRATIONS = [`
  CREATE TABLE instruments (key TEXT PRIMARY KEY, segment TEXT NOT NULL, symbol TEXT NOT NULL, name TEXT NOT NULL, isin TEXT, type TEXT,
    expiry INTEGER, strike REAL, lot INTEGER, underlying TEXT, auction INTEGER DEFAULT 0, seen INTEGER NOT NULL);
  CREATE INDEX instruments_symbol ON instruments (segment, symbol);
  CREATE INDEX instruments_under ON instruments (underlying, expiry, type) WHERE underlying IS NOT NULL;
  CREATE TABLE candles_day (key TEXT NOT NULL, day INTEGER NOT NULL, o REAL, h REAL, l REAL, c REAL NOT NULL, v REAL, oi REAL, PRIMARY KEY (key, day)) WITHOUT ROWID;
  CREATE TABLE candles_min (key TEXT NOT NULL, t INTEGER NOT NULL, o REAL, h REAL, l REAL, c REAL NOT NULL, v REAL, oi REAL, PRIMARY KEY (key, t)) WITHOUT ROWID;
  CREATE TABLE coverage (key TEXT NOT NULL, kind TEXT NOT NULL, first INTEGER, last INTEGER, complete INTEGER DEFAULT 0, tried INTEGER, error TEXT, PRIMARY KEY (key, kind)) WITHOUT ROWID;
  CREATE TABLE quotes (key TEXT PRIMARY KEY, json TEXT NOT NULL, t INTEGER NOT NULL);
  CREATE TABLE series (name TEXT NOT NULL, day INTEGER NOT NULL, value REAL NOT NULL, PRIMARY KEY (name, day)) WITHOUT ROWID;
  CREATE TABLE index_value (name TEXT NOT NULL, day INTEGER NOT NULL, close REAL, pe REAL, pb REAL, dy REAL, PRIMARY KEY (name, day)) WITHOUT ROWID;
  CREATE TABLE breadth (day INTEGER PRIMARY KEY, up INTEGER, down INTEGER, same INTEGER);
  CREATE TABLE flows (kind TEXT NOT NULL, day INTEGER NOT NULL, buy REAL, sell REAL, json TEXT, PRIMARY KEY (kind, day)) WITHOUT ROWID;
  CREATE TABLE schemes (code INTEGER PRIMARY KEY, name TEXT NOT NULL, house TEXT, category TEXT, isin TEXT, nav REAL, day INTEGER);
  CREATE TABLE navs (code INTEGER NOT NULL, day INTEGER NOT NULL, nav REAL NOT NULL, PRIMARY KEY (code, day)) WITHOUT ROWID;
  CREATE TABLE news (id TEXT PRIMARY KEY, t INTEGER NOT NULL, title TEXT NOT NULL, url TEXT NOT NULL, source TEXT, topics TEXT, keys TEXT);
  CREATE INDEX news_time ON news (t);
  CREATE TABLE holidays (day INTEGER PRIMARY KEY, name TEXT NOT NULL, closed TEXT);
  CREATE TABLE company (isin TEXT NOT NULL, part TEXT NOT NULL, json TEXT NOT NULL, t INTEGER NOT NULL, PRIMARY KEY (isin, part)) WITHOUT ROWID;
  CREATE TABLE ipos (id TEXT PRIMARY KEY, status TEXT, json TEXT NOT NULL, t INTEGER NOT NULL);
  CREATE TABLE snaps (kind TEXT NOT NULL, key TEXT NOT NULL, t INTEGER NOT NULL, json TEXT NOT NULL, PRIMARY KEY (kind, key, t)) WITHOUT ROWID;
  CREATE TABLE docs (kind TEXT NOT NULL, id TEXT NOT NULL, json TEXT NOT NULL, t INTEGER NOT NULL, PRIMARY KEY (kind, id)) WITHOUT ROWID;
  CREATE TABLE alert_log (id INTEGER PRIMARY KEY, rule TEXT NOT NULL, t INTEGER NOT NULL, title TEXT NOT NULL, detail TEXT);
  CREATE TABLE trades (id INTEGER PRIMARY KEY, account TEXT NOT NULL, day INTEGER NOT NULL, kind TEXT NOT NULL, asset TEXT NOT NULL, key TEXT NOT NULL,
    name TEXT NOT NULL, qty REAL, price REAL, charges REAL, note TEXT, batch TEXT);
  CREATE TABLE jobs (id TEXT PRIMARY KEY, started INTEGER, finished INTEGER, ok INTEGER, note TEXT);
  CREATE TABLE health (source TEXT PRIMARY KEY, ok INTEGER, failed INTEGER, error TEXT, day INTEGER, calls INTEGER DEFAULT 0);
`, `
  ALTER TABLE instruments ADD COLUMN code TEXT;
  ALTER TABLE trades ADD COLUMN seq INTEGER NOT NULL DEFAULT 0;
`, `
  ALTER TABLE schemes ADD COLUMN isin2 TEXT;
`];
export const SCHEMA = MIGRATIONS.length;

const open = file => {
  const db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA temp_store = MEMORY; PRAGMA busy_timeout = 4000;');
  const version = db.prepare('PRAGMA user_version').get().user_version;
  if (version > SCHEMA) { db.close(); throw new Error('This data was written by a newer Market(Desktop). Update the app first'); }
  for (let step = version; step < SCHEMA; step += 1) {
    db.exec('BEGIN');
    try { db.exec(MIGRATIONS[step]); db.exec(`PRAGMA user_version = ${step + 1}`); db.exec('COMMIT'); }
    catch (error) { db.exec('ROLLBACK'); db.close(); throw error; }
  }
  return db;
};

export function createStore(file, { now = Date.now } = {}) {
  let depth = 0, full = false;
  /** Bytes left on the disk. Not every disk says. */
  const free = () => { try { const { bavail, bsize } = fs.statfsSync(path.dirname(file)); return bavail * bsize; } catch { return null; } };
  /** SQLite's own words for a full disk mean little to a reader. */
  const plainly = error => {
    const kind = error?.errcode & 0xff, noRoom = kind === 13 || error?.code === 'ENOSPC' || ([10, 14].includes(kind) && free() !== null && free() < 5 * 1024 * 1024);
    if (!noRoom) return error;
    full = true;
    return Object.assign(new Error('The disk is full. Free some space, then try again. Everything kept before is still there'), { status: 507, code: 'full' });
  };
  let db;
  try { fs.mkdirSync(path.dirname(file), { recursive: true }); db = open(file); } catch (error) { throw plainly(error); }
  let statements = new Map();
  const prepare = sql => {
    let statement = statements.get(sql);
    if (!statement) statements.set(sql, statement = db.prepare(sql));
    return statement;
  };
  const write = work => { try { const result = work(); full = false; return result; } catch (error) { throw plainly(error); } };
  const store = {
    file,
    /** Bytes left on the disk, and whether the last write failed for lack of them. */
    room: () => ({ free: free(), full }),
    all: (sql, ...values) => prepare(sql).all(...values),
    get: (sql, ...values) => prepare(sql).get(...values),
    run: (sql, ...values) => (depth ? prepare(sql).run(...values) : write(() => prepare(sql).run(...values))),
    /** Everything inside succeeds together or not at all. */
    together(work) {
      if (depth) return work();
      return write(() => {
        db.exec('BEGIN IMMEDIATE'); depth = 1;
        try { const result = work(); db.exec('COMMIT'); return result; }
        catch (error) { try { db.exec('ROLLBACK'); } catch { /* already rolled back, for example on a full disk */ } throw error; }
        finally { depth = 0; }
      });
    },

    putDays: (key, rows) => store.together(() => {
      const put = prepare('INSERT INTO candles_day VALUES (?,?,?,?,?,?,?,?) ON CONFLICT DO UPDATE SET o=excluded.o,h=excluded.h,l=excluded.l,c=excluded.c,v=excluded.v,oi=excluded.oi');
      for (const row of rows) put.run(key, ...row);
    }),
    putMinutes: (key, rows) => store.together(() => {
      const put = prepare('INSERT INTO candles_min VALUES (?,?,?,?,?,?,?,?) ON CONFLICT DO UPDATE SET o=excluded.o,h=excluded.h,l=excluded.l,c=excluded.c,v=excluded.v,oi=excluded.oi');
      for (const row of rows) put.run(key, ...row);
    }),
    /** Oldest first. */
    days: (key, count = 100_000) => store.all('SELECT day,o,h,l,c,v,oi FROM candles_day WHERE key=? ORDER BY day DESC LIMIT ?', key, count).reverse(),
    minutes: (key, from, to = Number.MAX_SAFE_INTEGER) => store.all('SELECT t,o,h,l,c,v,oi FROM candles_min WHERE key=? AND t BETWEEN ? AND ? ORDER BY t', key, from, to),

    putSeries: (name, rows) => store.together(() => {
      const put = prepare('INSERT INTO series VALUES (?,?,?) ON CONFLICT DO UPDATE SET value=excluded.value');
      for (const [day, value] of rows) put.run(name, day, value);
    }),
    series: (name, from = 0) => store.all('SELECT day,value FROM series WHERE name=? AND day>=? ORDER BY day', name, from),

    doc(kind, id) { const row = store.get('SELECT json,t FROM docs WHERE kind=? AND id=?', kind, id); return row ? { ...JSON.parse(row.json), id, savedAt: row.t } : null; },
    docs: kind => store.all('SELECT id,json,t FROM docs WHERE kind=? ORDER BY id', kind).map(row => ({ ...JSON.parse(row.json), id: row.id, savedAt: row.t })),
    putDoc(kind, id, value) {
      const { id: _, savedAt: __, ...body } = value;
      store.run('INSERT INTO docs VALUES (?,?,?,?) ON CONFLICT DO UPDATE SET json=excluded.json,t=excluded.t', kind, id, JSON.stringify(body), now());
      return store.doc(kind, id);
    },
    dropDoc: (kind, id) => store.run('DELETE FROM docs WHERE kind=? AND id=?', kind, id).changes > 0,

    snap: (kind, key, t, value) => store.run('INSERT OR REPLACE INTO snaps VALUES (?,?,?,?)', kind, key, t, JSON.stringify(value)),
    snaps: (kind, key, from, to = Number.MAX_SAFE_INTEGER) =>
      store.all('SELECT t,json FROM snaps WHERE kind=? AND key=? AND t BETWEEN ? AND ? ORDER BY t', kind, key, from, to).map(row => ({ t: row.t, ...JSON.parse(row.json) })),

    /** Backups never hold the Upstox token, because it is not in the database. */
    backup(folder, name, keep = 14) {
      fs.mkdirSync(folder, { recursive: true });
      const target = path.join(folder, `market-b-${name}.sqlite`);
      const draft = target + '.part';
      fs.rmSync(draft, { force: true });
      try { prepare('VACUUM INTO ?').run(draft); } catch (error) { fs.rmSync(draft, { force: true }); throw plainly(error); }
      fs.renameSync(draft, target);
      const nightly = fs.readdirSync(folder).filter(item => /^market-b-\d{4}-\d{2}-\d{2}\.sqlite$/.test(item)).sort();
      for (const old of nightly.slice(0, Math.max(0, nightly.length - keep))) fs.rmSync(path.join(folder, old));
      return { file: target, bytes: fs.statSync(target).size };
    },
    /** Checks the copy first, and keeps today's data beside it until the next restore. */
    restore(source) {
      const check = new DatabaseSync(source, { readOnly: true });
      try {
        if (check.prepare('PRAGMA integrity_check').get().integrity_check !== 'ok') throw new Error('That backup is damaged');
        const version = check.prepare('PRAGMA user_version').get().user_version;
        if (!version || version > SCHEMA) throw new Error('That file is not a Market(Desktop) backup this version can read');
      } finally { check.close(); }
      // Both copies are complete before anything is closed, so a full disk changes nothing.
      const before = file + '.before-restore', next = file + '.next';
      try { for (const old of [before, next]) fs.rmSync(old, { force: true }); prepare('VACUUM INTO ?').run(before); fs.copyFileSync(source, next); }
      catch (error) { fs.rmSync(next, { force: true }); throw plainly(error); }
      store.close();
      for (const tail of ['-wal', '-shm']) fs.rmSync(file + tail, { force: true });
      try { fs.renameSync(next, file); db = open(file); }
      catch (error) { fs.copyFileSync(before, file); db = open(file); throw error; }
    },
    size: () => ['', '-wal'].reduce((sum, tail) => sum + (fs.existsSync(file + tail) ? fs.statSync(file + tail).size : 0), 0),
    close() { statements = new Map(); db.close(); },
  };
  return store;
}
