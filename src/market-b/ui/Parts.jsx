import React, { useEffect, useRef } from 'react';
import { directionOf, formatMove, NONE } from '../format.js';

export function Move({ value, digits }) {
  return <span className="ms-change" data-dir={directionOf(value)}>{formatMove(value, digits)}</span>;
}
export function Quiet({ children }) { return <p className="ms-quiet">{children}</p>; }
/** Says what is wrong once, in the place where the answer would have been. */
export function Problem({ error, children }) {
  return <p className="ms-quiet ms-warn" role="status">{children} {error?.message}</p>;
}
/** Shows what it has. Until then: that it is working on it, or why it can't. */
export function Loaded({ state, what, children }) {
  if (state.data) return children(state.data);
  return state.error ? <Problem error={state.error} /> : <Quiet>Getting {what}</Quiet>;
}
export function Facts({ items }) {
  return <dl className="mb-facts">{items.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value ?? NONE}</dd></div>)}</dl>;
}
/** Where a value lies between two ends. */
export function Range({ low, value, high, label }) {
  if (!(high > low) || !Number.isFinite(value)) return null;
  const share = Math.max(0, Math.min(1, (value - low) / (high - low))) * 100;
  return <span className="mb-range" role="img" aria-label={label}><i style={{ left: share + '%' }} /></span>;
}
export function Dialog({ title, onClose, children, wide }) {
  const box = useRef(null);
  useEffect(() => { const dialog = box.current; dialog.showModal?.(); return () => dialog.close?.(); }, []);
  return <dialog ref={box} className={'ms-status mb-dialog' + (wide ? ' mb-dialog-wide' : '')} aria-label={title} onCancel={event => { event.preventDefault(); onClose(); }}
    onClick={event => { if (event.target === box.current) onClose(); }}>
    <header><h2>{title}</h2><button type="button" onClick={onClose}>Close</button></header>
    {children}
  </dialog>;
}
export function Toggle({ on, onChange, label }) {
  return <button type="button" role="switch" aria-checked={on} aria-label={label} className="mb-toggle" onClick={() => onChange(!on)}><i /></button>;
}
