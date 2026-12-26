/**
 * The day in brief: indices, how many shares rose, industries, the biggest moves, money flows and your own day.
 * It is worked out here from the prices this program holds. NSE's own closing figures only add the turnover
 * and the value of all companies, so without them those two lines are missing and nothing else.
 */
import { addDays, dayNumber, dayText, istDate } from './clock.mjs';
import { NIFTY } from './symbols.mjs';

const HEADS = [[NIFTY, 'NIFTY 50'], ['BSE_INDEX|SENSEX', 'SENSEX'], ['NSE_INDEX|Nifty Bank', 'Bank NIFTY'], ['NSE_INDEX|NIFTY MIDCAP 150', 'Midcap 150'], ['NSE_INDEX|NIFTY SMLCAP 250', 'Smallcap 250'], ['NSE_INDEX|India VIX', 'India VIX']];
/** The biggest moves are looked for among the most traded shares. In the rest one small order can move a price by 20%. */
const MOST_TRADED = 200, SHOWN = 5, LATE_MS = 3 * 3_600_000;
const sign = value => `${value >= 0 ? '+' : '-'}${Math.abs(value).toFixed(1)}%`, whole = value => Math.round(value).toLocaleString('en-IN');

export function createBrief({ store, clock, live, symbols, board, portfolio, nse, sectors, phone, log = () => {} }) {
  /** Today's move of one symbol, or null while its price is of another day. */
  function moveOf(key, day) {
    const quote = live.get(key);
    return quote?.ltp > 0 && quote.prev > 0 && quote.t && dayNumber(istDate(quote.t)) === day ? { key, price: quote.ltp, change: (quote.ltp / quote.prev - 1) * 100, value: quote.v > 0 ? quote.v * (quote.atp ?? quote.ltp) / 1e7 : 0 } : null;
  }
  const net = (who, day) => { const row = store.get('SELECT buy,sell FROM flows WHERE kind=? AND day=?', `${who}|NSE_EQ|CASH`, day); return row ? row.buy - row.sell : null; };
  const flowsOf = day => ({ foreign: net('fii', day), indian: net('dii', day) });

  function work() {
    const day = dayNumber(clock.latestSession()), count = board.breadth(), { step } = board.info();
    const indices = HEADS.map(([key, name]) => { const found = moveOf(symbols.get(key)?.key ?? symbols.indexByName(key.split('|')[1])?.key ?? key, day); return found && { ...found, name }; }).filter(Boolean);
    const industries = sectors().map(row => { const found = moveOf(row.key, day); return found && { ...found, name: row.name }; }).filter(Boolean).sort((a, b) => b.change - a.change);
    const traded = symbols.shares().map(row => { const found = moveOf(row.key, day); return found?.value && { ...found, symbol: row.symbol, name: row.name }; }).filter(Boolean).sort((a, b) => b.value - a.value);
    const moves = traded.slice(0, MOST_TRADED).sort((a, b) => b.change - a.change);
    const mine = portfolio.overview(), part = mine.totals.value - mine.totals.today;
    return {
      day, final: clock.latestClose() === dayText(day) && clock.session().phase === 'closed', at: board.info().at, source: count.source, step, indices, count: count.up + count.down ? { up: count.up, down: count.down, same: count.same, highs: count.highs, lows: count.lows } : null,
      sectors: industries.length ? { all: industries.length, up: industries.filter(row => row.change > 0).length, best: industries[0], worst: industries.at(-1) } : null,
      up: moves.filter(row => row.change > 0).slice(0, SHOWN), down: moves.filter(row => row.change < 0).reverse().slice(0, SHOWN), traded: traded.slice(0, SHOWN),
      mine: mine.totals.priced && part > 0 ? { change: mine.totals.today / part * 100, amount: mine.totals.today } : null, nse: null,
    };
  }
  /** What only NSE knows. Their page may still show the day before, so the date must fit. */
  async function closingFigures(day) {
    try {
      const bell = await nse.closingBell(), date = /^(\d{2}-\w{3}-\d{4})/.exec(bell.nseTimestamp ?? '')?.[1], when = date ? Date.parse(date.replaceAll('-', ' ') + ' UTC') : NaN;
      if (!bell.final || !Number.isFinite(when) || dayNumber(new Date(when).toISOString().slice(0, 10)) !== day) return null;
      const kept = value => (Number.isFinite(value) && value > 0 ? value : null);
      return { turnover: kept(bell.turnover?.equityCashCrore), companies: bell.marketCap?.current === false ? null : kept(bell.marketCap?.lakhCrore) };
    } catch (error) { log('NSE\'s closing figures are left out: ' + error.message); return null; }
  }
  /** Two or three plain sentences. They name no holding and no amount of yours, because they also go to the phone. */
  function say(brief) {
    const [first, ...rest] = brief.indices, parts = [];
    if (first) parts.push(`${first.name} ${sign(first.change)} at ${whole(first.price)}`);
    if (rest.length) parts.push(rest.slice(0, 2).map(row => `${row.name} ${sign(row.change)}`).join(', '));
    const lines = [parts.join('. ')];
    if (brief.count) lines.push(`${whole(brief.count.up)} shares up, ${whole(brief.count.down)} down`);
    if (brief.sectors) lines.push(`Best industry ${brief.sectors.best.name} ${sign(brief.sectors.best.change)}, weakest ${brief.sectors.worst.name} ${sign(brief.sectors.worst.change)}`);
    return lines.filter(Boolean);
  }
  const shown = brief => ({ ...brief, lines: say(brief), flows: flowsOf(brief.day) });
  const kept = day => store.snaps('brief', 'all', day, day)[0] ?? null;
  return {
    /** A day that is over comes from what was kept. The newest one is worked out from the prices of this moment until it is kept too. */
    of(day = null) {
      const newest = dayNumber(clock.latestSession()), held = kept(day ?? newest);
      if (day && day !== newest && !held) throw Object.assign(new Error('That day was not kept'), { status: 404 });
      return { ...shown(held ?? work()), days: store.all("SELECT t AS day FROM snaps WHERE kind='brief' AND key='all' ORDER BY t DESC LIMIT 60").map(row => row.day) };
    },
    async close() {
      const day = dayNumber(clock.latestClose()), brief = work();
      // The PC was off at the close and the next session has begun: those prices are gone, and asking again changes nothing.
      if (brief.day !== day) return `None for ${dayText(day)}: this PC was off after NSE closed`;
      if (!brief.indices.length) throw new Error('No closing prices yet');
      brief.final = true; brief.nse = await closingFigures(day);
      const { t: _, ...body } = brief; store.snap('brief', 'all', day, body);
      const lines = say(brief), closedAt = Date.parse(dayText(day) + 'T15:55:00+05:30');
      if (clock.now() - closedAt < LATE_MS) phone.tellDay({ t: clock.now(), title: `The day in brief: ${lines[0]}`, detail: lines.slice(1).join('. ') || 'More on your PC' });
      return lines.join('. ');
    },
    tidy: () => store.run("DELETE FROM snaps WHERE kind='brief' AND t<?", dayNumber(addDays(clock.today(), -800))),
  };
}
