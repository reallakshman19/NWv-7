/** Tests a scan on past prices, one test at a time. The newest result stays until the next test or a restart. */
import { Worker } from 'node:worker_threads';
import { compile } from './calc/formula.mjs';
import { FIELDS } from './calc/fields.mjs';
import { untestable } from './calc/past.mjs';
import { addDays, dayNumber } from './clock.mjs';
import { NIFTY } from './symbols.mjs';

const refuse = message => { throw Object.assign(new Error(message), { status: 400 }); };
const between = (value, least, most, name) => { const number = Number(value); return Number.isFinite(number) && number >= least && number <= most ? number : refuse(`${name} must be between ${least} and ${most}`); };
/** Groups that are chosen with what is known today. A share is in them partly because it did well. */
const HINDSIGHT = /^(top500|futures|holdings|list:)/;

export function createPast({ store, clock, scans, live, log = () => {} }) {
  let job = null, last = null;
  const tell = () => live.tell('past', {});
  const status = () => ({ running: job ? { done: job.done, total: job.total, spec: job.spec } : null, last });

  function read(body) {
    const spec = {
      rule: String(body.rule ?? ''), sort: body.sort ? String(body.sort) : null, down: body.down !== false, universe: String(body.universe ?? 'all'), name: String(body.name ?? '').slice(0, 80),
      years: between(body.years ?? 5, 1, 30, 'The years'), hold: Math.trunc(between(body.hold ?? 10, 1, 250, 'The days to hold')), stop: between(body.stop || 0, 0, 90, 'The stop'), target: between(body.target || 0, 0, 1000, 'The target'),
      cost: between(body.cost ?? 0.3, 0, 10, 'The cost'), places: Math.trunc(between(body.places ?? 10, 1, 50, 'The number of shares')), least: between(body.least ?? 1, 0, 1000, 'The traded value'),
    };
    const { fields } = compile(spec.rule, FIELDS), unknown = untestable(fields);
    if (unknown.length) refuse(`This can't be tested, because the past of these is not known: ${unknown.map(name => FIELDS.get(name).label).join(', ')}`);
    // The order may use something without a past. Then the most traded come first.
    if (spec.sort && untestable(compile(spec.sort, FIELDS).fields).length) spec.sort = null;
    return { spec, fields };
  }
  function start(body) {
    if (job) throw Object.assign(new Error('Another test is running. Stop it first'), { status: 409 });
    const { spec, fields } = read(body), held = new Set(store.all("SELECT key FROM coverage WHERE kind='day' AND last IS NOT NULL").map(row => row.key));
    const asked = scans.sharesIn(spec.universe), shares = asked.filter(row => held.has(row.key)).map(({ key, symbol }) => ({ key, symbol }));
    if (!shares.length) refuse('No price history is here yet for these shares. It arrives in the background. Data > Jobs shows how far it is');
    const from = addDays(clock.today(), -Math.round(spec.years * 365.25)), before = fields.includes('YEAR5') ? 5.3 : fields.includes('YEAR3') ? 3.3 : 1.7, sort = spec.sort ? compile(spec.sort, FIELDS).fields : [];
    const since = dayNumber(addDays(from, -Math.round(Math.max(before, sort.includes('YEAR5') ? 5.3 : sort.includes('YEAR3') ? 3.3 : 0) * 365)));
    const own = { spec, done: 0, total: shares.length, worker: new Worker(new URL('./pastWorker.mjs', import.meta.url), { workerData: { file: store.file, shares, index: NIFTY, since, spec: { ...spec, from: dayNumber(from) } } }) };
    job = own;
    const finish = patch => { if (job !== own) return; job = null; last = { spec, at: clock.now(), asked: asked.length, hindsight: HINDSIGHT.test(spec.universe), result: null, error: null, ...patch }; tell(); };
    own.worker.on('message', message => { if (message.result) finish({ result: message.result }); else if (job === own) { own.done = message.done; tell(); } });
    own.worker.on('error', error => { log('A test on past prices failed: ' + error.message); finish({ error: 'The test stopped: ' + error.message }); });
    own.worker.on('exit', code => finish({ error: `The test stopped early (${code})` }));
    return status();
  }
  return {
    start, status,
    /** Waits until the file is let go, because a restore puts another one in its place. */
    async stop() { const own = job; job = null; if (own) { await own.worker.terminate(); tell(); } return status(); },
  };
}
