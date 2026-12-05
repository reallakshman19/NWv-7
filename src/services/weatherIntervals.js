/**
 * City-local next 2h/4h forecast. A contiguous series is not necessarily
 * current: reject expired, future-dated or untrusted source timestamps.
 */
function numeric(value, min = -Infinity, max = Infinity) {
  if (value == null || value === '' || typeof value === 'boolean') return null;
  const number = Number(value);
  return Number.isFinite(number) && number >= min && number <= max ? number : null;
}
function localEpoch(time) {
  if (typeof time !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2})?$/.test(time)) return null;
  const result = Date.parse(time.length === 16 ? time + ':00Z' : time + 'Z');
  return Number.isFinite(result) && new Date(result).toISOString().slice(0, time.length) === time
    ? result : null;
}
function cityLocalHour(now, timezone) {
  if (typeof timezone !== 'string' || !timezone || timezone === 'auto') return null;
  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', hourCycle: 'h23', minute: '2-digit',
    }).formatToParts(new Date(now));
    const get = name => parts.find(part => part.type === name)?.value;
    return localEpoch(get('year') + '-' + get('month') + '-' + get('day') + 'T' + get('hour') + ':00');
  } catch { return null; }
}
export function buildWeatherIntervals(cityData, hours = 2, limit = 4, now = Date.now()) {
  if (![2, 4].includes(hours)) throw new Error('Only 2h/4h weather intervals supported');
  const fetchedAt = numeric(cityData?.fetchedAt, 1);
  const nowEpoch = Number(now);
  // Even if a 48h fallback is retained, its expired measurements must not be called "Now".
  if (!Number.isFinite(nowEpoch) || fetchedAt == null ||
      nowEpoch - fetchedAt > 4 * 60 * 60 * 1000 || fetchedAt - nowEpoch > 5 * 60 * 1000) return [];
  const currentHour = cityLocalHour(nowEpoch, cityData?.timezone);
  if (currentHour == null) return [];
  const slots = Array.isArray(cityData?.hourly24) ? cityData.hourly24 : [];
  const byHour = new Map();
  const endOfDisplay = currentHour + limit * hours * 3600000;
  for (const slot of slots) {
    const t = localEpoch(slot?.localTime);
    if (t == null || t < currentHour || t >= endOfDisplay || (t - currentHour) % 3600000 !== 0) continue;
    // Repeated local hours cannot safely be assigned to one occurrence.
    byHour.set(t, byHour.has(t) ? null : slot);
  }
  if (!byHour.size) return [];
  const lastKnownHour = Math.max(...byHour.keys());
  const output = [];
  for (let offset = 0; offset < limit * hours; offset += hours) {
    const start = currentHour + offset * 3600000;
    const end = start + (hours - 1) * 3600000;
    if (end > lastKnownHour) break;
    const group = Array.from({ length: hours }, (_, index) => byHour.get(start + index * 3600000));
    const label = offset ? '+' + offset + 'h' : 'Now';
    if (group.some(slot => !slot)) {
      const localTime = new Date(start).toISOString().slice(0, 16);
      output.push({ key: localTime, label, localTime, complete: false,
        temp: null, rainMm: null, rainProbability: null, iconId: 'day_cloudy' });
      continue;
    }
    const rain = group.map(slot => numeric(slot.precip, 0));
    const probability = group.map(slot => numeric(slot.prob, 0, 100));
    output.push({
      key: group[0].localTime, label, localTime: group[0].localTime,
      endLocalTime: group[group.length - 1].localTime, complete: true,
      iconId: group[0].iconId || 'day_cloudy',
      temp: numeric(group[0].temp, -100, 70),
      condition: group[0].condition || null,
      rainMm: rain.every(v => v !== null) ? Number(rain.reduce((a, b) => a + b, 0).toFixed(1)) : null,
      rainProbability: probability.every(v => v !== null) ? Math.max(...probability) : null,
      rainProbabilitySemantics: 'peak_hourly_probability_in_interval',
    });
  }
  return output;
}
