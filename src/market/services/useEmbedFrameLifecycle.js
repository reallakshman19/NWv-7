import { useEffect, useRef, useState } from 'react';

export const EMBED_TIMEOUT_MS = 12000;

/** Plenitude posts {source:'plenitude-embed', type:'resize', height} once it has drawn. */
export function readPlenitudeHeight(event, expectedOrigin) {
  const { origin, data } = event;
  if (!expectedOrigin || origin !== expectedOrigin || !data || typeof data !== 'object') return null;
  if (data.source !== 'plenitude-embed' || data.type !== 'resize') return null;
  const height = Math.round(Number(data.height));
  return height >= 60 && height <= 4000 ? height : null;
}

/**
 * Manages cross-origin embed load, failure, timeout, and handshake state.
 *
 * Browsers fire `<iframe onLoad>` even when Chromium navigates a blocked or
 * unreachable subframe to `chrome-error://chromewebdata/`. Keeping `frameLoaded`
 * (UI overlay dismissal) separate from `frameVerified` (origin-matched message
 * handshake) prevents blocked cross-origin frames from masquerading as LIVE.
 *
 * With `requireProof`, a load event is not enough: the frame fails unless the
 * provider's own message arrives in time. Plenitude sends one with its height.
 */
export function useEmbedFrameLifecycle({
  active = false,
  embedSrc = null,
  frameInstanceKey = 'none',
  timeoutMs = EMBED_TIMEOUT_MS,
  requireProof = false,
} = {}) {
  const frameRef = useRef(null);
  const [loadedFrameKey, setLoadedFrameKey] = useState(null);
  const [verifiedFrameKey, setVerifiedFrameKey] = useState(null);
  const [failedFrameKey, setFailedFrameKey] = useState(null);
  const [frameHeight, setFrameHeight] = useState(null);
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
      const height = readPlenitudeHeight(event, expectedOrigin);
      if (height) {
        setFrameHeight(height);
        setVerifiedFrameKey(frameInstanceKey);
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [frameInstanceKey, expectedOrigin]);

  const settled = requireProof ? frameVerified : frameLoaded;
  useEffect(() => {
    if (!active || !embedSrc || isOffline || settled || frameFailed) {
      return undefined;
    }
    const timer = setTimeout(() => {
      setFailedFrameKey(frameInstanceKey);
    }, timeoutMs);
    return () => clearTimeout(timer);
  }, [active, embedSrc, isOffline, settled, frameFailed, frameInstanceKey, timeoutMs]);

  return {
    frameRef,
    frameLoaded,
    frameVerified,
    frameFailed,
    effectiveFailed,
    isOffline,
    frameHeight,
    onFrameLoad: () => setLoadedFrameKey(frameInstanceKey),
    onFrameError: () => setFailedFrameKey(frameInstanceKey),
  };
}
