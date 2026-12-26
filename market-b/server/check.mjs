/** `npm run market:b:check`: asks every source for one real answer and says what works. Prints no prices and never the token. */
import { API, homeFolder, HOST, paths as pathsOf, PORT } from './config.mjs';
import { addDays, createClock, dayText } from './clock.mjs';
import { createHealth } from './health.mjs';
import { createStore } from './store.mjs';
import { createTokenBox } from './auth.mjs';
import { createUpstox } from './sources/upstox.mjs';
import { AMFI_FILE, readAmfi } from './sources/funds.mjs';
import { createNse } from './sources/nse.mjs';
import { decode, FEED_RESPONSE } from './proto.mjs';
import { NIFTY } from './symbols.mjs';
import { request, toJson } from './net.mjs';

const store = createStore(':memory:'), clock = createClock(), health = createHealth({ store, clock });
const tokens = createTokenBox({ folder: pathsOf(homeFolder()).secrets });
const upstox = createUpstox({ tokens, health }), nse = createNse({ health });
const RELIANCE = 'NSE_EQ|INE002A01018', ISIN = 'INE002A01018', to = clock.latestClose(), from = addDays(to, -10);
const need = (condition, message) => { if (!condition) throw new Error(message); };
// Today's bars join the history overnight, so the newest day that has daily bars is the one to ask for.
let expiry = null, held = to;

const open = [
  ['Node ' + process.versions.node, async () => { const [major, minor] = process.versions.node.split('.').map(Number); need(major > 22 || (major === 22 && minor >= 13), 'needs 22.13 or newer'); return 'new enough'; }],
  ['Symbol lists (Upstox)', async () => { const rows = await upstox.instruments('NSE'); expiry = rows.filter(row => row.underlying_key === NIFTY && row.instrument_type === 'CE').map(row => row.expiry).sort((a, b) => a - b)[0]; return rows.length.toLocaleString('en-IN') + ' NSE symbols'; }],
  ['Daily price history (Upstox)', async () => { const rows = await upstox.days(RELIANCE, from, to); need(rows.length > 3, 'too few days'); held = dayText(rows.at(-1)[0]); return `${rows.length} days to ${rows.at(-1)[0]}`; }],
  ['One-minute history (Upstox)', async () => { const rows = await upstox.minutes(RELIANCE, held, held); need(rows.length > 100, 'too few minutes'); return `${rows.length} minutes`; }],
  ['Index value (NSE)', async () => { const day = await nse.indexDay(); need(day.indices?.length > 50, 'too few indices'); return `${day.indices.length} indices for ${day.date}`; }],
  ['Live indices (NSE)', async () => `${(await nse.liveIndices()).rows.length} indices`],
  ['Breadth (NSE)', async () => (await nse.breadth()).date],
  ['Gold bond prices (NSE)', async () => `${(await nse.goldBonds()).length} gold bonds`],
  ['Second price history (NSE)', async () => { const rows = (await nse.shareHistory('RELIANCE')).data ?? []; need(rows.length > 30, 'too few days'); return `${rows.length} days to ${rows.at(-1).date}`; }],
  ['Fund NAV (MFapi)', async () => { const reply = await request('https://api.mfapi.in/mf/122639/latest'); need(reply.status === 200, 'answered ' + reply.status); return 'NAV of ' + toJson(reply.bytes).data[0].date; }],
  ['Second fund list (AMFI)', async () => { const rows = readAmfi((await request(AMFI_FILE, { timeoutMs: 60_000 })).bytes.toString('utf8')); need(rows.length > 5_000, 'too few funds'); return rows.length.toLocaleString('en-IN') + ' funds'; }],
];
const signed = [
  ['Token accepted', () => upstox.test().then(() => { const { expires } = tokens.status(); return expires ? 'valid until ' + new Date(expires).toISOString().slice(0, 10) : 'yes'; })],
  ['Live quotes', async () => { const rows = await upstox.quotes([NIFTY, RELIANCE]); need(rows.length === 2, 'some prices are missing'); return '2 of 2'; }],
  ['Option chain', async () => { need(expiry, 'no expiry date known'); const chain = await upstox.chain(NIFTY, new Date(expiry + 330 * 60_000).toISOString().slice(0, 10)); need(chain.strikes.length > 20, 'too few strikes'); return `${chain.strikes.length} strikes`; }],
  ['FII and DII', async () => `${(await upstox.flows('fii', 'NSE_EQ|CASH')).length} days`],
  ['Company figures', async () => `${((await upstox.company(ISIN, 'key-ratios')) ?? []).length} ratios`],
  ['IPO list', async () => `${(await upstox.ipos('open')).length} open now`],
  ['Holidays', async () => `${(await upstox.holidays()).length} dates`],
  ['Live stream', async () => {
    const address = await upstox.feedAddress();
    return new Promise((resolve, reject) => {
      const socket = new WebSocket(address);
      const timer = setTimeout(() => { socket.close(); reject(new Error('no message in 10 seconds')); }, 10_000);
      socket.binaryType = 'arraybuffer';
      socket.onopen = () => socket.send(Buffer.from(JSON.stringify({ guid: 'check', method: 'sub', data: { mode: 'ltpc', instrumentKeys: [NIFTY] } })));
      socket.onerror = () => { clearTimeout(timer); reject(new Error('could not connect')); };
      socket.onmessage = event => { clearTimeout(timer); socket.close(); try { decode(FEED_RESPONSE, Buffer.from(event.data)); resolve('answers'); } catch (error) { reject(error); } };
    });
  }],
];
let failed = 0;
async function run([label, work]) {
  try { console.log(`  OK      ${label.padEnd(34)} ${await work()}`); }
  catch (error) { failed += 1; console.log(`  FAILED  ${label.padEnd(34)} ${tokens.hide(error.message)}`); }
}
console.log('Without a token');
for (const item of open) await run(item);
const { state } = tokens.status();
if (state === 'missing') console.log('\nWith your Upstox token\n  Skipped. Start Market(Desktop) and add the token in Data > Settings, then run this again.');
else { console.log('\nWith your Upstox token'); for (const item of signed) await run(item); }
const up = await fetch(`http://${HOST}:${Number(process.env.MARKET_B_PORT) || PORT}${API}/state`, { signal: AbortSignal.timeout(1_500) }).then(reply => reply.status, () => 0);
console.log(`\nMarket(Desktop) itself: ${up === 401 ? 'running, and it refuses callers without its cookie' : up ? 'port is used by something else (answered ' + up + ')' : 'not running'}`);
console.log(failed ? `\n${failed} failed` : '\nEverything asked for answered');
store.close();
process.exit(failed ? 1 : 0);
