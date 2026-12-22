const MAX_POINTS = 420;

/** Keeps the first, last and evenly spaced points, plus each stretch's low and high. */
export function thin(points, most = MAX_POINTS) {
  if (points.length <= most) return points;
  const size = points.length / (most / 2), out = [points[0]];
  for (let start = 0; start < points.length; start += size) {
    const part = points.slice(Math.floor(start), Math.floor(start + size));
    if (!part.length) continue;
    const low = part.reduce((a, b) => (b.value < a.value ? b : a)), high = part.reduce((a, b) => (b.value > a.value ? b : a));
    out.push(...[low, high].sort((a, b) => a.date.localeCompare(b.date)));
  }
  out.push(points.at(-1));
  return out.filter((point, index) => index === 0 || point.date > out[index - 1].date);
}

/** Three or four round numbers between low and high. */
export function ticksFor(low, high) {
  const raw = (high - low || Math.abs(high) || 1) / 3, power = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map(size => size * power).find(size => size >= raw);
  const ticks = [];
  for (let tick = Math.ceil(low / step) * step; tick <= high + step / 1e6; tick += step) ticks.push(Number(tick.toPrecision(12)));
  return ticks;
}
