import { evaluateFxRateObservation } from './fxFreshness.js';
import { AUTOMATIC_FX_REFERENCE_PAIRS, estimateOmrInr } from './fxMath.js';

const ECB_BASES = new Set(AUTOMATIC_FX_REFERENCE_PAIRS.map(([base]) => base));

function readDirect(rates, base, now) {
  const value = rates[base + '/INR']?.value;
  if (!value || value.base !== base || value.quote !== 'INR' ||
      !Number.isFinite(value.rate) || value.rate <= 0 ||
      (ECB_BASES.has(base) && value.referenceProvider !== 'ecb')) return null;
  const classification = evaluateFxRateObservation(value, now);
  return classification ? { value, classification } : null;
}

/** Pure shared display policy. The latest transport check never changes the observation date. */
export function selectFxReference(rates = {}, base, now = Date.now()) {
  const id = base + '/INR';
  const item = rates[id];
  const direct = readDirect(rates, base, now);
  const usd = base === 'OMR' ? readDirect(rates, 'USD', now) : null;
  const peg = usd ? estimateOmrInr(usd.value, now) : null;
  const usePeg = Boolean(peg && (!direct || direct.classification.isHistorical || direct.value.date < peg.date));
  const observed = usePeg ? peg : direct?.value ?? null;
  const freshness = (usePeg ? usd.classification : direct?.classification) ?? null;
  const historical = Boolean(freshness?.isHistorical);
  const rate = historical ? null : observed;
  const checking = item?.status === 'loading';
  const error = Boolean(item?.error);
  const observedError = usePeg ? Boolean(rates['USD/INR']?.error) : error;
  const retained = Boolean(rate && (freshness?.freshness === 'DATED_WARNING' || observed.recovered || observedError));
  return {
    id, base, observed, rate, date: observed?.date ?? null, checking, error, historical, usePeg, retained,
    hasDirect: Boolean(direct),
    status: usePeg ? 'Peg estimate' : historical ? 'Historical only' : rate
      ? retained ? 'Last available' : 'Daily reference'
      : checking ? 'Checking' : 'Unavailable'
  };
}

/** Every card in a render uses the same eligibility clock. */
export function selectFxReferences(rates, bases, now = Date.now()) {
  return bases.map(base => selectFxReference(rates, base, now));
}
