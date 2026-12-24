/**
 * The timetable, in India time. A job that was missed because the PC was off runs at the next start.
 * A job that fails is tried again after 5, 10, 20 and 40 minutes, then waits for its next time.
 */
import { addDays, clockTime, istInstant } from './clock.mjs';

const RETRY_MIN = [5, 10, 20, 40];

export function createJobs({ store, clock, jobs, log = () => {}, setTimer = setTimeout, clearTimer = clearTimeout, onChange = () => {} }) {
  const state = new Map(jobs.map(job => [job.id, { running: false, failures: 0, retryAt: 0 }]));
  let timer = null, busy = false;

  /** The latest moment this job should have run. */
  function lastDue(job, now = clock.now()) {
    let date = clock.today();
    for (let back = 0; back < 12; back += 1, date = addDays(date, -1)) {
      if (job.days === 'trading' && !clock.isTradingDay(date)) continue;
      for (const time of [...job.at].reverse()) { const due = istInstant(date, clockTime(time)); if (due <= now) return due; }
    }
    return 0;
  }
  function nextDue(job, now = clock.now()) {
    let date = clock.today();
    for (let ahead = 0; ahead < 12; ahead += 1, date = addDays(date, 1)) {
      if (job.days === 'trading' && !clock.isTradingDay(date)) continue;
      for (const time of job.at) { const due = istInstant(date, clockTime(time)); if (due > now) return due; }
    }
    return null;
  }
  /** A result that could not be written down is remembered, or the job would run again and again. */
  const record = id => state.get(id).unwritten ?? store.get('SELECT * FROM jobs WHERE id=?', id);

  const runs = new Map();
  function run(job) {
    if (state.get(job.id).running) return Promise.resolve(record(job.id));
    const work = doRun(job).finally(() => runs.delete(job.id)); runs.set(job.id, work); return work;
  }
  async function doRun(job) {
    const own = state.get(job.id);
    own.running = true;
    const started = clock.now();
    let ok = 1, note = '';
    try { note = String((await job.run()) ?? ''); own.failures = 0; }
    catch (error) {
      ok = 0; note = String(error.message).slice(0, 300); own.failures += 1;
      own.retryAt = clock.now() + (RETRY_MIN[own.failures - 1] ?? 24 * 60) * 60_000;
      log(`Job "${job.label}" failed: ${note}`);
    }
    own.running = false;
    if (timer === 'stopped') return null;
    const finished = clock.now();
    try { store.run('INSERT OR REPLACE INTO jobs VALUES (?,?,?,?,?)', job.id, started, finished, ok, note); own.unwritten = null; } catch (error) { own.unwritten = { id: job.id, started, finished, ok, note }; log('Could not record a job: ' + error.message); }
    onChange(job.id);
    return record(job.id);
  }
  async function check() {
    if (busy) return;
    busy = true;
    try {
      for (const job of jobs) {
        if (timer === 'stopped') return;
        const own = state.get(job.id), last = record(job.id);
        if (own.running || job.ready?.() === false) continue;
        const due = lastDue(job);
        if (!due || (last?.ok && last.finished >= due)) continue;
        // A failed run waits for its retry, unless its next regular time has come.
        if (last && !last.ok && last.started >= due && own.failures && clock.now() < own.retryAt) continue;
        // A job that takes many minutes goes on beside the others.
        const running = run(job); if (!job.long) await running;
      }
    } finally { busy = false; }
  }
  const loop = () => { check().catch(error => log('The timetable failed: ' + error.message)).finally(() => { if (timer !== 'stopped') timer = setTimer(loop, 20_000); }); };
  return {
    start() { timer = null; loop(); },
    stop() { if (timer !== 'stopped') clearTimer(timer); timer = 'stopped'; },
    check, lastDue, nextDue,
    runNow: id => { const job = jobs.find(item => item.id === id); if (!job) throw Object.assign(new Error('There is no such job'), { status: 404 }); return run(job); },
    /** The run that is on its way, to wait for. */
    current: id => runs.get(id) ?? null,
    list: () => jobs.map(job => {
      const last = record(job.id), own = state.get(job.id);
      return { id: job.id, label: job.label, at: job.at, days: job.days, running: own.running, ready: job.ready?.() !== false, why: job.why ?? null, last: last ? { started: last.started, finished: last.finished, ok: Boolean(last.ok), note: last.note } : null, next: nextDue(job) };
    }),
  };
}
