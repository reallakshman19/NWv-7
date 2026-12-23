import React, { useEffect, useRef, useState } from 'react';
import { useEmbedFrameLifecycle } from '../../market/services/useEmbedFrameLifecycle.js';
import { nextWidgetReload } from '../refresh/nseClock.js';
import { useMarketS } from './context.js';
import { formatClock } from './format.js';
import { isSlow, noteSlow, noteWidget, useCountAsBusy, useWidgetSlot, useWidgetsAllowed } from './widgetState.js';

const SANDBOX = 'allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox';
/** Boxes without a "drawn" message get this long before they replace the picture on screen. */
const SETTLE_MS = 1_500;
/** The first source gets this long alone. Then the second one starts beside it. */
const HEAD_START_MS = 3_000;

function Frame({ frameKey, source, title, waiting, replaces, onReady, onFail, onHeight }) {
  const { frameRef, frameLoaded, frameVerified, frameFailed, isOffline, frameHeight, onFrameLoad, onFrameError } =
    useEmbedFrameLifecycle({ active: true, embedSrc: source.src, frameInstanceKey: frameKey, requireProof: source.proof });
  const ready = source.proof ? frameVerified : frameLoaded;
  const calls = useRef(null);
  useEffect(() => { calls.current = { onReady, onFail, onHeight }; });
  useEffect(() => {
    if (!ready || isOffline) return undefined;
    const timer = setTimeout(() => calls.current.onReady(Date.now()), source.proof || !replaces ? 0 : SETTLE_MS);
    return () => clearTimeout(timer);
  }, [ready, isOffline, source.proof, replaces]);
  useEffect(() => { if (frameFailed) calls.current.onFail(Date.now()); }, [frameFailed]);
  useEffect(() => { if (frameHeight) calls.current.onHeight(frameHeight); }, [frameHeight]);
  return <iframe ref={frameRef} className="ms-frame" data-waiting={waiting || undefined} data-light={source.light || undefined}
    title={`${title}, from ${source.label}`} src={source.src} sandbox={SANDBOX} referrerPolicy="no-referrer"
    aria-hidden={waiting || undefined} tabIndex={waiting ? -1 : undefined} onLoad={onFrameLoad} onError={onFrameError} />;
}

/**
 * A provider's own box. It loads when it comes near the screen and keeps the
 * old picture until the new one has drawn. When the first source is slow, the
 * next one loads beside it and is shown meanwhile. The first source still takes
 * over if it draws within 12 seconds.
 * A source with its own `title` or `note` replaces the ones of the box while it is shown.
 * Give it a `key` that changes with its subject, for example the stock symbol.
 */
export function WidgetBox({ title, sources, links = [], note = null }) {
  const { now, refreshCount } = useMarketS();
  const holder = useRef(null);
  const inSlot = useWidgetSlot(holder);
  const active = useWidgetsAllowed() && inSlot;
  const [home, setHome] = useState(0);
  const [choice, setChoice] = useState(0);
  const [round, setRound] = useState(0);
  const [seenRefresh, setSeenRefresh] = useState(refreshCount);
  const [shown, setShown] = useState(null);
  const [failed, setFailed] = useState({});
  const [late, setLate] = useState(null);
  const [heights, setHeights] = useState({});

  const frameAt = index => sources[index] && { key: `${index}|${round}|${sources[index].src}`, source: sources[index], choice: index, round };
  const first = frameAt(choice), second = frameAt(choice + 1);
  const startOver = (from = home) => { setRound(round + 1); setChoice(from); };
  if (seenRefresh !== refreshCount) { setSeenRefresh(refreshCount); startOver(); }
  if (!active && shown) setShown(null);

  // `now` stands still while the page is hidden, so nothing reloads unseen.
  const due = active && first?.source.timed && shown?.key === first.key && nextWidgetReload(shown.at, now) <= now;
  const retryDue = active && first && !shown && now - failed[first.key] > 5 * 60_000;
  if (due) setRound(round + 1);
  if (retryDue) startOver();

  // A picture from the same source stays when its reload fails. Otherwise the next source takes over.
  const wanting = shown?.choice !== choice;
  if (first && failed[first.key] && wanting && second) setChoice(choice + 1);

  const loading = Boolean(active && first && shown?.key !== first.key && !failed[first.key]);
  const racing = Boolean(loading && wanting && second);
  const slow = racing && isSlow(first.source.sourceId);
  const helping = racing && late === first.key && shown?.key !== second.key && !failed[second.key];
  const firstKey = first?.key;
  useEffect(() => {
    if (!racing) return undefined;
    const timer = setTimeout(() => setLate(firstKey), slow ? 0 : HEAD_START_MS);
    return () => clearTimeout(timer);
  }, [racing, slow, firstKey]);
  useCountAsBusy((loading || helping) && shown?.round !== round);

  // Always in the same order: a browser loads a frame again when it changes places.
  const frames = [active && shown, loading && first, helping && second].filter(Boolean)
    .sort((a, b) => a.round - b.round || a.choice - b.choice);
  const giveUp = Boolean(first && failed[first.key] && !shown);

  const onReady = (frame, at) => {
    if (frame.key !== first.key && !(helping && frame.key === second.key)) return;
    noteWidget(frame.source, { okAt: at, drawn: frame.source.proof });
    if (frame.source.proof) noteSlow(frame.source.sourceId, false);
    setShown({ ...frame, at });
  };
  const onFail = (frame, at) => {
    if (frame.key === shown?.key) return;
    noteWidget(frame.source, { failedAt: at });
    if (frame.source.proof) noteSlow(frame.source.sourceId, true);
    setFailed(old => ({ ...old, [frame.key]: at }));
  };
  const tryNext = () => { const next = ((shown?.choice ?? choice) + 1) % sources.length; setHome(next); startOver(next); };

  // The box keeps the height of the picture that is expected to stay.
  const place = (racing ? (slow ? second : first) : shown ?? first)?.source;
  const from = shown?.source ?? first?.source;
  const size = place && { '--ms-phone': place.phone + 'px', '--ms-desktop': place.desktop + 'px', height: heights[place.src] };
  const missing = shown && shown.choice > home ? sources[home].label : null;
  const heading = from?.title ?? title, remark = from?.note === undefined ? note : from.note;
  return <section className="ms-box ms-widget" aria-label={heading}>
    <h2>{heading}</h2>
    <div ref={holder} className="ms-frames" style={size} data-empty={!frames.length || undefined}>
      {frames.map(frame => <Frame key={frame.key} frameKey={frame.key} source={frame.source} title={title}
        waiting={frame.key !== shown?.key} replaces={Boolean(shown)} onReady={at => onReady(frame, at)} onFail={at => onFail(frame, at)}
        onHeight={height => setHeights(old => ({ ...old, [frame.source.src]: height }))} />)}
      {(loading || helping) && !shown && <p className="ms-wait">Loading from {helping ? second.source.label : first.source.label}</p>}
      {giveUp && <p className="ms-wait">{first.source.label} did not answer.</p>}
    </div>
    <footer className="ms-foot">
      {from && <span>From <a href={from.href} target="_blank" rel="noreferrer">{from.label}</a>
        {missing && (racing ? `, ${missing} is still loading` : `, because ${missing} did not answer`)}
        {shown && failed[firstKey] > shown.at && `, loaded ${formatClock(shown.at)}`}</span>}
      <button type="button" onClick={() => startOver()} disabled={!active || loading}>Reload</button>
      {sources.length > 1 && <button type="button" onClick={tryNext}>Try another source</button>}
      {links.map(([label, href]) => <a key={href} href={href} target="_blank" rel="noreferrer">{label}</a>)}
    </footer>
    {remark && <p className="ms-note">{remark}</p>}
  </section>;
}
