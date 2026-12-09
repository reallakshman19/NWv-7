import { useLayoutEffect, useRef } from 'react';

export function useLoopingNavRail(enabled) {
  const ref = useRef(null);
  useLayoutEffect(() => {
    const rail = ref.current;
    if (!enabled || !rail) return;
    const first = rail.querySelector('[data-nav-copy="before"]');
    const primary = rail.querySelector('[data-nav-cycle="primary"]');
    if (!first || !primary) return;
    let distance = 0, timer, touching = false;
    const measure = () => {
      const span = primary.getBoundingClientRect().left - first.getBoundingClientRect().left;
      if (span <= 0 || span === distance) return;
      const phase = distance ? rail.scrollLeft / distance - 1 : 0;
      distance = span;
      rail.scrollLeft = span * (1 + phase);
    };
    const settle = () => {
      // Move only between identical copies, after native swipe momentum ends.
      // Do not move the real set of links away from a keyboard user's focus.
      if (touching || !distance || rail.querySelector(':focus-visible')) return;
      const x = rail.scrollLeft;
      if (x < distance - 1 || x >= 2 * distance - 1) {
        rail.scrollLeft = x < distance - 1 ? x + distance : x - distance;
      }
    };
    const queue = () => {
      clearTimeout(timer);
      timer = setTimeout(settle, 130);
    };
    const start = () => { touching = true; clearTimeout(timer); };
    const end = () => { touching = false; queue(); };
    measure();
    const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(measure) : null;
    observer?.observe(primary);
    rail.addEventListener('scroll', queue, {passive:true});
    rail.addEventListener('touchstart', start, {passive:true});
    rail.addEventListener('touchend', end, {passive:true});
    rail.addEventListener('touchcancel', end, {passive:true});
    return () => {
      observer?.disconnect();
      clearTimeout(timer);
      rail.removeEventListener('scroll', queue);
      rail.removeEventListener('touchstart', start);
      rail.removeEventListener('touchend', end);
      rail.removeEventListener('touchcancel', end);
    };
  }, [enabled]);
  return ref;
}
