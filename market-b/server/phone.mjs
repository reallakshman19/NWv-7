/**
 * Alerts on your phone, through the free ntfy app and ntfy.sh. Off until you turn it on.
 * Everyone who knows a topic's name can read it. So the name is long and random, and it is kept like the
 * token: in the private folder, never in the database, a backup, an export or the log. The text goes in the
 * body of the request, because ntfy.sh writes addresses into its own log.
 */
import crypto from 'node:crypto';
import path from 'node:path';
import { readPrivate, writePrivate } from './auth.mjs';
import { request, SourceError } from './net.mjs';

const ADDRESS = 'https://ntfy.sh/', LETTERS = 'abcdefghjkmnpqrstuvwxyz23456789';
/** ntfy.sh takes 250 messages a day and one every 5 seconds. Alerts that come faster share a message. */
export const DAY_LIMIT = 200;
const GAP_MS = 6_000, WAITS_MS = [30_000, 60_000, 120_000, 300_000], PATIENCE_MS = 60 * 60_000, LATE_MS = 2 * 60_000, LONGEST = 3_000;

const freshTopic = () => 'mb-' + Array.from({ length: 4 }, () => Array.from({ length: 5 }, () => LETTERS[crypto.randomInt(LETTERS.length)]).join('')).join('-');
const timeOf = t => new Date(t + 330 * 60_000).toISOString().slice(11, 16) + ' IST';

export function createPhone({ folder, clock, fetchImpl = fetch, wait = (work, ms) => setTimeout(work, ms).unref?.(), log = () => {}, onChange = () => {} }) {
  const file = path.join(folder, 'phone');
  let kept = { on: false, brief: false, day: false, topic: '' };
  try { const held = JSON.parse(readPrivate(file)); if (/^mb-[\w-]{20,60}$/.test(held.topic)) kept = { on: held.on === true, brief: held.brief === true, day: held.day === true, topic: held.topic }; } catch { /* not set up yet */ }
  let queue = [], resting = false, stopped = false, tries = 0, day = '', sent = 0, last = null;
  const today = () => { if (day !== clock.today()) { day = clock.today(); sent = 0; } return sent; };

  async function post(title, message, priority) {
    today();
    try {
      const { status } = await request(ADDRESS, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ topic: kept.topic, title, message, priority }), timeoutMs: 15_000, maxBytes: 200_000, fetchImpl });
      if (status === 429) throw new SourceError('ntfy.sh takes no more messages from here for now', { status });
      if (status >= 500) throw new SourceError('ntfy.sh is not working right now', { status });
      if (status !== 200) throw new SourceError(`ntfy.sh refused the message (${status})`, { status, code: 'refused' });
      sent += 1; last = { t: clock.now(), error: null };
    } catch (error) { last = { t: clock.now(), error: error.message }; throw error; }
    finally { onChange(); }
  }
  /** One message for everything that waits. An alert that is late says when it fired. */
  function compose(batch) {
    const when = event => (clock.now() - event.t > LATE_MS ? timeOf(event.t) + ': ' : ''), priority = batch.some(event => event.sound) ? 4 : 3;
    if (kept.brief && !batch.every(event => event.open)) return [batch.length === 1 ? 'An alert fired' : `${batch.length} alerts fired`, when(batch[0]) + 'See Market(Desktop) on your PC', priority];
    if (batch.length === 1) return [batch[0].title.slice(0, 200), (when(batch[0]) + batch[0].detail).slice(0, 1_000), priority];
    const lines = [];
    for (const event of batch) { const line = `${when(event)}${event.title}: ${event.detail}`.slice(0, 400); if (Buffer.byteLength([...lines, line].join('\n')) > LONGEST) break; lines.push(line); }
    if (lines.length < batch.length) lines.push(`and ${batch.length - lines.length} more`);
    return [`${batch.length} alerts`, lines.join('\n'), priority];
  }
  async function pump() {
    if (resting || stopped || !kept.on) return;
    const fresh = queue.filter(event => clock.now() - event.t < PATIENCE_MS);
    if (fresh.length < queue.length) log(`${queue.length - fresh.length} alerts did not reach the phone within an hour: ${last?.error ?? 'no connection'}`);
    queue = fresh;
    if (!queue.length) return;
    if (today() >= DAY_LIMIT) { queue = []; last = { t: clock.now(), error: `Today's ${DAY_LIMIT} messages are used up. Alerts go to the phone again tomorrow` }; onChange(); return; }
    resting = true;
    const batch = [...queue]; let pause = GAP_MS;
    const done = () => { queue = queue.filter(event => !batch.includes(event)); tries = 0; };
    try { await post(...compose(batch)); done(); }
    catch (error) { if (error.code === 'refused') { log('Phone alert: ' + error.message); done(); } else pause = WAITS_MS[Math.min(tries++, WAITS_MS.length - 1)]; }
    wait(() => { resting = false; pump(); }, pause);
  }
  const status = () => ({ ...kept, sent: today(), limit: DAY_LIMIT, waiting: queue.length, last });
  return {
    status,
    /** Takes an alert that just fired. Those of the same moment travel together. */
    tell(event) { if (!kept.on || stopped || event.phone === false) return; queue.push(event); setImmediate(pump); },
    /** The day in brief. It names no holding, so it goes out in full also when alerts only say that they fired. */
    tellDay({ t, title, detail }) { if (!kept.on || !kept.day || stopped) return; queue.push({ t, title, detail, open: true }); setImmediate(pump); },
    /** `fresh` makes a new topic name, and the old one gets nothing more. */
    set({ on = kept.on, brief = kept.brief, day = kept.day, fresh = false }) {
      const next = { on: on === true, brief: brief === true, day: day === true, topic: fresh || !kept.topic ? freshTopic() : kept.topic };
      writePrivate(file, JSON.stringify(next));
      kept = next; if (!kept.on) queue = []; if (fresh) last = null;
      onChange(); return status();
    },
    async test() {
      if (!kept.on) throw Object.assign(new Error('Turn on phone alerts first'), { status: 400 });
      try { await post('Test', 'Alerts will look like this', 4); } catch (error) { throw Object.assign(new Error(`The test did not go out: ${error.message}`), { status: 502 }); }
      return status();
    },
    stop() { stopped = true; queue = []; },
  };
}
