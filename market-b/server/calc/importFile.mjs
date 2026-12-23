/** Reads files that hold trades: the old Market page's backups and lists, and CSV files from a broker or from here. */
import { createHash } from 'node:crypto';
import { parseMarketLists } from '../../../src/components/settings/marketLists.js';
import { parseCatalogueCsv } from '../../../src/market/features/catalog/instrumentMaster.js';
import { normalizeListingIdentity, parsePortfolioPositionKey } from '../../../src/market/features/portfolio/listingIdentity.js';
import { decodeAccountBackup, UNIFIED_FORMAT } from '../../../src/market/features/portfolio/portfolioUnifiedBackup.js';
import { dayNumber } from '../clock.mjs';
import { STATEMENT_FORMAT } from './statement.mjs';

const WORKSPACE_FORMAT = 'nw-market-workspace-backup-v1', MONTHS = 'jan feb mar apr may jun jul aug sep oct nov dec'.split(' ');
const refuse = message => { throw Object.assign(new Error(message), { status: 400 }); };
const plain = text => String(text ?? '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
/** What a column can hold, with the headings brokers use for it. The most exact ones come first. */
export const COLUMNS = Object.freeze({
  day: ['trade date', 'transaction date', 'date', 'order date', 'execution date', 'execution date and time', 'order execution time', 'nav date', 'day'],
  kind: ['kind', 'trade type', 'transaction type', 'buy sell', 'side', 'type', 'action', 'transaction', 'description'],
  key: ['key'], isin: ['isin', 'isin code', 'isin no'], code: ['scheme code', 'scrip code', 'security code', 'amfi code'],
  symbol: ['symbol', 'trading symbol', 'tradingsymbol', 'scrip', 'stock symbol', 'scheme name', 'scheme', 'scrip name', 'stock name', 'fund name', 'fund', 'company', 'security', 'security name', 'instrument', 'name'],
  qty: ['quantity', 'qty', 'units', 'shares', 'traded qty', 'filled quantity', 'no of shares', 'number'],
  price: ['price', 'trade price', 'average price', 'avg price', 'avg trade price', 'nav', 'rate', 'price per unit', 'market rate'],
  amount: ['amount', 'value', 'trade value', 'net amount', 'transaction amount', 'net total'], charges: ['charges', 'fee', 'fees', 'total charges', 'brokerage', 'stamp duty'],
  exchange: ['exchange', 'exch'], segment: ['segment', 'instrument type'], account: ['account', 'portfolio'], note: ['note', 'notes', 'remarks'],
});
const NEEDED = ['day', 'kind', 'qty'];

export function readFile(name, text) {
  const clean = String(text ?? '').replace(/^\uFEFF/, ''); if (!clean.trim()) refuse('That file is empty');
  if (/^\s*[{[]/.test(clean)) return readJson(clean);
  if (/\0|^PK/.test(clean.slice(0, 400))) refuse('That is an Excel file. Save it as CSV first');
  return { what: 'csv', name, ...readCsv(clean) };
}
function readJson(text) {
  let file; try { file = JSON.parse(text); } catch { refuse('That file is damaged, or is not a file this page knows'); }
  if (file?.format === UNIFIED_FORMAT) return { what: 'account', ...accountsOf([file]) };
  if (file?.format === WORKSPACE_FORMAT) {
    // The old page's own check: nothing in the file may have changed since it was written.
    if (!file.payload || createHash('sha256').update(JSON.stringify(file.payload)).digest('hex') !== file.sha256) refuse('That backup is damaged. Its check number does not match');
    return { what: 'workspace', madeAt: file.payload.createdAt ?? null, ...accountsOf((file.payload.accounts ?? []).map(account => ({ format: UNIFIED_FORMAT, ...account }))) };
  }
  if (file?.schema === 'market-lists-v1') { try { return { what: 'lists', ...parseMarketLists(text) }; } catch (error) { refuse(error.message); } }
  if (file?.format === STATEMENT_FORMAT) return readFunds(file);
  return refuse('This page knows the old Market backups, the market lists file, and CSV files. This is something else');
}
/** What the page read from a CAMS or KFintech statement. Only trades and fund names come here, not the file and nothing personal. */
function readFunds({ rows, funds, folios, from, to, warnings, opening, undone, tax, stray }) {
  if (!Array.isArray(rows) || rows.length > 100_000) refuse('That statement could not be read');
  const text = value => String(value ?? '').slice(0, 160), list = value => (Array.isArray(value) ? value : []);
  return { what: 'statement', rows: rows.map(row => ({ day: row?.day, seq: Number(row?.seq) || 0, kind: text(row?.kind), qty: row?.qty, price: row?.price, charges: row?.charges, note: text(row?.note), said: { isin: text(row?.said?.isin) || null, symbol: text(row?.said?.symbol) } })),
    about: { funds, folios, from, to, undone, tax, stray, warnings: list(warnings).slice(0, 40).map(item => ({ name: text(item.name), day: item.day, off: item.off })), opening: list(opening).slice(0, 40).map(item => ({ name: text(item.name), units: item.units })) } };
}
/** The old page's order of a day is kept, because its totals depend on it. */
function accountsOf(files) {
  if (!files.length) refuse('That backup has no accounts in it');
  const rows = [], prices = [];
  for (const file of files) {
    let account; try { account = decodeAccountBackup(file); } catch (error) { refuse(error.message); }
    const { portfolio, events } = account, name = portfolio.name.trim().slice(0, 40);
    const items = [...portfolio.transactions.map(row => ({ ...row, trade: true, sequenceIndex: Number(row.sequenceIndex) || 0 })), ...events].sort((a, b) => a.date.localeCompare(b.date) || a.sequenceIndex - b.sequenceIndex || Number(Boolean(b.trade)) - Number(Boolean(a.trade)) || String(a.createdAt ?? '').localeCompare(String(b.createdAt ?? '')) || String(a.id).localeCompare(String(b.id)));
    let day = null, seq = 0;
    for (const item of items) {
      seq = item.date === day ? seq + 1 : 0; day = item.date;
      const at = { account: name, day: dayNumber(item.date), seq };
      if (item.trade) { const [exchange, ...symbol] = item.instrumentKey.split(':'); rows.push({ ...at, kind: item.type.toLowerCase(), said: { exchange, symbol: symbol.join(':'), isin: normalizeListingIdentity(item.listingIdentity, item.instrumentKey)?.isin ?? null }, qty: Number(item.quantity), price: Number(item.price), charges: item.fee === null || item.fee === undefined || item.fee === '' ? null : Number(item.fee), note: item.notes ?? '' }); continue; }
      const target = item.instrumentKey ? parsePortfolioPositionKey(item.instrumentKey) : null, said = target ? { exchange: target.parsed.exchange, symbol: target.parsed.symbol, isin: target.identity?.isin ?? null } : null, note = item.reference ?? '';
      if (item.type === 'SPLIT' || item.type === 'BONUS') rows.push({ ...at, kind: item.type.toLowerCase(), said, qty: item.numerator / item.denominator, price: null, charges: 0, note });
      else rows.push({ ...at, kind: { DEPOSIT: 'deposit', WITHDRAWAL: 'withdraw', FEE: 'charge', DIVIDEND: 'dividend' }[item.type], said, qty: 1, price: item.amount, charges: 0, note });
    }
    for (const [key, mark] of Object.entries(portfolio.manualPriceMarks ?? {})) { const target = parsePortfolioPositionKey(key); if (target && Number(mark?.price) > 0 && /^\d{4}-\d\d-\d\d$/.test(mark.asOfDate ?? '')) prices.push({ said: { exchange: target.parsed.exchange, symbol: target.parsed.symbol, isin: target.identity?.isin ?? null }, price: Number(mark.price), day: dayNumber(mark.asOfDate) }); }
  }
  return { rows, prices, accounts: [...new Set(rows.map(row => row.account))] };
}

function readCsv(text) {
  const separator = [',', ';', '\t'].map(mark => [text.slice(0, 4_000).split(mark).length, mark]).sort((a, b) => b[0] - a[0])[0][1];
  let table; try { table = parseCatalogueCsv(separator === ',' ? text : text.split('\n').map(line => line.split(separator).map(cell => (cell.includes(',') && !cell.startsWith('"') ? `"${cell}"` : cell)).join(',')).join('\n')); } catch { refuse('A quote in that file is never closed, so its columns can\'t be read'); }
  table = table.filter(row => !row[0]?.startsWith('#'));
  // Brokers put a few lines about you above the real headings.
  const known = new Set(Object.values(COLUMNS).flat()), at = table.slice(0, 40).findIndex(row => row.filter(cell => known.has(plain(cell))).length >= 3);
  if (at < 0) refuse('No line with headings such as Date, Symbol, Quantity and Price was found');
  const headers = table[at].map(cell => String(cell).trim()), rows = table.slice(at + 1).filter(row => row.length >= Math.min(headers.length, 3));
  if (!rows.length) refuse('That file has headings but no rows');
  return { headers, table: rows, map: guess(headers), order: dateOrder(rows, guess(headers).day) };
}
/** Which column holds what: { day: 2, kind: 6, … }. */
function guess(headers) {
  const names = headers.map(plain), map = {}, taken = new Set();
  for (const [field, words] of Object.entries(COLUMNS)) { const at = words.map(word => names.indexOf(word)).find(index => index >= 0 && !taken.has(index)); if (at !== undefined) { map[field] = at; taken.add(at); } }
  return map;
}
/** 03/04/2026 can be April or March. A day above 12 anywhere in the file settles it. */
function dateOrder(rows, at) {
  for (const row of rows) { const parts = /^\s*(\d{1,2})[-/. ](\d{1,2})[-/. ]\d{2,4}/.exec(row[at] ?? ''); if (parts && Number(parts[1]) > 12) return 'DMY'; if (parts && Number(parts[2]) > 12) return 'MDY'; }
  return 'DMY';
}
export function readDay(text, order = 'DMY') {
  const clean = String(text ?? '').trim(); let parts = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/.exec(clean), year, month, day;
  if (parts) [, year, month, day] = parts.map(Number);
  else if ((parts = /^(\d{1,2})[-/. ]([a-z]{3})[a-z]*[-/. ,]+(\d{2,4})/i.exec(clean))) { day = Number(parts[1]); month = MONTHS.indexOf(parts[2].toLowerCase()) + 1; year = Number(parts[3]); }
  else if ((parts = /^(\d{1,2})[-/. ](\d{1,2})[-/. ](\d{2,4})/.exec(clean))) { [day, month] = order === 'MDY' ? [Number(parts[2]), Number(parts[1])] : [Number(parts[1]), Number(parts[2])]; year = Number(parts[3]); }
  else if (/^\d{8}$/.test(clean)) { year = Number(clean.slice(0, 4)); month = Number(clean.slice(4, 6)); day = Number(clean.slice(6)); }
  else return null;
  if (year < 100) year += 2000;
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCMonth() === month - 1 && date.getUTCDate() === day && year >= 1990 && year < 2100 ? year * 10_000 + month * 100 + day : null;
}
export function readNumber(text) {
  const clean = String(text ?? '').replace(/₹|rs\.?|inr|[,\s]/gi, ''), inside = /^\((.+)\)$/.exec(clean), value = Number(inside ? '-' + inside[1] : clean);
  return clean && Number.isFinite(value) ? value : null;
}
export function readKind(text) {
  const word = plain(text);
  if (/reinvest/.test(word)) return 'buy';
  if (/\b(sip|systematic investment|instal\w*)\b/.test(word)) return 'sip';
  if (/^(s|sell|sold|sale)\b|redempt|redeem|switch out|systematic withdrawal|\bswp\b/.test(word)) return 'sell';
  if (/dividend|idcw|payout/.test(word)) return 'dividend';
  if (/^(b|buy|bought|purchase|additional|allot\w*)\b|purchase|switch in|\bnfo\b|\bipo\b/.test(word)) return 'buy';
  if (/bonus/.test(word)) return 'bonus'; if (/split|sub division/.test(word)) return 'split';
  if (/money in|deposit|payin|pay in|funds added/.test(word)) return 'deposit'; if (/money out|withdraw/.test(word)) return 'withdraw';
  return /charge|fee|brokerage|tax/.test(word) ? 'charge' : null;
}
/** CSV rows with the chosen columns: { row, said, … } or { row, why } when a line can't be used. */
export function csvRows({ headers, table }, { map, order = 'DMY', account = 'Main', charges = 'none' }) {
  for (const field of NEEDED) if (!Number.isInteger(map[field]) || !headers[map[field]]) refuse('Choose the columns for the date, buy or sell, and quantity');
  if (!['price', 'amount'].some(field => Number.isInteger(map[field]))) refuse('Choose the column with the price or the amount');
  if (!['key', 'isin', 'code', 'symbol'].some(field => Number.isInteger(map[field]))) refuse('Choose the column with the symbol, fund name or ISIN');
  return table.map((cells, index) => {
    const get = field => (Number.isInteger(map[field]) ? String(cells[map[field]] ?? '').trim() : ''), row = index + 1;
    const day = readDay(get('day'), order), kind = readKind(get('kind')), number = readNumber(get('qty')), segment = plain(get('segment'));
    if (!day && !kind && number === null) return { row, why: 'not a trade', quiet: true };
    if (/^(fo|f o|nfo|bfo|cds|mcx|com|commodity|currency|derivative.*|fut\w*|opt\w*|future.*|option.*)$/.test(segment)) return { row, why: 'futures, options and currency are left out' };
    if (!day) return { row, why: `can't read the date "${get('day').slice(0, 30)}"` };
    if (!kind) return { row, why: `can't tell what "${get('kind').slice(0, 30)}" is` };
    const amount = readNumber(get('amount')), money = ['charge', 'deposit', 'withdraw'].includes(kind), qty = money ? 1 : Math.abs(number ?? 0) || (kind === 'dividend' ? 1 : 0), price = readNumber(get('price')) ?? (amount !== null && qty ? Math.abs(amount) / qty : null);
    if (!qty) return { row, why: 'has no quantity' };
    if (price === null && !['split', 'bonus'].includes(kind)) return { row, why: 'has no price' };
    const fee = readNumber(get('charges'));
    return { row, account: get('account').slice(0, 40) || account, day, kind: kind === 'buy' && number < 0 ? 'sell' : kind, qty, price: price === null ? null : Math.abs(price), charges: fee === null ? (charges === 'none' ? 0 : null) : Math.abs(fee), note: get('note').slice(0, 280), said: money ? null : { key: get('key'), isin: get('isin').toUpperCase(), code: get('code'), symbol: get('symbol'), exchange: get('exchange').toUpperCase() } };
  });
}
/** Many small fills of one order become one row at their average price. Returns and tax stay the same. */
export function joinFills(rows) {
  const out = [], open = new Map();
  for (const row of rows) {
    if (!['buy', 'sell'].includes(row.kind)) { out.push(row); continue; }
    const id = [row.account, row.day, row.kind, row.key].join('\n'), held = open.get(id);
    if (!held) { const copy = { ...row, fills: 1 }; open.set(id, copy); out.push(copy); continue; }
    const qty = held.qty + row.qty; held.price = (held.qty * held.price + row.qty * row.price) / qty; held.qty = qty; held.charges = held.charges === null || row.charges === null ? null : held.charges + row.charges; held.fills += 1;
  }
  return out;
}
