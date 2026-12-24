/**
 * Keeps calls inside a source's limits. Upstox allows 50 a second, 500 a minute and 2,000 in
 * 30 minutes for each kind of call. This stays about a tenth below, and work that nobody is
 * waiting for leaves a quarter free for the screens that are open.
 */
export const UPSTOX_WINDOWS = [[1_000, 40], [60_000, 450], [30 * 60_000, 1_800]];

/** `haste` is only for checks against a made-up market, where nobody's limit is at stake. */
export function createLimiter(limits, { now = Date.now, wait = (work, ms) => setTimeout(work, ms), haste = 1 } = {}) {
  const windows = limits.map(([ms, limit]) => [ms, limit * haste]);
  const span = Math.max(...windows.map(([ms]) => ms));
  let taken = [];
  let blockedUntil = 0;
  const timers = { screen: false, background: false };
  const queues = { screen: [], background: [] };

  function delay(kind) {
    const at = now();
    taken = taken.filter(time => at - time < span);
    let ms = Math.max(0, blockedUntil - at);
    for (const [window, limit] of windows) {
      const room = kind === 'background' ? Math.floor(limit * 0.75) : limit;
      const inside = taken.filter(time => at - time < window);
      if (inside.length >= room) ms = Math.max(ms, inside[inside.length - room] + window - at);
    }
    return ms;
  }
  function pump() {
    for (const kind of ['screen', 'background']) {
      while (queues[kind].length) {
        const ms = delay(kind);
        if (ms > 0) {
          if (!timers[kind]) { timers[kind] = true; wait(() => { timers[kind] = false; pump(); }, ms); }
          break;
        }
        taken.push(now());
        queues[kind].shift()();
      }
      if (kind === 'screen' && queues.screen.length) return;
    }
  }
  return {
    take: (background = false) => new Promise(resolve => { queues[background ? 'background' : 'screen'].push(resolve); pump(); }),
    /** The source said "too many". Everything waits. */
    pause(ms) { blockedUntil = Math.max(blockedUntil, now() + ms); },
    used: () => { const at = now(); return Math.max(...windows.map(([window, limit]) => taken.filter(time => at - time < window).length / limit)); },
    waiting: () => queues.screen.length + queues.background.length,
  };
}
