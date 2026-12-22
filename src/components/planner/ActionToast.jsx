import React from 'react';
import './planner.css';

// Confirms an action without blocking the page, with Undo when it can be undone.
export default function ActionToast({ toast, onUndo, onClose }) {
  return (
    <div className="nw-toast-region" role="status" aria-live="polite">
      {toast && <div className={`nw-toast${toast.error ? ' nw-toast--error' : ''}`}>
        <span>{toast.message}</span>
        {toast.canUndo !== false && !toast.error && <button type="button" onClick={onUndo}>Undo</button>}
        <button type="button" className="nw-toast__close" onClick={onClose} aria-label="Dismiss message">✕</button>
      </div>}
    </div>
  );
}
