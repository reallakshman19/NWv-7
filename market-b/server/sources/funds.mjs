/** Fund NAVs from MFapi: the latest for every live scheme each day, full history when a fund is first needed. AMFI's own daily file steps in when MFapi is down. */
import { fundUrl, parseMfapi } from '../../../src/market-s/data/funds.js';
import { request, SourceError, toJson } from '../net.mjs';
import { createLimiter } from '../limiter.mjs';
import { addDays, dayNumber, dayText } from '../clock.mjs';

export const AMFI_FILE = 'https://portal.amfiindia.com/spages/NAVAll.txt';
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** AMFI's file: a line for the kind of fund, a line for the fund house, then number;ISIN;ISIN;name;plan;option;NAV;date. */
export function readAmfi(text) {
  const rows = []; let category = '', house = '';
  for (const line of String(text).split(/\r?\n/)) {
    const parts = line.split(';').map(part => part.trim());
    if (parts.length < 6) { const kind = /^\s*(?:Open|Close|Interval).*?\((.*)\)\s*$/i.exec(line); if (kind) category = kind[1].trim(); else if (/mutual fund\s*$/i.test(line)) house = line.trim(); continue; }
    const [code, isin, isin2, name] = parts, [nav, date] = parts.slice(-2), day = /^(\d{2})-(\w{3})-(\d{4})$/.exec(date), month = MONTHS.indexOf(day?.[2]) + 1;
    if (!/^\d+$/.test(code) || !(Number(nav) > 0) || !month) continue;
    const known = value => (/^INF/.test(value) ? value : null);
    rows.push({ schemeCode: Number(code), schemeName: [name, ...parts.slice(4, -2)].filter(part => part && part !== '-').join(' - '), fundHouse: house, schemeCategory: category, isinGrowth: known(isin), isinDivReinvestment: known(isin2), nav, date: `${day[1]}-${String(month).padStart(2, '0')}-${day[3]}` });
  }
  return rows;
}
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
  /** Every fund with its latest NAV. The two services number the funds alike. */
  async function list() {
    const checked = rows => { const good = rows.filter(row => Number.isInteger(row?.schemeCode) && row.schemeName && /^\d{2}-\d{2}-\d{4}$/.test(row.date ?? '') && Number(row.nav) > 0); if (good.length < 5_000) throw new SourceError('The fund list looks incomplete'); return good; };
    try { return { rows: checked(await ask('https://api.mfapi.in/mf/latest', 32 * 1024 * 1024, true)), second: false }; }
    catch (first) {
      try {
        const reply = await request(AMFI_FILE, { fetchImpl, maxBytes: 16 * 1024 * 1024, timeoutMs: 60_000 });
        if (reply.status !== 200) throw new SourceError('AMFI answered ' + reply.status, { status: reply.status });
        const rows = checked(readAmfi(reply.bytes.toString('utf8'))); health.ok('amfi');
        return { rows, second: true };
      } catch (error) { health.failed('amfi', error); throw first; }
    }
  }
  const put = (code, name, nav, day, previous) => live.put(fundKey(code), { ltp: nav, ...(previous ? { prev: previous } : {}), t: Date.parse(dayText(day) + 'T00:00:00Z') }, 'funds');

  return {
    async refreshAll() {
      const { rows, second } = await list();
      const today = clock.today(), live_ = rows.map(row => ({ ...row, day: isoDay(row.date) })).filter(row => row.day <= today);
      const newest = live_.reduce((best, row) => (row.day > best ? row.day : best), ''), oldest = addDays(newest, -21);
      const held = new Map(store.all('SELECT code, MAX(day) AS day FROM navs GROUP BY code').map(row => [row.code, dayText(row.day)]));
      let count = 0;
      store.together(() => {
        for (const row of live_) {
          if (row.day < oldest) continue;
          count += 1;
          // AMFI writes some names differently, so a fund that is known keeps its name.
          store.run(`INSERT INTO schemes VALUES (?,?,?,?,?,?,?,?) ON CONFLICT DO UPDATE SET ${second ? '' : 'name=excluded.name,house=excluded.house,category=excluded.category,isin=excluded.isin,isin2=excluded.isin2,'}nav=excluded.nav,day=excluded.day`,
            row.schemeCode, String(row.schemeName).replace(/\s+/g, ' ').trim(), String(row.fundHouse ?? '').replace(/\s+Mutual Fund$/i, '').trim(), String(row.schemeCategory ?? '').trim(), row.isinGrowth || null, Number(row.nav), dayNumber(row.day), row.isinDivReinvestment || null);
          // After a longer break the days between are missing too, so `history` fetches them together.
          if (held.has(row.schemeCode) && row.day <= addDays(held.get(row.schemeCode), 5)) store.run('INSERT OR REPLACE INTO navs VALUES (?,?,?)', row.schemeCode, dayNumber(row.day), Number(row.nav));
        }
        if (!second) store.run('DELETE FROM schemes WHERE day<?', dayNumber(oldest));
      });
      for (const code of held.keys()) this.publish(code);
      return `${count.toLocaleString('en-IN')} funds, newest NAV ${newest}${second ? ', from AMFI because MFapi did not answer' : ''}`;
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
