/**
 * NewsnWeather Market Desk R2.1 - WP-05 MFapi Transport Client & Source Receipts
 * Direct-from-browser on-demand HTTP client for MFapi.
 *
 * Rules:
 * 1. Strictly validates host against MARKET_SOURCE_HOSTS['mfapi'] (api.mfapi.in, www.mfapi.in).
 * 2. Strict scheme identity verification: meta.scheme_code MUST match requested code.
 * 3. Immutable WP-00 source receipt generation with original providerAsOf clock.
 * 4. HTTP 429 defensive cooldown management (respects Retry-After or 15m default).
 * 5. Rejects future-dated or non-positive NAV observations fail-closed.
 */

import { acquireQualifiedReference, projectReferenceObservation } from '../../services/referenceAcquisition.js';
import { canonicalFundCode } from '../../contracts/instrumentIdentity.js';
import { isAllowedMarketSourceUrl } from '../../registry/sourceRegistry.js';
import { createSourceReceipt } from '../../contracts/sourceReceipt.js';
import { boundedMarketJson } from '../../../services/marketJsonRequest.js';
import { navSeriesQuality } from '../history/historyQuality.js';
import { fundNavDateWindow, normalizeDateToIso, sanitizeAndSortNavHistory } from './fundMath.js';

export const MFAPI_SOURCE_ID = 'mfapi';
export const DEFAULT_COOLDOWN_MS = 15 * 60 * 1000; // 15 minutes local fallback
export const MAX_HISTORY_OBSERVATIONS = 4000;
const EARLIEST_SUPPORTED_NAV_DATE = '1950-01-01';
const NAV_ATTEMPT_MS = 3500;
const NAV_RESPONSE_MAX_BYTES = 128 * 1024;
const SEARCH_ATTEMPT_MS = 8000;
const SEARCH_RESPONSE_MAX_BYTES = 128 * 1024;

class FundClient {
  constructor() {
    this.cooldownUntil = 0;
  }

  isCoolingDown(now = Date.now()) {
    return now < this.cooldownUntil;
  }

  getCooldownRemainingSeconds(now = Date.now()) {
    return Math.max(0, Math.ceil((this.cooldownUntil - now) / 1000));
  }

  setCooldown(retryAfterSeconds = null, now = Date.now()) {
    const duration = (Number.isFinite(retryAfterSeconds) && retryAfterSeconds > 0)
      ? retryAfterSeconds * 1000
      : DEFAULT_COOLDOWN_MS;
    this.cooldownUntil = now + duration;
  }

  clearCooldown() {
    this.cooldownUntil = 0;
  }

  withCooldownFetch(fetchImpl = fetch, now = Date.now()) {
    return async (requestUrl, options) => {
      const response = await fetchImpl(requestUrl, options);
      if (response?.status === 429) {
        this.setCooldown(Number(response.headers?.get?.('Retry-After')) || null, now);
      }
      return response;
    };
  }

  /**
   * Search Indian mutual fund schemes by name or fund house.
   * Uses boundedMarketJson so slow or stalled responses fail cleanly at deadline.
   * @param {string} query 
   * @param {{ signal?: AbortSignal, fetchImpl?: typeof fetch, timeoutMs?: number }} options 
   * @returns {Promise<Array<{ schemeCode: string, schemeName: string }>>}
   */
  async searchFunds(query, { signal, fetchImpl = fetch, timeoutMs = SEARCH_ATTEMPT_MS } = {}) {
    if (this.isCoolingDown()) {
      const err = new Error(`NAV provider cooldown active for ${this.getCooldownRemainingSeconds()}s.`);
      err.status = 429;
      err.isLocalCooldown = true;
      throw err;
    }
    const cleaned = String(query || '').trim().replace(/\s+/g, ' ').slice(0, 120);
    if (cleaned.length < 3) {
      throw new Error('Enter at least three characters to search funds');
    }

    const url = `https://api.mfapi.in/mf/search?q=${encodeURIComponent(cleaned)}`;
    if (!isAllowedMarketSourceUrl(MFAPI_SOURCE_ID, url)) {
      throw new Error('Disallowed source URL host for MFapi search');
    }

    let data;
    try {
      data = await boundedMarketJson(url, {
        signal,
        timeoutMs,
        maxBytes: SEARCH_RESPONSE_MAX_BYTES,
        fetchImpl: this.withCooldownFetch(fetchImpl),
      });
    } catch (error) {
      if (error?.status === 429) {
        const err = new Error('NAV provider rate-limited requests. Retry later.');
        err.status = 429;
        throw err;
      }
      if (error?.name === 'TimeoutError') {
        const err = new Error('MFapi search timed out. Use the instant directory below or retry.');
        err.name = 'TimeoutError';
        throw err;
      }
      if (Number.isInteger(error?.status)) {
        const err = new Error(`Fund search transport failure (HTTP ${error.status})`);
        err.status = error.status;
        throw err;
      }
      throw error;
    }

    if (!Array.isArray(data)) {
      throw new Error('Malformed search response from MFapi');
    }

    const validRows = [];
    for (const row of data) {
      const code = canonicalFundCode(row?.schemeCode);
      const name = typeof row?.schemeName === 'string' ? row.schemeName.trim() : '';
      if (code && name) {
        validRows.push({ schemeCode: code, schemeName: name });
      }
      if (validRows.length >= 20) break;
    }

    return validRows;
  }

  /**
   * Fetches latest NAV for a scheme code and builds an immutable source receipt.
   * Enforces strict scheme identity check: meta.scheme_code must equal requested code.
   *
   * @param {string} code 
   * @param {{ signal?: AbortSignal, fetchImpl?: typeof fetch, now?: number, notBefore?: string }} options
   * @returns {Promise<object>}
   */
  async fetchLatestNav(code, { signal, fetchImpl = fetch, now = Date.now(), notBefore } = {}) {
    const canonical = canonicalFundCode(code);
    if (!canonical) throw new Error(`Invalid fund scheme code format: ${code}`);
    const request = {
      sourceId:MFAPI_SOURCE_ID, action:'BROWSER_FETCH', kind:'NAV',
      instrument:{instrumentId:'FUND:' + canonical,type:'FUND',currency:'INR',displayName:'Scheme ' + canonical},
      url:'https://api.mfapi.in/mf/' + canonical + '/latest'
    };
    return acquireQualifiedReference(request, deadline => this.acquireLatestNav(canonical, {
      signal: deadline, fetchImpl, now, notBefore
    }), {
      signal, project:item => projectReferenceObservation(request,item,item.nav)
    });
  }

  async acquireLatestNav(code, { signal, fetchImpl = fetch, now = Date.now(), notBefore } = {}) {
    const canonicalCode = canonicalFundCode(code);
    if (!canonicalCode) {
      throw new Error(`Invalid fund scheme code format: ${code}`);
    }

    if (this.isCoolingDown(now)) {
      const remaining = this.getCooldownRemainingSeconds(now);
      const err = new Error(`NAV provider rate-limited requests. Cooldown active for ${remaining}s.`);
      err.status = 429;
      err.isLocalCooldown = true;
      throw err;
    }

    const schemeUrl = `https://api.mfapi.in/mf/${canonicalCode}`;
    const options = { signal, fetchImpl, now, notBefore };
    try {
      const primary = await this.fetchNavAttempt(schemeUrl + '/latest', canonicalCode, options);
      return { ...primary, deliveryTier: 1 };
    } catch (error) {
      // The bounded history endpoint can recover an exact scheme when /latest
      // is slow, unavailable, or returns an invalid or superseded observation.
      if (signal?.aborted || error?.name === 'AbortError' ||
          (error?.status >= 400 && error.status < 500 && error.status !== 408)) throw error;
    }

    const { windowStart, windowEnd } = fundNavDateWindow(now);
    const secondary = await this.fetchNavAttempt(schemeUrl + '?startDate=' + windowStart + '&endDate=' + windowEnd,
      canonicalCode, { ...options, windowStart, windowEnd });
    return { ...secondary, deliveryTier: 2 };
  }

  async fetchNavAttempt(url, canonicalCode, { signal, fetchImpl, now, notBefore, windowStart, windowEnd }) {
    if (!isAllowedMarketSourceUrl(MFAPI_SOURCE_ID, url)) {
      throw new Error(`Disallowed source URL host for scheme ${canonicalCode}`);
    }

    const payload = await boundedMarketJson(url, {
      signal, timeoutMs: NAV_ATTEMPT_MS, maxBytes: NAV_RESPONSE_MAX_BYTES,
      fetchImpl: this.withCooldownFetch(fetchImpl, now),
    });
    if (payload?.status !== 'SUCCESS' || !payload?.meta) {
      throw new Error(`MFapi returned unsuccessful payload status for scheme ${canonicalCode}`);
    }

    // STRICT IDENTITY VERIFICATION (P0-01)
    const returnedMetaCode = canonicalFundCode(payload.meta.scheme_code);
    if (returnedMetaCode !== canonicalCode) {
      throw new Error(
        `SCHEME_CODE_MISMATCH: Requested scheme code ${canonicalCode} but provider returned ${returnedMetaCode}`
      );
    }

    if (!Array.isArray(payload.data) || payload.data.length > (windowStart ? 30 : 1)) {
      throw new Error('MFapi returned an unbounded NAV response');
    }
    let row = payload.data[0];
    if (windowStart) {
      const datedRows = payload.data.map(entry => ({
        entry, date: normalizeDateToIso(entry?.date)
      }));
      if (datedRows.some(entry => !entry.date || entry.date < windowStart || entry.date > windowEnd)) {
        throw new Error('MFapi returned NAV observations outside the requested window');
      }
      row = datedRows.sort((a, b) => b.date.localeCompare(a.date))[0]?.entry;
    }
    if (!row) {
      throw new Error(`No NAV data row returned for scheme ${canonicalCode}`);
    }

    const nav = typeof row.nav === 'number' || typeof row.nav === 'string' ? Number(row.nav) : NaN;
    if (!Number.isFinite(nav) || nav <= 0) {
      throw new Error(`Invalid or non-positive NAV value (${row.nav}) for scheme ${canonicalCode}`);
    }

    const isoDate = normalizeDateToIso(row.date);
    if (!isoDate) {
      throw new Error(`Invalid calendar date format (${row.date}) for scheme ${canonicalCode}`);
    }
    if (notBefore && isoDate < notBefore) {
      throw new Error('MFapi returned an older NAV observation');
    }

    const { windowEnd: istToday } = fundNavDateWindow(now);
    if (isoDate > istToday) {
      throw new Error(`NAV source date is in the future (${isoDate}) for scheme ${canonicalCode}`);
    }

    const schemeName = String(payload.meta.scheme_name || '').trim();
    if (!schemeName) {
      throw new Error(`Missing scheme name in provider metadata for ${canonicalCode}`);
    }

    // Detect plan and option
    const nameUpper = schemeName.toUpperCase();
    const plan = nameUpper.includes('DIRECT') ? 'Direct' : (nameUpper.includes('REGULAR') ? 'Regular' : 'Standard');
    const isIdcw = nameUpper.includes('IDCW') || nameUpper.includes('DIVIDEND') || nameUpper.includes('INCOME DISTRIBUTION');
    const option = isIdcw ? 'IDCW' : 'Growth';

    // Build immutable WP-00 source receipt
    const receiptOutcome = createSourceReceipt({
      sourceId: MFAPI_SOURCE_ID,
      accessMode: 'DIRECT_ON_DEMAND',
      rights: 'BROWSER_DIRECT_CONDITIONAL',
      publisher: 'MFapi',
      state: 'READY',
      validity: 'VALID',
      providerClockGranularity: 'day',
      providerAsOf: isoDate,
      requestedAt: new Date(now).toISOString(),
      checkedAt: new Date().toISOString(),
      transportStatus: 200,
      originalUrl: url,
      dataVersion: 'v1'
    });

    return {
      schemeCode: canonicalCode,
      schemeName,
      category: payload.meta.scheme_category || 'Mutual Fund',
      fundHouse: payload.meta.fund_house || '',
      schemeType: payload.meta.scheme_type || 'Open Ended Schemes',
      plan,
      option,
      isIdcw,
      nav: Math.round(nav * 10000) / 10000,
      date: isoDate,
      rawDate: row.date,
      receipt: receiptOutcome.ok ? receiptOutcome.receipt : null,
      delivery: 'provider',
      checkedAt: now
    };
  }

  /**
   * Fetches a bounded dated NAV window (default 14 days) from MFapi.
   * Uses `https://api.mfapi.in/mf/{code}?startDate=...&endDate=...`.
   *
   * @param {string} code
   * @param {{ days?: number, signal?: AbortSignal, fetchImpl?: typeof fetch, now?: number }} options
   * @returns {Promise<object>}
   */
  async fetchWindowHistory(code, { days = 14, signal, fetchImpl = fetch, now = Date.now() } = {}) {
    const canonicalCode = canonicalFundCode(code);
    if (!canonicalCode) {
      throw new Error(`Invalid fund scheme code format: ${code}`);
    }

    const range = fundNavDateWindow(now, days);
    const url = `https://api.mfapi.in/mf/${canonicalCode}?startDate=${range.windowStart}&endDate=${range.windowEnd}`;
    const request = {
      sourceId: MFAPI_SOURCE_ID, action: 'BROWSER_FETCH', kind: 'NAV',
      instrument: { instrumentId: 'FUND:' + canonicalCode, type: 'FUND', currency: 'INR', displayName: 'Scheme ' + canonicalCode },
      url,
    };
    return acquireQualifiedReference(request, deadline => this.acquireWindowHistory(
      canonicalCode, url, range, { signal: deadline, fetchImpl, now }
    ), {
      signal, project: item => projectReferenceObservation(request, item, item.nav),
    });
  }

  async acquireWindowHistory(canonicalCode, url, { windowStart, windowEnd }, { signal, fetchImpl, now }) {
    if (this.isCoolingDown(now)) {
      const remaining = this.getCooldownRemainingSeconds(now);
      const err = new Error(`NAV provider rate-limited requests. Cooldown active for ${remaining}s.`);
      err.status = 429;
      err.isLocalCooldown = true;
      throw err;
    }
    if (!isAllowedMarketSourceUrl(MFAPI_SOURCE_ID, url)) {
      throw new Error(`Disallowed source URL host for scheme ${canonicalCode}`);
    }

    const payload = await boundedMarketJson(url, {
      signal,
      timeoutMs: SEARCH_ATTEMPT_MS,
      maxBytes: NAV_RESPONSE_MAX_BYTES,
      fetchImpl: this.withCooldownFetch(fetchImpl, now),
    });
    if (payload?.status !== 'SUCCESS' || !payload?.meta) {
      throw new Error(`MFapi returned unsuccessful status for 14d window scheme ${canonicalCode}`);
    }

    const returnedMetaCode = canonicalFundCode(payload.meta.scheme_code);
    if (returnedMetaCode !== canonicalCode) {
      throw new Error(
        `SCHEME_CODE_MISMATCH: Requested scheme code ${canonicalCode} but provider returned ${returnedMetaCode}`
      );
    }

    if (!Array.isArray(payload.data) || payload.data.length === 0) {
      throw new Error(`No NAV observations returned in requested window for scheme ${canonicalCode}`);
    }
    if (payload.data.length > 35) {
      throw new Error('MFapi returned an unbounded window NAV response');
    }

    const { windowEnd: istToday } = fundNavDateWindow(now);
    const seen = new Map();
    for (const entry of payload.data) {
      const isoDate = normalizeDateToIso(entry?.date);
      const navVal = typeof entry?.nav === 'number' || typeof entry?.nav === 'string' ? Number(entry.nav) : NaN;
      if (!isoDate || isoDate < windowStart || isoDate > windowEnd || isoDate > istToday) {
        throw new Error('MFapi returned NAV observations outside the requested window');
      }
      if (!Number.isFinite(navVal) || navVal <= 0) {
        throw new Error(`Invalid or non-positive NAV value (${entry?.nav}) for scheme ${canonicalCode}`);
      }
      if (seen.has(isoDate) && seen.get(isoDate) !== navVal) {
        throw new Error('Conflicting NAV observations for ' + isoDate);
      }
      seen.set(isoDate, navVal);
    }

    const observations = sanitizeAndSortNavHistory(payload.data);
    if (observations.length === 0) {
      throw new Error(`No valid NAV observations found in requested window for scheme ${canonicalCode}`);
    }

    const schemeName = String(payload.meta.scheme_name || '').trim();
    if (!schemeName) {
      throw new Error(`Missing scheme name in provider metadata for ${canonicalCode}`);
    }

    const nameUpper = schemeName.toUpperCase();
    const plan = nameUpper.includes('DIRECT') ? 'Direct' : (nameUpper.includes('REGULAR') ? 'Regular' : 'Standard');
    const isIdcw = nameUpper.includes('IDCW') || nameUpper.includes('DIVIDEND') || nameUpper.includes('INCOME DISTRIBUTION');
    const option = isIdcw ? 'IDCW' : 'Growth';
    const latestObs = observations[observations.length - 1];

    const receiptOutcome = createSourceReceipt({
      sourceId: MFAPI_SOURCE_ID,
      accessMode: 'DIRECT_ON_DEMAND',
      rights: 'BROWSER_DIRECT_CONDITIONAL',
      publisher: 'MFapi',
      state: 'READY',
      validity: 'VALID',
      providerClockGranularity: 'day',
      providerAsOf: latestObs.date,
      requestedAt: new Date(now).toISOString(),
      checkedAt: new Date().toISOString(),
      transportStatus: 200,
      originalUrl: url,
      dataVersion: 'v1'
    });

    return {
      schemeCode: canonicalCode,
      schemeName,
      category: payload.meta.scheme_category || 'Mutual Fund',
      fundHouse: payload.meta.fund_house || '',
      schemeType: payload.meta.scheme_type || 'Open Ended Schemes',
      plan,
      option,
      isIdcw,
      observations,
      windowStart,
      windowEnd,
      latestNav: latestObs.nav,
      latestDate: latestObs.date,
      nav: latestObs.nav,
      date: latestObs.date,
      rawDate: latestObs.date,
      receipt: receiptOutcome.ok ? receiptOutcome.receipt : null,
      delivery: 'provider',
      deliveryTier: 2,
      checkedAt: now
    };
  }

  /**
   * Fetches full historical NAV series from MFapi.
   * Enforces strict scheme identity verification, parses chronological observations,
   * and caps retention at MAX_HISTORY_OBSERVATIONS (4,000 points, newest retained).
   *
   * @param {string} code 
   * @param {{ signal?: AbortSignal, fetchImpl?: typeof fetch, now?: number }} options 
   * @returns {Promise<object>}
   */
  async fetchFundHistory(code, { signal, fetchImpl = fetch, now = Date.now() } = {}) {
    const canonicalCode = canonicalFundCode(code);
    if (!canonicalCode) {
      throw new Error(`Invalid fund scheme code format: ${code}`);
    }

    if (this.isCoolingDown(now)) {
      const remaining = this.getCooldownRemainingSeconds(now);
      const err = new Error(`NAV provider rate-limited requests. Cooldown active for ${remaining}s.`);
      err.status = 429;
      err.isLocalCooldown = true;
      throw err;
    }

    const { windowEnd: today } = fundNavDateWindow(now);
    // The documented date-range endpoint also supports browser CORS for schemes
    // whose unparameterized history response omits the origin header.
    const url = `https://api.mfapi.in/mf/${canonicalCode}?startDate=${EARLIEST_SUPPORTED_NAV_DATE}&endDate=${today}`;
    if (!isAllowedMarketSourceUrl(MFAPI_SOURCE_ID, url)) {
      throw new Error(`Disallowed source URL host for scheme ${canonicalCode}`);
    }

    let payload;
    try { payload = await boundedMarketJson(url,{fetchImpl,signal,timeoutMs:15000,maxBytes:4*1024*1024}); }
    catch(error) {
      if(error.status===429)this.setCooldown(Number(error.retryAfter)||null,now);
      throw error;
    }
    if (payload?.status !== 'SUCCESS' || !payload?.meta) {
      throw new Error(`MFapi returned unsuccessful status for historical scheme ${canonicalCode}`);
    }

    // STRICT IDENTITY VERIFICATION (P0-01)
    const returnedMetaCode = canonicalFundCode(payload.meta.scheme_code);
    if (returnedMetaCode !== canonicalCode) {
      throw new Error(
        `SCHEME_CODE_MISMATCH: Requested scheme code ${canonicalCode} but provider returned ${returnedMetaCode}`
      );
    }

    const rawData = Array.isArray(payload.data) ? payload.data : [];
    if (rawData.length === 0) {
      throw new Error(`Empty historical NAV series returned for scheme ${canonicalCode}`);
    }

    // Parse and sanitize observations (chronological date ASC)
    const seen = new Map();
    for (const row of rawData) {
      const date = normalizeDateToIso(row?.date);
      const nav = Number(row?.nav);
      if (!date || !Number.isFinite(nav) || nav <= 0) continue;
      if (date > today) throw new Error('Future-dated historical NAV observation');
      if (seen.has(date) && seen.get(date) !== nav) throw new Error('Conflicting NAV observations for ' + date);
      seen.set(date, nav);
    }
    const measured=navSeriesQuality(rawData.map(row=>({date:normalizeDateToIso(row?.date),nav:Number(row?.nav)})),{today});
    if(measured.quality.invalid)throw new Error('Historical NAV response contains '+measured.quality.invalid+' invalid observations; prior history retained');
    const sorted = measured.bars.map(b=>({date:b.date,nav:Math.round(b.close*10000)/10000}));
    if (sorted.length === 0) {
      throw new Error(`No valid historical NAV observations found for scheme ${canonicalCode}`);
    }

    // Enforce 4,000-point ceiling: retain newest 4,000 points
    let observations = sorted;
    let truncated = false;
    if (observations.length > MAX_HISTORY_OBSERVATIONS) {
      observations = observations.slice(observations.length - MAX_HISTORY_OBSERVATIONS);
      truncated = true;
    }

    const schemeName = String(payload.meta.scheme_name || '').trim();
    if (!schemeName) throw new Error('Missing scheme name in historical provider metadata');
    const nameUpper = schemeName.toUpperCase();
    const plan = nameUpper.includes('DIRECT') ? 'Direct' : (nameUpper.includes('REGULAR') ? 'Regular' : 'Standard');
    const isIdcw = nameUpper.includes('IDCW') || nameUpper.includes('DIVIDEND') || nameUpper.includes('INCOME DISTRIBUTION');
    const option = isIdcw ? 'IDCW' : 'Growth';

    const latestObs = observations[observations.length - 1];
    const firstObs = observations[0];

    // Build immutable WP-00 source receipt with HISTORICAL state
    const receiptOutcome = createSourceReceipt({
      sourceId: MFAPI_SOURCE_ID,
      accessMode: 'DIRECT_ON_DEMAND',
      rights: 'BROWSER_DIRECT_CONDITIONAL',
      publisher: 'MFapi',
      state: 'HISTORICAL',
      validity: 'VALID',
      providerClockGranularity: 'day',
      providerAsOf: latestObs.date,
      requestedAt: new Date(now).toISOString(),
      checkedAt: new Date().toISOString(),
      transportStatus: 200,
      originalUrl: url,
      dataVersion: 'v1'
    });

    return {
      schemeCode: canonicalCode,
      schemeName,
      category: payload.meta.scheme_category || 'Mutual Fund',
      fundHouse: payload.meta.fund_house || '',
      schemeType: payload.meta.scheme_type || 'Open Ended Schemes',
      plan,
      option,
      isIdcw,
      observations,
      firstCachedDate: firstObs.date,
      lastCachedDate: latestObs.date,
      latestNav: latestObs.nav,
      latestDate: latestObs.date,
      quality: measured.quality,
      totalReturnedObservations: rawData.length,
      cachedObservationCount: observations.length,
      truncated,
      fullHistoryVerified: !truncated && rawData.length < MAX_HISTORY_OBSERVATIONS,
      receipt: receiptOutcome.ok ? receiptOutcome.receipt : null,
      delivery: 'provider',
      checkedAt: now
    };
  }
}

export const fundClient = new FundClient();
