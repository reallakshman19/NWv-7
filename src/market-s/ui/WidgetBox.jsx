import React, { useEffect, useRef, useState } from 'react';
import { useEmbedFrameLifecycle } from '../../market/services/useEmbedFrameLifecycle.js';
import { nextWidgetReload } from '../refresh/nseClock.js';
import { useMarketS } from './context.js';
import { formatClock } from './format.js';
import { isSlow, noteSlow, noteWidget, useCountAsBusy, useOnline, useOnPage, useWidgetSlot, useWidgetsAllowed } from './widgetState.js';

const SANDBOX = 'allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox';
/** Boxes without a "drawn" message get this long before they replace the picture on screen. */
const SETTLE_MS = 1_500;
/** The first source gets this long alone. Then the second one starts beside it. */
const HEAD_START_MS = 3_000;
/** A provider that needs longer than this counts as slow. Its next box starts together with the second source. */
const SLOW_MS = 12_000;
/** A box may take this long to open. A phone on a weak line can need more than 12 seconds, and late figures beat none. */
const PATIENCE_MS = 45_000;
/** Pauses before a box that never reached its provider opens again, for example while a phone's line wakes up. */
const RETRY_MS = [1_500, 4_000, 10_000];
/** An open box waits this long at most for the answer below. */
const ANSWER_MS = 3_000;

/** Whether the provider can be reached at all. A browser reports a box as loaded also when it shows an error page. */
const reach = (src, signal) => fetch(src.split('#')[0], { mode: 'no-cors', credentials: 'omit', referrerPolicy: 'no-referrer', signal })
  .then(() => 'yes', () => 'no');

function Frame(props) {
  const [attempt, setAttempt] = useState(0);
  const [asked] = useState(() => Date.now());
  return <FrameAttempt key={attempt} {...props} frameKey={`${props.frameKey}|${attempt}`} attempt={attempt} asked={asked}
    onRetry={() => setAttempt(attempt + 1)} />;
}

function FrameAttempt({ frameKey, source, title, waiting, replaces, trusted, attempt, asked, onRetry, onReady, onFail, onHeight }) {
  const { frameRef, frameLoaded, frameVerified, frameFailed, isOffline, frameHeight, onFrameLoad, onFrameError } =
    useEmbedFrameLifecycle({ active: true, embedSrc: source.src, frameInstanceKey: frameKey, requireProof: source.proof, timeoutMs: PATIENCE_MS });
  const [answer, setAnswer] = useState(null);
  const [early, setEarly] = useState(false);
  useEffect(() => {
    const stop = new AbortController();
    reach(source.src, stop.signal).then(value => { if (!stop.signal.aborted) setAnswer(old => old ?? value); });
    return () => stop.abort();
  }, [source.src]);
  const asking = frameLoaded && !answer;
  useEffect(() => {
    if (!asking) return undefined;
    const timer = setTimeout(() => setAnswer('yes'), ANSWER_MS);
    return () => clearTimeout(timer);
  }, [asking]);
  // Not reached, or "loaded" before the provider had sent anything. The reader can say that the box is fine.
  const lost = frameLoaded && !frameVerified && !trusted && attempt < RETRY_MS.length
    && (answer === 'no' || (answer === 'yes' && early && !source.proof && attempt === 0));
  // Still not reached after the last attempt: a blocker, the network, or a provider that is down.
  const unreached = frameLoaded && !frameVerified && !trusted && answer === 'no' && attempt >= RETRY_MS.length;
  const ready = source.proof ? frameVerified : frameLoaded && !lost && !unreached && Boolean(answer);
  const calls = useRef(null);
  useEffect(() => { calls.current = { onReady, onFail, onHeight, onRetry }; });
  useEffect(() => {
    if (!lost || isOffline) return undefined;
    const timer = setTimeout(() => calls.current.onRetry(), answer === 'no' ? RETRY_MS[attempt] : 0);
    return () => clearTimeout(timer);
  }, [lost, isOffline, answer, attempt]);
  useEffect(() => {
    if (!ready || isOffline) return undefined;
    const took = Date.now() - asked;
    const timer = setTimeout(() => calls.current.onReady(Date.now(), took), source.proof || !replaces ? 0 : SETTLE_MS);
    return () => clearTimeout(timer);
  }, [ready, isOffline, source.proof, replaces, asked]);
  // It opened but does not say that it drew: refused, or empty.
  const silent = source.proof && frameLoaded && !frameVerified && !lost && !unreached && !isOffline;
  useEffect(() => {
    if (!silent) return undefined;
    const timer = setTimeout(() => calls.current.onFail(Date.now()), SLOW_MS);
    return () => clearTimeout(timer);
  }, [silent]);
  useEffect(() => { if (frameFailed) calls.current.onFail(Date.now()); }, [frameFailed]);
  useEffect(() => { if (unreached && !isOffline) calls.current.onFail(Date.now()); }, [unreached, isOffline]);
  useEffect(() => { if (frameHeight) calls.current.onHeight(frameHeight); }, [frameHeight]);
  return <iframe ref={frameRef} className="ms-frame" data-waiting={waiting || undefined} data-light={source.light || undefined}
    title={`${title}, from ${source.label}`} src={source.src} sandbox={SANDBOX} referrerPolicy="no-referrer"
    aria-hidden={waiting || undefined} tabIndex={waiting ? -1 : undefined} onLoad={() => { if (!answer) setEarly(true); onFrameLoad(); }} onError={onFrameError} />;
}

/**
 * A provider's own box. It loads when it comes near the screen and keeps the
 * old picture until the new one has drawn. When the first source is slow, the
 * next one loads beside it and is shown meanwhile. The first source still takes
 * over when it draws.
 * A source with its own `title` or `note` replaces the ones of the box while it is shown.
 * A source with `lastResort` shows something else, so it starts only after the one before it has failed.
 * `spare` is what our own page can say when the first source fails: figures it reads itself, or a way to them.
 * Give it a `key` that changes with its subject, for example the stock symbol.
 */
export function WidgetBox({ title, sources, links = [], note = null, controls = null, spare = null }) {
  const { now, refreshCount } = useMarketS();
  const holder = useRef(null);
  const inSlot = useWidgetSlot(holder);
  const allowed = useWidgetsAllowed(), online = useOnline();
  const active = allowed && inSlot;
  const [trusted, setTrusted] = useState(false);
  useOnPage(sources);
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

  const loading = Boolean(active && online && first && shown?.key !== first.key && !failed[first.key]);
  const racing = Boolean(loading && wanting && second && !second.source.lastResort);
  const slow = racing && isSlow(first.source.sourceId);
  const waitedLong = loading && late === first.key;
  const helping = racing && waitedLong && shown?.key !== second.key && !failed[second.key];
  const firstKey = first?.key;
  useEffect(() => {
    if (!loading) return undefined;
    const timer = setTimeout(() => setLate(firstKey), slow ? 0 : HEAD_START_MS);
    return () => clearTimeout(timer);
  }, [loading, slow, firstKey]);
  const firstId = first?.source.sourceId;
  useEffect(() => {
    if (!racing) return undefined;
    const timer = setTimeout(() => noteSlow(firstId, true), SLOW_MS);
    return () => clearTimeout(timer);
  }, [racing, firstKey, firstId]);
  useCountAsBusy((loading || helping) && shown?.round !== round);

  // Always in the same order: a browser loads a frame again when it changes places.
  const frames = [active && shown, loading && first, helping && second].filter(Boolean)
    .sort((a, b) => a.round - b.round || a.choice - b.choice);
  const giveUp = Boolean(active && first && failed[first.key] && !shown);

  const onReady = (frame, at, took) => {
    if (frame.key !== first.key && !(helping && frame.key === second.key)) return;
    noteWidget(frame.source, { okAt: at, took, drawn: frame.source.proof });
    if (took < SLOW_MS) noteSlow(frame.source.sourceId, false);
    setShown({ ...frame, at });
  };
  const onFail = (frame, at) => {
    if (frame.key === shown?.key) return;
    noteWidget(frame.source, { failedAt: at });
    noteSlow(frame.source.sourceId, true);
    setFailed(old => ({ ...old, [frame.key]: at }));
  };
  const tryNext = () => { const next = ((shown?.choice ?? choice) + 1) % sources.length; setHome(next); startOver(next); };

  // The box keeps the height of the picture that is expected to stay.
  const place = (racing ? (slow ? second : first) : shown ?? first)?.source;
  const from = shown?.source ?? first?.source;
  const size = place && { '--ms-phone': place.phone + 'px', '--ms-desktop': place.desktop + 'px', height: heights[place.src] };
  const missing = shown && shown.choice > home ? sources[home].label : null;
  const asleep = allowed && !online && !shown, small = giveUp || asleep || !allowed;
  const useSpare = spare && (small || (missing && !racing));
  const names = [...new Set(sources.map(source => source.label))].join(' and ');
  const waiting = `${waitedLong && !helping ? 'Still loading' : 'Loading'} from ${helping ? second.source.label : first?.source.label}`;
  const heading = (small ? null : from?.title) ?? title, remark = from?.note === undefined ? note : from.note;
  return <section className="ms-box ms-widget" aria-label={heading}>
    <h2>{heading}</h2>
    {!small && controls}
    <div ref={holder} className="ms-frames" style={small ? undefined : size} data-empty={!frames.length || undefined} data-gone={small || undefined}>
      {frames.map(frame => <Frame key={frame.key} frameKey={frame.key} source={frame.source} title={title} trusted={trusted}
        waiting={frame.key !== shown?.key} replaces={Boolean(shown)} onReady={(at, took) => onReady(frame, at, took)} onFail={at => onFail(frame, at)}
        onHeight={height => setHeights(old => ({ ...old, [frame.source.src]: height }))} />)}
      {(loading || helping) && !shown && <p className="ms-wait">{waiting}</p>}
      {asleep && <p>This box opens once you are online again.</p>}
      {!allowed && <p>Provider boxes are switched off in Status.</p>}
      {giveUp && <p>{names} did not answer. This box tries again every 5 minutes.</p>}
      {giveUp && !first.source.proof && <button type="button" onClick={() => { setTrusted(true); startOver(); }}>Show the box anyway</button>}
    </div>
    {useSpare && <div className="ms-spare">{spare}</div>}
    <footer className="ms-foot">
      {from && !small && <span>From <a href={from.href} target="_blank" rel="noreferrer">{from.label}</a>
        {missing && (racing ? `, ${missing} is still loading` : `, because ${missing} did not answer`)}
        {shown && failed[firstKey] > shown.at && `, loaded ${formatClock(shown.at)}`}</span>}
      <button type="button" onClick={() => startOver()} disabled={!active || (loading && !waitedLong)}>Reload</button>
      {sources.length > 1 && !small && <button type="button" onClick={tryNext}>Try another source</button>}
      {links.map(([label, href]) => <a key={href} href={href} target="_blank" rel="noreferrer">{label}</a>)}
    </footer>
    {remark && !small && <p className="ms-note">{remark}</p>}
  </section>;
}
