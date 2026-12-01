/**
 * Single source of truth for dated FX reference-rate eligibility.
 * A recent retrieval/check never makes an old provider observation fresh.
 */
export const FRESHNESS_WINDOW_MS = 36 * 60 * 60 * 1000;
export const EXPIRY_WINDOW_MS = 72 * 60 * 60 * 1000;
const FUTURE_CLOCK_TOLERANCE_MS = 5 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
// ECB reference rates are usually published around 16:00 on TARGET business days.
// Allow 15 minutes for the approximate release time and delivery lag.
// https://www.ecb.europa.eu/stats/policy_and_exchange_rates/euro_reference_exchange_rates/html/index.en.html
const ECB_PUBLICATION_DEADLINE_MINUTES = 16 * 60 + 15;
const ECB_LOCAL_CLOCK = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
});
const TARGET_FIXED_HOLIDAYS = new Set(['01-01', '05-01', '12-25', '12-26']);

function parseCalendarDate(date) {
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const day = Date.parse(`${date}T00:00:00Z`);
  return Number.isFinite(day) && new Date(day).toISOString().slice(0, 10) === date ? day : null;
}

function parseObservationDate(date, now) {
  const asOf = parseCalendarDate(date);
  return asOf !== null && Number.isFinite(now) && asOf <= now + FUTURE_CLOCK_TOLERANCE_MS ? asOf : null;
}

export function evaluateFxObservation(date, now = Date.now()) {
  const asOf = parseObservationDate(date, now);
  if (asOf === null) return null;
  const ageMs = Math.max(0, now - asOf);
  if (ageMs <= FRESHNESS_WINDOW_MS) {
    return { asOf, freshness: 'FRESH', stale: false, isHistorical: false, warning: null, receiptState: 'READY' };
  }
  if (ageMs <= EXPIRY_WINDOW_MS) {
    return {
      asOf, freshness: 'DATED_WARNING', stale: true, isHistorical: false,
      warning: 'Dated reference rate (over 36 hours old)', receiptState: 'READY'
    };
  }
  return {
    asOf, freshness: 'EXPIRED', stale: true, isHistorical: true,
    warning: 'Reference rate expired for current-day conversion (over 72 hours old)',
    receiptState: 'HISTORICAL'
  };
}

/** Returns Easter Sunday on the Gregorian calendar using the Meeus/Jones/Butcher algorithm. */
function easterSunday(year) {
  const goldenNumber = year % 19;
  const century = Math.floor(year / 100);
  const centuryYear = year % 100;
  const solarCorrection = Math.floor(century / 4);
  const lunarCorrection = Math.floor((century - Math.floor((century + 8) / 25) + 1) / 3);
  const epact = (19 * goldenNumber + century - solarCorrection - lunarCorrection + 15) % 30;
  const weekdayCorrection =
    (32 + 2 * (century % 4) + 2 * Math.floor(centuryYear / 4) - epact - (centuryYear % 4)) % 7;
  const paschalCorrection = Math.floor((goldenNumber + 11 * epact + 22 * weekdayCorrection) / 451);
  const calendarPosition = epact + weekdayCorrection - 7 * paschalCorrection + 114;
  return Date.UTC(year, Math.floor(calendarPosition / 31) - 1, (calendarPosition % 31) + 1);
}

// https://www.ecb.europa.eu/ecb/contacts/working-hours/html/index.en.html
function isTargetBusinessDay(day) {
  const calendarDate = new Date(day);
  const weekday = calendarDate.getUTCDay();
  if (weekday === 0 || weekday === 6 || TARGET_FIXED_HOLIDAYS.has(calendarDate.toISOString().slice(5, 10))) {
    return false;
  }
  const easter = easterSunday(calendarDate.getUTCFullYear());
  return day !== easter - 2 * DAY_MS && day !== easter + DAY_MS;
}

/** Tests whether an ISO calendar date is a scheduled ECB publication day. */
export function isEcbFixingDay(date) {
  const day = parseCalendarDate(date);
  return day !== null && isTargetBusinessDay(day);
}

export function getEcbFixingCalendar(now = Date.now()) {
  if (!Number.isFinite(now) || !Number.isFinite(new Date(now).getTime())) return null;
  const { year, month, day, hour, minute } = Object.fromEntries(
    ECB_LOCAL_CLOCK.formatToParts(now).map(part => [part.type, part.value])
  );
  const localDate = `${year}-${month}-${day}`;
  let expected = Date.parse(`${localDate}T00:00:00Z`);
  if (Number(hour) * 60 + Number(minute) < ECB_PUBLICATION_DEADLINE_MINUTES) expected -= DAY_MS;
  while (!isTargetBusinessDay(expected)) expected -= DAY_MS;
  return { localDate, expectedDate: new Date(expected).toISOString().slice(0, 10) };
}

export function evaluateEcbFxObservation(date, now = Date.now()) {
  const asOf = parseObservationDate(date, now);
  if (asOf === null || !isTargetBusinessDay(asOf)) return null;
  const calendar = getEcbFixingCalendar(now);
  if (!calendar) return null;

  let missedExpectedFixings = 0;
  for (let expected = parseCalendarDate(calendar.expectedDate);
    expected > asOf && missedExpectedFixings < 2; expected -= DAY_MS) {
    if (isTargetBusinessDay(expected)) missedExpectedFixings += 1;
  }
  if (missedExpectedFixings === 0) {
    return {
      asOf, freshness: 'FRESH', stale: false, isHistorical: false, warning: null,
      receiptState: 'READY', missedExpectedFixings
    };
  }
  if (missedExpectedFixings === 1) {
    return {
      asOf, freshness: 'DATED_WARNING', stale: true, isHistorical: false,
      warning: 'Last verified ECB reference. One expected publication has been missed.',
      receiptState: 'READY', missedExpectedFixings
    };
  }
  return {
    asOf, freshness: 'EXPIRED', stale: true, isHistorical: true,
    warning: 'Two expected ECB publications have been missed.',
    receiptState: 'HISTORICAL', missedExpectedFixings
  };
}

export function evaluateFxRateObservation(rateData, now = Date.now()) {
  const evaluate = rateData?.referenceProvider === 'ecb' ? evaluateEcbFxObservation : evaluateFxObservation;
  return evaluate(rateData?.date, now);
}

export function canConvertFxRate(rateData, now = Date.now()) {
  const classification = evaluateFxRateObservation(rateData, now);
  return Boolean(classification && classification.freshness !== 'EXPIRED' &&
    Number.isFinite(rateData?.rate) && rateData.rate > 0);
}
