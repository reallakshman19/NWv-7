import React, { useEffect, useId, useRef } from 'react';
import './planner.css';

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex]:not([tabindex="-1"])';

// One modal sheet: from the bottom on a phone, centred on a PC. It keeps
// keyboard focus inside, closes on Escape and returns focus where it was.
export default function PlannerSheet({ title, onClose, children, wide = false }) {
  const titleId = useId();
  const sheetRef = useRef(null);
  const closeRef = useRef(onClose);
  const pressedBackdrop = useRef(false);
  useEffect(() => { closeRef.current = onClose; });

  useEffect(() => {
    const opener = document.activeElement;
    const sheet = sheetRef.current;
    sheet.focus();
    const onKeyDown = event => {
      if (event.key === 'Escape') { event.stopPropagation(); closeRef.current(); return; }
      if (event.key !== 'Tab') return;
      const items = [...sheet.querySelectorAll(FOCUSABLE)].filter(node => node.offsetParent !== null || node === document.activeElement);
      if (!items.length) return;
      const first = items[0], last = items.at(-1);
      if (event.shiftKey && (document.activeElement === first || document.activeElement === sheet)) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    };
    sheet.addEventListener('keydown', onKeyDown);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      sheet.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = overflow;
      if (opener?.isConnected) opener.focus?.({ preventScroll: true });
    };
  }, []);

  return (
    // Close only when the press also began on the backdrop, so the finger
    // lifting after a long press cannot dismiss the sheet it just opened.
    <div className="nw-sheet" onPointerDown={event => { pressedBackdrop.current = event.target === event.currentTarget; }}
      onClick={event => { if (event.target === event.currentTarget && pressedBackdrop.current) onClose(); }}>
      <section ref={sheetRef} className={`nw-sheet__panel${wide ? ' nw-sheet__panel--wide' : ''}`} role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1}>
        <header className="nw-sheet__header">
          <h2 id={titleId}>{title}</h2>
          <button type="button" className="nw-icon-btn" onClick={onClose} aria-label="Close">✕</button>
        </header>
        {children}
      </section>
    </div>
  );
}
