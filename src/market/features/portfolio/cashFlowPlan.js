const MONTHS = 12;
const MAX_AMOUNT_PAISE = 9_000_000_000_000;
const MAX_INPUT_LENGTH = 16;
const MAX_SAVED_MONTHS = 101 * 12;
export const CASH_PLAN_STORAGE_KEY = 'newsapp.market-cash-plan.v1';

export function cashPlanMonths(startMonth) {
  if (!/^(?:20\d{2})-(?:0[1-9]|1[0-2])$/.test(startMonth)) return [];
  const [year, month] = startMonth.split('-').map(Number);
  return Array.from({ length: MONTHS }, (_, offset) => {
    const index = month - 1 + offset;
    return `${year + Math.floor(index / 12)}-${String(index % 12 + 1).padStart(2, '0')}`;
  });
}

export function parseCashAmount(input, allowNegative = false) {
  if (typeof input !== 'string' || input.length > MAX_INPUT_LENGTH) return { kind: 'invalid' };
  const text = input.trim();
  if (text === '') return { kind: 'blank' };
  const match = /^(-?)(\d+)(?:\.(\d{1,2}))?$/.exec(text);
  if (!match || (!allowNegative && match[1])) return { kind: 'invalid' };
  const minor = Number(match[2]) * 100 + Number((match[3] ?? '').padEnd(2, '0'));
  if (!Number.isSafeInteger(minor) || minor > MAX_AMOUNT_PAISE) return { kind: 'invalid' };
  return { kind: 'amount', minor: match[1] ? -minor : minor };
}

export function createCashPlan(startMonth) {
  return { version: 1, startMonth, openingCash: '', entries: {} };
}

export function decodeCashPlan(raw) {
  try {
    if (typeof raw !== 'string' || raw.length > 131072) return null;
    const value = JSON.parse(raw);
    if (!value || value.version !== 1 || !cashPlanMonths(value.startMonth).length ||
      typeof value.openingCash !== 'string' || value.openingCash.length > MAX_INPUT_LENGTH ||
      !value.entries || typeof value.entries !== 'object' || Array.isArray(value.entries)) return null;
    const entries = Object.entries(value.entries);
    if (entries.length > MAX_SAVED_MONTHS || entries.some(([month, item]) =>
      !/^(?:20\d{2}|2100)-(?:0[1-9]|1[0-2])$/.test(month) ||
      !item || typeof item.income !== 'string' || typeof item.expenses !== 'string' ||
      item.income.length > MAX_INPUT_LENGTH || item.expenses.length > MAX_INPUT_LENGTH)) return null;
    const datedOpening = value.openingByMonth;
    if (datedOpening != null && (typeof datedOpening !== 'object' || Array.isArray(datedOpening))) return null;
    const openings = Object.entries(datedOpening ?? {});
    if (openings.length > MAX_SAVED_MONTHS || openings.some(([month, amount]) =>
      !cashPlanMonths(month).length || typeof amount !== 'string' || amount.length > MAX_INPUT_LENGTH)) return null;
    return { ...createCashPlan(value.startMonth), openingCash: value.openingCash,
      ...(openings.length ? { openingByMonth: Object.fromEntries(openings) } : {}),
      entries: Object.fromEntries(entries.map(([month, { income, expenses }]) => [month, { income, expenses }])) };
  } catch {
    return null;
  }
}

export function projectCashPlan(plan) {
  const opening = parseCashAmount(plan.openingCash, true);
  let running = opening.kind === 'amount' ? opening.minor : null;
  let firstShortfall = null;
  let firstUnknown = null;
  let knownMonths = 0;
  const rows = cashPlanMonths(plan.startMonth).map(month => {
    const entry = plan.entries[month];
    const income = parseCashAmount(entry?.income ?? '');
    const expenses = parseCashAmount(entry?.expenses ?? '');
    const net = income.kind === 'amount' && expenses.kind === 'amount' ? income.minor - expenses.minor : null;
    if (net !== null) knownMonths++;
    // A later complete month cannot repair an earlier unknown balance.
    running = running === null || net === null ? null : running + net;
    if (running === null && firstUnknown === null) firstUnknown = { month, cause: opening.kind !== 'amount' ? 'opening' : 'month' };
    if (running !== null && running < 0 && firstShortfall === null) firstShortfall = month;
    return { month, income, expenses, net, closing: running };
  });
  return { opening, rows, ending: rows.at(-1)?.closing ?? null, firstShortfall, firstUnknown, knownMonths };
}

export function changeCashPlanStart(plan, startMonth) {
  if (!cashPlanMonths(startMonth).length || startMonth === plan.startMonth) return plan;
  // Stash the old opening balance on its own date. Returning to that month
  // restores it; another month remains unknown unless the user entered it.
  const openings = { ...plan.openingByMonth };
  if (plan.openingCash !== '') openings[plan.startMonth] = plan.openingCash;
  else delete openings[plan.startMonth];
  const openingCash = openings[startMonth] ?? '';
  delete openings[startMonth];
  const { version, entries } = plan;
  return { version, startMonth, openingCash, entries,
    ...(Object.keys(openings).length ? { openingByMonth: openings } : {}) };
}
