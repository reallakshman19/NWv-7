import React, { useEffect, useRef, useState } from 'react';
import { useEmbedFrameLifecycle } from '../../market/services/useEmbedFrameLifecycle.js';
import { nextWidgetReload } from '../refresh/nseClock.js';
import { useMarketS } from './context.js';
import { formatClock } from './format.js';
import { noteWidget, useWidgetSlot, useWidgetsAllowed } from './widgetState.js';

const SANDBOX = 'allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox';
/** Boxes without a "drawn" message get this long before they replace the picture on screen. */
const SETTLE_MS = 1_500;

function Frame({ frameKey, source, title, waiting, onReady, onFail, onHeight }) {
  const { frameRef, frameLoaded, frameVerified, frameFailed, isOffline, frameHeight, onFrameLoad, onFrameError } =
    useEmbedFrameLifecycle({ active: true, embedSrc: source.src, frameInstanceKey: frameKey, requireProof: source.proof });
  const ready = source.proof ? frameVerified : frameLoaded;
  const calls = useRef(null);
  useEffect(() => { calls.current = { onReady, onFail, onHeight }; });
  useEffect(() => {
    if (!ready || isOffline) return undefined;
    const timer = setTimeout(() => calls.current.onReady(Date.now()), source.proof ? 0 : SETTLE_MS);
    return () => clearTimeout(timer);
  }, [ready, isOffline, source.proof]);
  useEffect(() => { if (frameFailed) calls.current.onFail(Date.now()); }, [frameFailed]);
  useEffect(() => { if (frameHeight) calls.current.onHeight(frameHeight); }, [frameHeight]);
  return <iframe ref={frameRef} className="ms-frame" data-waiting={waiting || undefined} data-light={source.light || undefined}
    title={`${title}, from ${source.label}`} src={source.src} sandbox={SANDBOX} referrerPolicy="no-referrer"
    aria-hidden={waiting || undefined} tabIndex={waiting ? -1 : undefined} onLoad={onFrameLoad} onError={onFrameError} />;
}

/**
 * A provider's own box. It loads when it comes near the screen, keeps the old
 * picture until the new one has drawn, and moves to the next source by itself
 * when a provider does not draw within 12 seconds.
 * Give it a `key` that changes with its subject, for example the stock symbol.
 */
export function WidgetBox({ title, sources, links = [], note = null }) {
  const { now, refreshCount } = useMarketS();
  const holder = useRef(null);
  const inSlot = useWidgetSlot(holder);
  const active = useWidgetsAllowed() && inSlot;
  const [choice, setChoice] = useState(0);
  const [round, setRound] = useState(0);
  const [seenRefresh, setSeenRefresh] = useState(refreshCount);
  const [shown, setShown] = useState(null);
  const [failed, setFailed] = useState({ key: null, at: 0 });
  const [heights, setHeights] = useState({});

  const source = sources[choice] ?? null;
  const key = `${choice}|${round}|${source?.src}`;
  if (seenRefresh !== refreshCount) { setSeenRefresh(refreshCount); setRound(round + 1); }
  if (!active && shown) setShown(null);

  // `now` stands still while the page is hidden, so nothing reloads unseen.
  const due = active && source?.timed && shown?.key === key && nextWidgetReload(shown.at, now) <= now;
  const retryDue = active && failed.key === key && now - failed.at > 5 * 60_000;
  if (due || retryDue) {
    setRound(round + 1);
    if (!shown) setChoice(0);
  }

  const loading = active && source && shown?.key !== key && failed.key !== key;
  const frames = [active && shown, loading && { key, source }].filter(Boolean);
  const giveUp = failed.key === key && !shown;

  const onReady = (frame, at) => {
    if (frame.key !== key) return;
    noteWidget(source, { okAt: at, drawn: source.proof });
    setShown({ key, source, choice, at });
  };
  const onFail = (frame, at) => {
    if (frame.key !== key || shown?.key === key) return;
    noteWidget(source, { failedAt: at });
    if (shown?.choice !== choice && choice + 1 < sources.length) { setChoice(choice + 1); return; }
    setFailed({ key, at });
  };
  const tryNext = () => { setChoice((choice + 1) % sources.length); setRound(round + 1); };

  const place = shown?.source ?? source;
  const size = place && { '--ms-phone': place.phone + 'px', '--ms-desktop': place.desktop + 'px', height: heights[place.src] };
  return <section className="ms-box ms-widget" aria-label={title}>
    <h2>{title}</h2>
    <div ref={holder} className="ms-frames" style={size} data-empty={!frames.length || undefined}>
      {frames.map(frame => <Frame key={frame.key} frameKey={frame.key} source={frame.source} title={title}
        waiting={frame.key !== shown?.key} onReady={at => onReady(frame, at)} onFail={at => onFail(frame, at)}
        onHeight={height => setHeights(old => ({ ...old, [frame.source.src]: height }))} />)}
      {loading && !shown && <p className="ms-wait">Loading from {source.label}</p>}
      {giveUp && <p className="ms-wait">{source.label} did not answer.</p>}
    </div>
    <footer className="ms-foot">
      {place && <span>From <a href={place.href} target="_blank" rel="noreferrer">{place.label}</a>
        {shown && failed.at > shown.at && `, loaded ${formatClock(shown.at)}`}</span>}
      {sources.length > 1 && <button type="button" onClick={tryNext}>Try another source</button>}
      {links.map(([label, href]) => <a key={href} href={href} target="_blank" rel="noreferrer">{label}</a>)}
    </footer>
    {note && <p className="ms-note">{note}</p>}
  </section>;
}
