import React, { useEffect, useRef, useState } from 'react';
import { boundedMarketJson } from '../../../services/marketJsonRequest.js';
import { isSourceClock } from '../../contracts/sourceReceipt.js';
import { useLiveFeedsPreference } from '../../services/liveFeedsPreference.js';

const GOLD_PRICE_URL = 'https://api.gold-api.com/price/XAU';
const POLL_MS = 30_000;
const TIMEOUT_MS = 8_000;
const MAX_RESPONSE_BYTES = 4_096;
const STALE_MS = 120_000;
const RETAIN_MS = 72 * 60 * 60 * 1000;
const priceFormat = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
const dateFormat = new Intl.DateTimeFormat('en-IN', {
  dateStyle: 'medium', timeStyle: 'medium', timeZone: 'Asia/Kolkata',
});

/** @typedef {{ price: number, collectedAt: string, collectedMs: number }} GoldQuote */
/** @typedef {{ quote: GoldQuote | null, status: 'checking' | 'current' | 'retained' | 'unavailable' }} QuoteState */

/**
 * Reads the Gold API XAU/USD indicative spot quote and its provider collection time.
 * @param {{ symbol?: unknown, currency?: unknown, price?: unknown, updatedAt?: unknown } | null} payload
 * @param {number} now Client time in milliseconds, used only to reject impossible provider times.
 * @returns {GoldQuote}
 */
function readQuote(payload, now) {
  const { symbol, currency, price, updatedAt } = payload ?? {};
  if (symbol !== 'XAU' || currency !== 'USD' || typeof price !== 'number' ||
      !Number.isFinite(price) || price <= 0 || typeof updatedAt !== 'string' ||
      !isSourceClock(updatedAt, 'instant')) {
    throw new Error('Gold API returned an invalid XAU/USD quote');
  }
  const collectedMs = Date.parse(updatedAt);
  if (collectedMs > now + POLL_MS) throw new Error('Gold API collection time is in the future');
  return { price, collectedAt: updatedAt, collectedMs };
}

/**
 * Polls a public XAU/USD quote while visible. Keeps one previous quote in memory.
 * @param {{ fallback?: React.ReactNode }} props Optional independent display when the native quote is older or unavailable.
 * @returns {React.JSX.Element}
 */
export function SpotGoldQuote({ fallback }) {
  const card = useRef(/** @type {HTMLElement | null} */ (null));
  const { liveFeedsEnabled } = useLiveFeedsPreference();
  const [state, setState] = useState(/** @type {QuoteState} */ ({ quote: null, status: 'checking' }));

  useEffect(() => {
    if (!liveFeedsEnabled) {
      setState((prev) => (prev.quote ? { quote: prev.quote, status: 'retained' } : { quote: null, status: 'unavailable' }));
      return undefined;
    }
    const lifecycle = new AbortController();
    const element = card.current;
    const supportsObserver = typeof IntersectionObserver !== 'undefined';
    let inView = !supportsObserver;
    let pending = false;
    let nextPollAt = 0;
    let timer = 0;
    /** @type {GoldQuote | null} */
    let lastGood = null;

    const schedule = () => {
      window.clearTimeout(timer);
      if (!inView || document.hidden || pending || lifecycle.signal.aborted) return;
      timer = window.setTimeout(refresh, Math.max(0, nextPollAt - Date.now()));
    };

    async function refresh() {
      if (!inView || document.hidden || pending || lifecycle.signal.aborted) return;
      pending = true;
      const startedAt = Date.now();
      nextPollAt = startedAt + POLL_MS;
      let failed = false;
      if (lastGood && startedAt - lastGood.collectedMs >= STALE_MS) {
        setState(startedAt - lastGood.collectedMs < RETAIN_MS
          ? { quote: lastGood, status: 'retained' }
          : { quote: null, status: 'checking' });
      }

      try {
        const payload = await boundedMarketJson(GOLD_PRICE_URL, {
          signal: lifecycle.signal, timeoutMs: TIMEOUT_MS, maxBytes: MAX_RESPONSE_BYTES,
        });
        const quote = readQuote(payload, Date.now());
        if (lastGood && quote.collectedMs < lastGood.collectedMs) throw new Error('Gold API returned older data');
        lastGood = quote;
      } catch (error) {
        if (error?.status === 429) nextPollAt += POLL_MS;
        failed = true;
      } finally {
        pending = false;
        if (!lifecycle.signal.aborted) {
          const age = lastGood ? Date.now() - lastGood.collectedMs : Infinity;
          if (age >= RETAIN_MS) {
            lastGood = null;
            setState({ quote: null, status: 'unavailable' });
          } else {
            setState({ quote: lastGood, status: failed || age >= STALE_MS ? 'retained' : 'current' });
          }
          schedule();
        }
      }
    }

    const observer = supportsObserver ? new IntersectionObserver(([entry]) => {
      inView = entry.isIntersecting;
      schedule();
    }) : null;
    if (element) observer?.observe(element);
    document.addEventListener('visibilitychange', schedule);
    schedule();
    return () => {
      lifecycle.abort();
      observer?.disconnect();
      document.removeEventListener('visibilitychange', schedule);
      window.clearTimeout(timer);
    };
  }, [liveFeedsEnabled]);

  const { quote, status } = state;
  const needsFallback = status === 'retained' || status === 'unavailable';
  return (
    <section ref={card} className="md3-spot-gold md3-source-observation" aria-label="Global spot gold">
      <strong>Global spot gold</strong>
      {quote && (
        <>
          <span className="md3-spot-gold-price">{priceFormat.format(quote.price)} USD/troy oz</span>
          <small>Provider collected <time dateTime={quote.collectedAt}>{dateFormat.format(quote.collectedMs)} IST</time></small>
        </>
      )}
      {status === 'checking' && <small role="status">Checking Gold API…</small>}
      {status === 'retained' && <small role="status">Last verified · Gold API</small>}
      {status === 'unavailable' && <small role="status">Gold API unavailable.</small>}
      <small>Indicative XAU/USD spot. Market session status is unverified.</small>
      <a className="md3-quote-source" href="https://gold-api.com/assets/gold" target="_blank" rel="noopener noreferrer">Gold API ↗</a>
      {needsFallback && fallback}
    </section>
  );
}
