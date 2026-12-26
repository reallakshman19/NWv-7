import React, { useEffect, useState } from 'react';
import { getMarketSource } from '../../market/registry/sourceRegistry.js';
import { directionOf, formatChange } from './format.js';
import { useOnline } from './widgetState.js';

export function Change({ value, digits = 1 }) {
  return <span className="ms-change" data-dir={directionOf(value, digits)}>{formatChange(value, digits)}</span>;
}

/** A small trend without axes. The number beside it is the point, so it has no hover. */
export function TrendLine({ points, label, width = 120, height = 32 }) {
  const values = (points ?? []).filter(Number.isFinite);
  if (values.length < 2) return <span className="ms-trend" style={{ height }} aria-hidden="true" />;
  const low = Math.min(...values), span = Math.max(...values) - low || 1;
  const place = (value, index) => [
    3 + index / (values.length - 1) * (width - 8), height - 4 - (value - low) / span * (height - 8),
  ];
  const path = values.map((value, index) => place(value, index).map(part => part.toFixed(1)).join(',')).join(' ');
  const [x, y] = place(values.at(-1), values.length - 1);
  return <svg className="ms-trend" viewBox={`0 0 ${width} ${height}`} role="img" aria-label={label} preserveAspectRatio="none" style={{ height }}>
    <polyline points={path} fill="none" vectorEffect="non-scaling-stroke" />
    <line x1={x} y1={y} x2={x} y2={y} className="ms-trend-end" vectorEffect="non-scaling-stroke" />
  </svg>;
}

/** While a tab's file is on its way. A copy on this device opens within a moment, so what it waits for is said only after a second. */
export function Opening({ label, until = null }) {
  const [long, setLong] = useState(false);
  useEffect(() => { const timer = setTimeout(() => setLong(true), 1_000); return () => clearTimeout(timer); }, []);
  return <p className="ms-quiet">{until && long ? `${label} opens by itself once ${until}.` : `Opening ${label}`}</p>;
}

/** Shown while the first answer is on its way, and when nothing could be read. */
export function Waiting({ state, what }) {
  const online = useOnline();
  if (!online) return <p className="ms-quiet">{what}: waiting for a connection.</p>;
  return <p className="ms-quiet">{state.failures > 0 && !state.busy ? `${what}: no source answered yet. Trying again shortly.` : `Getting ${what.toLowerCase()}`}</p>;
}

/** Names the source actually used. ExchangeRate-API asks for its credit in these words. */
export function SourceLine({ states, children }) {
  const used = new Map();
  for (const state of states) if (state?.sourceId) used.set(state.sourceId, state.sourceLabel);
  return <p className="ms-source">{children}{children && used.size > 0 && ' '}
    {used.size > 0 && <>Source: {[...used].map(([id, label], index) => <React.Fragment key={id}>{index > 0 && ', '}
      <a href={getMarketSource(id)?.url ?? undefined} target="_blank" rel="noreferrer">{id === 'er-api' ? 'Rates By Exchange Rate API' : label.replace(', second route', '')}</a>
    </React.Fragment>)}</>}
  </p>;
}

/** Links that look like buttons. On phones each is at least 44 px tall. */
export function Choice({ options, value, onChange, label }) {
  return <div className="ms-choice" role="group" aria-label={label}>
    {options.map(([id, text]) => <button key={id} type="button" aria-pressed={id === value} onClick={() => onChange(id)}>{text}</button>)}
  </div>;
}
