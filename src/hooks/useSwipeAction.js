import { useCallback, useEffect, useMemo, useRef } from 'react';

export const SWIPE_THRESHOLD_PX = 72;
const AXIS_LOCK_PX = 10;
const EDGE_GUARD_PX = 24;
const LONG_PRESS_MS = 450;
const MAX_TRAVEL_PX = 120;

// Touch and pen gestures for one card. The first 10 px decide the axis: a
// vertical move stays a page scroll. Touches that start at the screen edge are
// ignored so the phone's own Back gesture still works. A mouse never swipes;
// on a PC the same actions are buttons and drag and drop.
//
// The card needs the "nw-swipe-card" class (touch-action: pan-y). Its parent
// gets data-swipe="left" or "right" while the card moves, for the hint behind it.
export function useSwipeAction({ onSwipeLeft, onSwipeRight, onLongPress } = {}) {
  const gesture = useRef(null);
  const suppressClickUntil = useRef(0);
  const actions = useRef({});
  useEffect(() => { actions.current = { onSwipeLeft, onSwipeRight, onLongPress }; });

  const finish = useCallback(() => {
    const active = gesture.current;
    gesture.current = null;
    if (!active) return;
    clearTimeout(active.timer);
    active.element.style.transform = '';
    active.element.classList.remove('nw-swipe-card--moving');
    active.element.parentElement?.removeAttribute('data-swipe');
    active.element.parentElement?.removeAttribute('data-swipe-ready');
  }, []);
  useEffect(() => finish, [finish]);

  return useMemo(() => ({
    onPointerDown(event) {
      if (event.pointerType === 'mouse' || !event.isPrimary || gesture.current) return;
      if (event.clientX < EDGE_GUARD_PX || event.clientX > window.innerWidth - EDGE_GUARD_PX) return;
      const element = event.currentTarget;
      const onControl = event.target.closest?.('button, input, select, textarea, summary');
      const active = { id: event.pointerId, x: event.clientX, y: event.clientY, dx: 0, locked: false, element };
      if (!onControl && actions.current.onLongPress) active.timer = setTimeout(() => {
        if (gesture.current !== active || active.locked) return;
        finish();
        suppressClickUntil.current = Date.now() + 700;
        actions.current.onLongPress?.();
      }, LONG_PRESS_MS);
      gesture.current = active;
    },
    onPointerMove(event) {
      const active = gesture.current;
      if (!active || active.id !== event.pointerId) return;
      const dx = event.clientX - active.x, dy = event.clientY - active.y;
      if (!active.locked) {
        if (Math.abs(dy) > AXIS_LOCK_PX && Math.abs(dy) >= Math.abs(dx)) { finish(); return; }
        if (Math.abs(dx) <= AXIS_LOCK_PX) return;
        clearTimeout(active.timer);
        active.locked = true;
        active.element.setPointerCapture?.(event.pointerId);
        active.element.classList.add('nw-swipe-card--moving');
      }
      const allowed = dx > 0 ? actions.current.onSwipeRight : actions.current.onSwipeLeft;
      active.dx = allowed ? Math.max(-MAX_TRAVEL_PX, Math.min(MAX_TRAVEL_PX, dx)) : 0;
      active.element.style.transform = active.dx ? `translateX(${active.dx}px)` : '';
      const parent = active.element.parentElement;
      if (active.dx) parent?.setAttribute('data-swipe', active.dx > 0 ? 'right' : 'left');
      else parent?.removeAttribute('data-swipe');
      parent?.toggleAttribute('data-swipe-ready', Math.abs(active.dx) >= SWIPE_THRESHOLD_PX);
    },
    onPointerUp(event) {
      const active = gesture.current;
      if (!active || active.id !== event.pointerId) return;
      const { dx, locked } = active;
      finish();
      if (locked) suppressClickUntil.current = Date.now() + 400;
      if (dx >= SWIPE_THRESHOLD_PX) actions.current.onSwipeRight?.();
      else if (dx <= -SWIPE_THRESHOLD_PX) actions.current.onSwipeLeft?.();
    },
    onPointerCancel: finish,
    // The finger lifting after a swipe or long press must not open the link.
    onClickCapture(event) {
      if (Date.now() >= suppressClickUntil.current) return;
      suppressClickUntil.current = 0;
      event.preventDefault();
      event.stopPropagation();
    },
    // Phones open their own link menu on a long press; ours replaces it.
    onContextMenu(event) {
      if (gesture.current || Date.now() < suppressClickUntil.current) event.preventDefault();
    },
  }), [finish]);
}

export default useSwipeAction;
