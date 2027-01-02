import { isCalendarDateKey } from '../utils/dateKey.js';

// Planner export and import. A file carries everything. A share link carries
// the plan after the "#", which browsers do not send to the web server.
// Both are untrusted input when read back.
export const PLANNER_TRANSFER_FORMAT = 'newsnweather-planner';
export const PLANNER_TRANSFER_VERSION = 1;
export const PLANNER_LINK_MAX_CHARS = 8000;
const LINK_PARAM = 'import';
export const MAX_ITEMS = 2000;
const MAX_ROW_CHARS = 20_000;
const MAX_TEXT_CHARS = 12_000_000;

// Collector bookkeeping that Planner never reads. Left out of links only.
const LINK_OMIT = new Set(['lifecycle', 'decisionTrace', 'locationDecisionTrace', 'classificationBreakdown', 'actionabilityScore',
  'localityScore', 'observedAt', 'firstVisibleAt', 'contentClass', 'expirySource', 'plannerEligible', 'displayEligible', 'suppressionReason']);
const TEXT_FIELDS = ['title', 'description', 'summary', 'category', 'type', 'source', 'icon', 'note', 'venue', 'city', 'location',
  'locationCanonical', 'plannerTime', 'plannerPlace', 'plannerDoneAt', 'planUpdatedAt', 'id', 'savedPlanId', 'hiddenKey', 'canonicalId', 'occurrenceKey'];

export function countPlanItems(plan) {
  return Object.values(plan || {}).reduce((sum, rows) => sum + (Array.isArray(rows) ? rows.length : 0), 0);
}

export function buildPlannerTransfer(plan, dismissed = [], now = Date.now()) {
  return {
    format: PLANNER_TRANSFER_FORMAT,
    version: PLANNER_TRANSFER_VERSION,
    exportedAt: new Date(now).toISOString(),
    plan,
    dismissed: [...dismissed],
  };
}

export function plannerTransferFilename(now = new Date()) {
  const pad = value => String(value).padStart(2, '0');
  return `newsnweather_plan_${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}.json`;
}

function isWebLink(value) {
  try { return ['https:', 'http:'].includes(new URL(value).protocol); } catch { return false; }
}

function isLinkField(key) { return /(link|url|href)s?$/i.test(key); }

const UNSAFE_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
// Applies at every depth: only web links survive, and no prototype keys.
function cleanValue(value, key = '') {
  if (Array.isArray(value)) return value.map(entry => cleanValue(entry, key)).filter(entry => entry !== undefined);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).filter(([name]) => !UNSAFE_KEYS.has(name))
      .map(([name, entry]) => [name, cleanValue(entry, name)]).filter(([, entry]) => entry !== undefined));
  }
  if (isLinkField(key) && value !== null && !(typeof value === 'string' && isWebLink(value))) return undefined;
  return value;
}

export const isPlanDay = date => date === 'undated' || isCalendarDateKey(date);
/** The row as it may leave or enter this browser, or null when it cannot be carried. */
export function cleanPlanRow(row) {
  if (!row || typeof row !== 'object' || Array.isArray(row)) return null;
  const clean = cleanValue(row);
  for (const key of TEXT_FIELDS) {
    if (clean[key] == null || typeof clean[key] === 'string') continue;
    if (typeof clean[key] === 'number') clean[key] = String(clean[key]);
    else delete clean[key];
  }
  if (!String(clean.title || '').trim()) return null;
  return JSON.stringify(clean).length > MAX_ROW_CHARS ? null : clean;
}

export function parsePlannerTransfer(text) {
  const fail = error => ({ ok: false, error });
  if (typeof text !== 'string' || !text.trim()) return fail('The file is empty.');
  if (text.length > MAX_TEXT_CHARS) return fail('This file is too large to be a plan.');
  let data;
  try { data = JSON.parse(text); } catch { return fail('This is not a plan file. Choose a file made with "Save plan file".'); }
  if (data?.format !== PLANNER_TRANSFER_FORMAT) return fail('This is not a plan file. Choose a file made with "Save plan file".');
  if (!Number.isInteger(data.version) || data.version < 1) return fail('This plan file is damaged.');
  if (data.version > PLANNER_TRANSFER_VERSION) return fail('This plan was made by a newer version of the app. Reload the app here, then try again.');
  if (!data.plan || typeof data.plan !== 'object' || Array.isArray(data.plan)) return fail('This plan file is damaged.');
  const plan = {};
  let rejected = 0, total = 0;
  for (const [date, rows] of Object.entries(data.plan)) {
    if (!Array.isArray(rows)) { rejected += 1; continue; }
    if (!isPlanDay(date)) { rejected += rows.length; continue; }
    for (const row of rows) {
      total += 1;
      if (total > MAX_ITEMS) return fail(`This plan has more than ${MAX_ITEMS} items.`);
      const clean = cleanPlanRow(row);
      if (clean) (plan[date] ||= []).push(clean);
      else rejected += 1;
    }
  }
  const dismissed = Array.isArray(data.dismissed)
    ? data.dismissed.filter(id => typeof id === 'string' && id && id.length <= 2000).slice(0, 5000) : [];
  return { ok: true, plan, dismissed, rejected, exportedAt: typeof data.exportedAt === 'string' ? data.exportedAt : null };
}

function toBase64Url(bytes) {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function fromBase64Url(value) {
  const binary = atob(value.replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(binary, char => char.charCodeAt(0));
}
async function pipe(bytes, transform, limit = Infinity) {
  const reader = new Blob([bytes]).stream().pipeThrough(transform).getReader();
  const chunks = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    // A small link can expand enormously. Stop reading at the limit.
    if (size > limit) { await reader.cancel(); throw Error('too large'); }
    chunks.push(value);
  }
  const out = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { out.set(chunk, offset); offset += chunk.length; }
  return out;
}

function linkRow(row) {
  return Object.fromEntries(Object.entries(row).filter(([key, value]) => !LINK_OMIT.has(key) && value !== null
    && !(key === 'sourceUrl' && value === row.url)));
}

// "z" is deflated, "j" is plain JSON for browsers without CompressionStream.
export async function encodePlannerLink(plan, baseUrl) {
  const slim = Object.fromEntries(Object.entries(plan).map(([date, rows]) => [date, rows.map(linkRow)]));
  const bytes = new TextEncoder().encode(JSON.stringify({ format: PLANNER_TRANSFER_FORMAT, version: PLANNER_TRANSFER_VERSION, plan: slim }));
  const payload = typeof CompressionStream === 'function'
    ? `z${toBase64Url(await pipe(bytes, new CompressionStream('deflate-raw')))}` : `j${toBase64Url(bytes)}`;
  const url = `${baseUrl}#/my-planner?${LINK_PARAM}=${payload}`;
  if (url.length > PLANNER_LINK_MAX_CHARS) return { ok: false, reason: 'too-large', error: 'This plan is too large for a link. Save the plan file instead.' };
  return { ok: true, url };
}

export function readPlannerLinkPayload(hash) {
  const query = String(hash || '').split('?')[1];
  return query ? new URLSearchParams(query).get(LINK_PARAM) || null : null;
}

export async function decodePlannerLink(payload) {
  const fail = { ok: false, error: 'This share link is incomplete or damaged. Ask for the link again, or use a plan file.' };
  try {
    const bytes = fromBase64Url(payload.slice(1));
    if (payload[0] === 'j') return parsePlannerTransfer(new TextDecoder().decode(bytes));
    if (payload[0] !== 'z') return fail;
    if (typeof DecompressionStream !== 'function') return { ok: false, error: 'This browser cannot open share links. Use a plan file instead.' };
    return parsePlannerTransfer(new TextDecoder().decode(await pipe(bytes, new DecompressionStream('deflate-raw'), MAX_TEXT_CHARS)));
  } catch { return fail; }
}
