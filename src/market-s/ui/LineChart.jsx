import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { thin, ticksFor } from './chartMath.js';
import { formatDay } from './format.js';

const HEIGHT = 230, LEFT = 4, RIGHT = 56, TOP = 10, BOTTOM = 24;

/**
 * series: [{ id, name, points: [{ date, value }] }], up to four, colours in fixed order.
 * Move a finger or the pointer, or use the arrow keys, to read a day.
 */
export function LineChart({ series, format, label }) {
  const clip = useId();
  const frame = useRef(null);
  // Drawn at its real width, so the text stays 12 px on every screen.
  const [width, setWidth] = useState(560);
  useEffect(() => {
    if (!frame.current || typeof ResizeObserver === 'undefined') return undefined;
    const watch = new ResizeObserver(([entry]) => { if (entry.contentRect.width > 0) setWidth(Math.round(entry.contentRect.width)); });
    watch.observe(frame.current);
    return () => watch.disconnect();
  }, []);
  const [at, setAt] = useState(null);
  const drawn = useMemo(() => series.map(row => ({ ...row, points: thin(row.points) })), [series]);
  const all = drawn.flatMap(row => row.points);
  if (all.length < 2) return <figure className="ms-chart" ref={frame}><p className="ms-quiet">Not enough history for this period.</p></figure>;
  const time = date => Date.parse(date);
  const from = Math.min(...drawn.map(row => time(row.points[0].date))), to = Math.max(...drawn.map(row => time(row.points.at(-1).date)));
  const values = all.map(point => point.value), low = Math.min(...values), high = Math.max(...values), pad = (high - low) * 0.06 || high * 0.02;
  const x = date => LEFT + (time(date) - from) / (to - from || 1) * (width - LEFT - RIGHT);
  const y = value => TOP + (high + pad - value) / (high - low + 2 * pad) * (HEIGHT - TOP - BOTTOM);
  const main = drawn[0].points;
  const index = at === null ? null : Math.min(at, main.length - 1);
  const day = index === null ? null : main[index].date;
  const nearest = points => points.reduce((best, point) => (Math.abs(time(point.date) - time(day)) < Math.abs(time(best.date) - time(day)) ? point : best));
  const move = event => {
    const box = event.currentTarget.getBoundingClientRect();
    const share = ((event.clientX - box.left) / box.width * width - LEFT) / (width - LEFT - RIGHT);
    const target = from + Math.max(0, Math.min(1, share)) * (to - from);
    let best = 0;
    for (let step = 1; step < main.length; step += 1) if (Math.abs(time(main[step].date) - target) < Math.abs(time(main[best].date) - target)) best = step;
    setAt(best);
  };
  const keys = event => {
    const step = { ArrowLeft: -1, ArrowRight: 1, PageDown: -20, PageUp: 20 }[event.key];
    if (!step) return;
    event.preventDefault();
    setAt(Math.max(0, Math.min(main.length - 1, (index ?? main.length - 1) + step)));
  };
  const reading = drawn.map(row => ({ ...row, point: day ? nearest(row.points) : row.points.at(-1) }));
  return <figure className="ms-chart" ref={frame}>
    <figcaption aria-live="polite">
      <span>{formatDay(day ?? main.at(-1).date)}</span>
      {reading.map((row, order) => <span key={row.id}>{drawn.length > 1 && <i style={{ background: `var(--ms-${order + 1})` }} />}{drawn.length > 1 && row.name} <strong>{format(row.point.value)}</strong></span>)}
    </figcaption>
    <svg viewBox={`0 0 ${width} ${HEIGHT}`} role="img" aria-label={label} tabIndex={0} onKeyDown={keys} onPointerMove={move} onPointerDown={move} onPointerLeave={() => setAt(null)} onBlur={() => setAt(null)}>
      <defs><clipPath id={clip}><rect x="0" y="0" width={width - RIGHT + 6} height={HEIGHT} /></clipPath></defs>
      {ticksFor(low - pad / 2, high + pad / 2).map(tick => <g key={tick}><line className="ms-grid" x1={LEFT} x2={width - RIGHT} y1={y(tick)} y2={y(tick)} />
        <text x={width - RIGHT + 8} y={y(tick) + 4}>{format(tick)}</text></g>)}
      <text x={LEFT} y={HEIGHT - 6}>{formatDay(main[0].date)}</text>
      <text x={width - RIGHT} y={HEIGHT - 6} textAnchor="end">{formatDay(main.at(-1).date)}</text>
      <g clipPath={`url(#${clip})`}>
        {drawn.map((row, order) => <polyline key={row.id} className="ms-series" style={{ stroke: `var(--ms-${order + 1})` }}
          points={row.points.map(point => `${x(point.date).toFixed(1)},${y(point.value).toFixed(1)}`).join(' ')} />)}
        {day && <line className="ms-cross" x1={x(day)} x2={x(day)} y1={TOP} y2={HEIGHT - BOTTOM} />}
        {reading.map((row, order) => <circle key={row.id} className="ms-dot" r="4.5" cx={x(row.point.date)} cy={y(row.point.value)} style={{ fill: `var(--ms-${order + 1})` }} />)}
      </g>
    </svg>
  </figure>;
}
