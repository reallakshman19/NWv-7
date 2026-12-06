import { useEffect, useRef, useState } from 'react';

export const EMBED_TIMEOUT_MS = 12000;

/**
 * Manages cross-origin embed load, failure, timeout, and handshake state.
 *
 * Browsers fire `<iframe onLoad>` even when Chromium navigates a blocked or
 * unreachable subframe to `chrome-error://chromewebdata/`. Keeping `frameLoaded`
 * (UI overlay dismissal) separate from `frameVerified` (origin-matched message
 * handshake) prevents blocked cross-origin frames from masquerading as LIVE.
 */
export function useEmbedFrameLifecycle({
  active = false,
  embedSrc = null,
  frameInstanceKey = 'none',
  timeoutMs = EMBED_TIMEOUT_MS,
} = {}) {
  const frameRef = useRef(null);
  const [loadedFrameKey, setLoadedFrameKey] = useState(null);
  const [verifiedFrameKey, setVerifiedFrameKey] = useState(null);
  const [failedFrameKey, setFailedFrameKey] = useState(null);
  const [isOffline, setIsOffline] = useState(
    () => typeof navigator !== 'undefined' && navigator.onLine === false
  );

  const frameLoaded = loadedFrameKey === frameInstanceKey;
  const frameVerified = verifiedFrameKey === frameInstanceKey;
  const frameFailed = failedFrameKey === frameInstanceKey;
  const effectiveFailed = frameFailed || isOffline;

  let expectedOrigin = null;
  if (typeof embedSrc === 'string' && embedSrc.startsWith('https://')) {
    try {
      expectedOrigin = new URL(embedSrc).origin;
    } catch {
      expectedOrigin = null;
    }
  }

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const onOnline = () => setIsOffline(false);
    const onOffline = () => setIsOffline(true);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  useEffect(() => {
    const onMessage = (event) => {
      if (event.source !== frameRef.current?.contentWindow) return;
      if (event.origin === 'null' && event.data === 'newsapp-tradingview-script-error') {
        setFailedFrameKey(frameInstanceKey);
        return;
      }
      if (
        expectedOrigin &&
        event.origin === expectedOrigin &&
        event.data &&
        typeof event.data === 'object' &&
        event.data.type === 'newsapp-embed-ready' &&
        event.data.live === true
      ) {
        setVerifiedFrameKey(frameInstanceKey);
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [frameInstanceKey, expectedOrigin]);

  useEffect(() => {
    if (!active || !embedSrc || isOffline || frameLoaded || frameFailed) {
      return undefined;
    }
    const timer = setTimeout(() => {
      setFailedFrameKey(frameInstanceKey);
    }, timeoutMs);
    return () => clearTimeout(timer);
  }, [active, embedSrc, isOffline, frameLoaded, frameFailed, frameInstanceKey, timeoutMs]);

  return {
    frameRef,
    frameLoaded,
    frameVerified,
    frameFailed,
    effectiveFailed,
    isOffline,
    onFrameLoad: () => setLoadedFrameKey(frameInstanceKey),
    onFrameError: () => setFailedFrameKey(frameInstanceKey),
  };
}
