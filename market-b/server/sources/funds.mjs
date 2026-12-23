/** Fund NAVs from MFapi: the latest for every live scheme each day, full history when a fund is first needed. */
import { fundUrl, parseMfapi } from '../../../src/market-s/data/funds.js';
import { request, SourceError, toJson } from '../net.mjs';
import { createLimiter } from '../limiter.mjs';
import { addDays, dayNumber, dayText } from '../clock.mjs';

const isoDay = text => { const [day, month, year] = String(text).split('-'); return `${year}-${month}-${day}`; };
export const fundKey = code => 'FUND|' + code;

export function createFunds({ store, clock, health, live, fetchImpl = fetch, now = Date.now, wait, haste }) {
  const limiter = createLimiter([[1_000, 4], [60_000, 120]], { now, wait, haste });
  async function ask(url, maxBytes, background) {
    await limiter.take(background);
    try {
      const reply = await request(url, { fetchImpl, maxBytes, timeoutMs: 60_000, headers: { Accept: 'application/json' } });
      if (reply.status !== 200) throw new SourceError('MFapi answered ' + reply.status, { status: reply.status });
      health.ok('mfapi');
      return toJson(reply.bytes);
    } catch (error) { health.failed('mfapi', error); throw error; }
  }
  const put = (code, name, nav, day, previous) => live.put(fundKey(code), { ltp: nav, ...(previous ? { prev: previous } : {}), t: Date.parse(dayText(day) + 'T00:00:00Z') }, 'funds');

  return {
    async refreshAll() {
      const rows = (await ask('https://api.mfapi.in/mf/latest', 32 * 1024 * 1024, true)).filter(row => Number.isInteger(row?.schemeCode) && row.schemeName && /^\d{2}-\d{2}-\d{4}$/.test(row.date ?? '') && Number(row.nav) > 0);
      if (rows.length < 5_000) throw new SourceError('The fund list looks incomplete');
      const today = clock.today(), live_ = rows.map(row => ({ ...row, day: isoDay(row.date) })).filter(row => row.day <= today);
      const newest = live_.reduce((best, row) => (row.day > best ? row.day : best), ''), oldest = addDays(newest, -21);
      const held = new Map(store.all('SELECT code, MAX(day) AS day FROM navs GROUP BY code').map(row => [row.code, dayText(row.day)]));
      let count = 0;
      store.together(() => {
        for (const row of live_) {
          if (row.day < oldest) continue;
          count += 1;
          store.run('INSERT INTO schemes VALUES (?,?,?,?,?,?,?,?) ON CONFLICT DO UPDATE SET name=excluded.name,house=excluded.house,category=excluded.category,isin=excluded.isin,nav=excluded.nav,day=excluded.day,isin2=excluded.isin2',
            row.schemeCode, String(row.schemeName).replace(/\s+/g, ' ').trim(), String(row.fundHouse ?? '').replace(/\s+Mutual Fund$/i, '').trim(), String(row.schemeCategory ?? '').trim(), row.isinGrowth || null, Number(row.nav), dayNumber(row.day), row.isinDivReinvestment || null);
          // After a longer break the days between are missing too, so `history` fetches them together.
          if (held.has(row.schemeCode) && row.day <= addDays(held.get(row.schemeCode), 5)) store.run('INSERT OR REPLACE INTO navs VALUES (?,?,?)', row.schemeCode, dayNumber(row.day), Number(row.nav));
        }
        store.run('DELETE FROM schemes WHERE day<?', dayNumber(oldest));
      });
      for (const code of held.keys()) this.publish(code);
      return `${count.toLocaleString('en-IN')} funds, newest NAV ${newest}`;
    },
    publish(code) {
      const [last, before] = store.all('SELECT day,nav FROM navs WHERE code=? ORDER BY day DESC LIMIT 2', code);
      if (last) put(code, '', last.nav, last.day, before?.nav);
    },
    /** Fills one fund's NAVs since it began, or tops them up after the PC was off. */
    async history(code, { background = false } = {}) {
      const own = store.get("SELECT * FROM coverage WHERE key=? AND kind='nav'", String(code));
      const scheme = store.get('SELECT day FROM schemes WHERE code=?', code);
      const last = store.get('SELECT MAX(day) AS day FROM navs WHERE code=?', code)?.day;
      const behind = !own || !last || (scheme && last < scheme.day) || clock.now() - own.tried > 7 * 86_400_000;
      if (behind) {
        const fund = parseMfapi(await ask(fundUrl(code, clock.now(), null), 8 * 1024 * 1024, background), code);
        store.together(() => {
          for (const row of fund.history) store.run('INSERT OR REPLACE INTO navs VALUES (?,?,?)', code, dayNumber(row.date), row.nav);
          store.run('INSERT OR REPLACE INTO coverage VALUES (?,?,?,?,1,?,NULL)', String(code), 'nav', dayNumber(fund.history[0].date), dayNumber(fund.history.at(-1).date), clock.now());
          if (!scheme) store.run('INSERT OR IGNORE INTO schemes VALUES (?,?,?,?,?,?,?,NULL)', code, fund.name, fund.house, fund.category, fund.isin, fund.history.at(-1).nav, dayNumber(fund.history.at(-1).date));
        });
        this.publish(code);
      }
      return store.all('SELECT day,nav FROM navs WHERE code=? ORDER BY day', code);
    },
    get: code => store.get('SELECT * FROM schemes WHERE code=?', code) ?? null,
    all: () => store.all('SELECT * FROM schemes'),
  };
}
