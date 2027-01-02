import React, { useState } from 'react';
import { useStep } from './useStep.js';

export const Problem = ({ text }) => (text ? <p className="nw-form__error" role="alert">{text}</p> : null);

// A step that cannot be taken back asks once more, in place.
export function Careful({ label, question, confirm, onConfirm }) {
  const [asking, setAsking] = useState(false);
  const { busy, error, run } = useStep(onConfirm);
  if (!asking) return <button type="button" className="nw-btn nw-btn--block" onClick={() => setAsking(true)}>{label}</button>;
  return <div className="nw-careful" role="group" aria-label={label}>
    <p>{question}</p>
    <Problem text={error} />
    <div className="nw-sheet__actions">
      <button type="button" className="nw-btn nw-btn--danger" disabled={busy} onClick={() => run()}>{busy ? 'Working…' : confirm}</button>
      <button type="button" className="nw-btn" disabled={busy} onClick={() => setAsking(false)}>Cancel</button>
    </div>
  </div>;
}
