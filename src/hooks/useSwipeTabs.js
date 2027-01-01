import { useMemo, useRef } from 'react';

const DISTANCE_PX = 64;
const EDGE_GUARD_PX = 28;
const LONGEST_MS = 700;
// Things that use a sideways finger themselves, or that open over the page.
const OWN_GESTURE = 'input, select, textarea, [role="dialog"], [role="slider"], .nw-swipe-card, .ms-chart, [data-no-swipe]';

function scrollsSideways(node, root) {
  for (let up = node; up instanceof Element && up !== root; up = up.parentElement) {
    if (up.scrollWidth > up.clientWidth + 2 && /auto|scroll/.test(getComputedStyle(up).overflowX)) return true;
  }
  return false;
}

/**
 * Swipe over a page's content to open the next or the previous tab. The tab
 * buttons stay the visible way to do the same.
 *
 * It only looks at where the finger went down and came up, so the page scrolls
 * as always. A finger that starts at the edge is left to the phone's Back
 * gesture, and a finger on a table, row or chart that moves sideways is left
 * to it. Nothing slides, so there is nothing to turn off for reduced motion.
 */
export function useSwipeTabs({ count, index, onSelect }) {
  const start = useRef(null);
  return useMemo(() => ({
    onTouchStart(event) {
      const touch = event.touches[0];
      start.current = event.touches.length === 1 && touch.clientX >= EDGE_GUARD_PX && touch.clientX <= window.innerWidth - EDGE_GUARD_PX
        && !event.target.closest?.(OWN_GESTURE) && !scrollsSideways(event.target, event.currentTarget)
        ? { x: touch.clientX, y: touch.clientY, at: Date.now() } : null;
    },
    onTouchCancel() { start.current = null; },
    onTouchEnd(event) {
      const from = start.current, touch = event.changedTouches[0];
      start.current = null;
      if (!from || event.touches.length || Date.now() - from.at > LONGEST_MS) return;
      const dx = touch.clientX - from.x, dy = touch.clientY - from.y;
      if (Math.abs(dx) < DISTANCE_PX || Math.abs(dx) < Math.abs(dy) * 2) return;
      const next = index + (dx < 0 ? 1 : -1);
      if (next >= 0 && next < count) onSelect(next);
    },
  }), [count, index, onSelect]);
}

export default useSwipeTabs;
