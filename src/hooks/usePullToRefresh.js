import { useState, useCallback, useEffect, useRef } from 'react';
import { loadNewAppVersion } from '../runtime/routeChunkRecovery.js';

function atScrollTop(target) {
  const root = document.scrollingElement || document.documentElement;
  if (Math.max(window.scrollY, root.scrollTop) > 0) return false;
  for (let node = target; node instanceof Element && node !== root; node = node.parentElement) {
    if (node.scrollHeight <= node.clientHeight || !/auto|scroll|overlay/.test(getComputedStyle(node).overflowY)) continue;
    // Do not hijack scrolling inside a separate panel, even at its own top.
    if (node !== document.body) return false;
  }
  return true;
}

export function usePullToRefresh(onRefresh, threshold = 60) {
  const [pullDistance, setPullDistance] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const gesture = useRef(null);
  const refreshingRef = useRef(false);
  const callbackRef = useRef(onRefresh);

  useEffect(() => { callbackRef.current = onRefresh; }, [onRefresh]);

  const triggerRefresh = useCallback(async () => {
    if (refreshingRef.current) return;
    refreshingRef.current = true;
    setRefreshing(true);
    try {
      // A page can stay open for days. A pull brings the newest app too, not only its news.
      const version = loadNewAppVersion();
      await callbackRef.current();
      await version;
    } finally {
      refreshingRef.current = false;
      setRefreshing(false);
      setPullDistance(0);
    }
  }, []);

  useEffect(() => {
    function cancelPull() {
      gesture.current = null;
      setPullDistance(0);
    }

    function handleTouchStart(event) {
      if (refreshingRef.current || event.touches.length !== 1 || !atScrollTop(event.target)) {
        cancelPull();
        return;
      }
      const touch = event.touches[0];
      gesture.current = { id: touch.identifier, x: touch.clientX, y: touch.clientY, distance: 0 };
    }

    function handleTouchMove(event) {
      const pull = gesture.current;
      if (!pull) return;
      const touch = event.touches[0];
      if (event.touches.length !== 1 || touch.identifier !== pull.id || !atScrollTop(event.target)) {
        cancelPull();
        return;
      }
      const dy = touch.clientY - pull.y;
      const dx = Math.abs(touch.clientX - pull.x);
      if (dy < -8 || (dx > 8 && dx >= dy)) {
        cancelPull();
        return;
      }
      if (dy > 8 && event.cancelable) event.preventDefault();
      pull.distance = Math.min(Math.max(0, dy * 0.5), threshold * 1.5);
      setPullDistance(pull.distance);
    }

    function handleTouchEnd(event) {
      const pull = gesture.current;
      cancelPull();
      if (event.touches.length === 0 && pull?.distance >= threshold) {
        // Never start I/O inside a React state updater (which can replay).
        void triggerRefresh().catch(() => {});
      }
    }

    document.addEventListener('touchstart', handleTouchStart, { passive: true });
    document.addEventListener('touchmove', handleTouchMove, { passive: false });
    document.addEventListener('touchend', handleTouchEnd, { passive: true });
    document.addEventListener('touchcancel', cancelPull, { passive: true });

    return () => {
      document.removeEventListener('touchstart', handleTouchStart);
      document.removeEventListener('touchmove', handleTouchMove);
      document.removeEventListener('touchend', handleTouchEnd);
      document.removeEventListener('touchcancel', cancelPull);
    };
  }, [threshold, triggerRefresh]);

  return { pullDistance, refreshing, triggerRefresh, setPullDistance };
}
