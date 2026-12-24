/**
 * Reads the detailed account statement that CAMS and KFintech send for all mutual funds together.
 * It gets words with their places on the page, and gives trades. The statement prints the unit balance after
 * every row, so each row is checked against it, and what doesn't add up is said.
 * It runs in the page: the file, its password and the personal details on it never leave the browser.
 */
export const STATEMENT_FORMAT = 'market-b-statement-v1';
const MONTHS = 'jan feb mar apr may jun jul aug sep oct nov dec'.split(' ');
const refuse = message => { throw Object.assign(new Error(message), { status: 400 }); };
const NUMBER = /^[(-]?[\d,]*\d(?:\.\d+)?\)?$/, DATE = /^(\d{1,2})[-\s]*([A-Za-z]{3})[-\s]*(\d{4})\b/, PERIOD = /(\d{1,2}-[A-Za-z]{3}-\d{4})\s+To\s+(\d{1,2}-[A-Za-z]{3}-\d{4})/i;
const FOLIO = /Folio\s*No\s*[:.]?\s*(\d+(?:\s*\/\s*\d+)?)/i, OPENING = /Opening\s+Unit\s+Balance\s*:?\s*([\d,.]+)/i, CLOSING = /Closing\s+Unit\s+Balance\s*:?\s*([\d,.]+)/i;
const HOUSE = /^.{2,60}\s(?:MF|Mutual\s*Fund|Fund\s*House)$/i, ISIN = /INF[0-9A-Z]{8}\d/;
/** "128TSGPG-Axis Flexi Cap Fund…": a code with a letter in it, and a dash right after it. */
const SCHEME = /^\s*(?!.{0,12}LOAD)(?=[A-Z0-9 ]{0,16}[A-Z])[A-Z0-9]+(?: [A-Z0-9]+)*-(?=\s*\S)/, SCHEME_LOOSE = new RegExp(SCHEME.source, 'i');
const HEADINGS = /^(?:(?:Date|Transaction|Amount|Units?|Price|NAV|Balance|in|\(?(?:INR|Rs\.?)\)?)\s*)+$/;
const NAME_ENDS = /\(\s*Advisor\s*:|Registrar\s*:?|Nominee\s+\d|\bARN-?\d+\b|\bINA\d+\b|\b(?:CAMS|KFINTECH|KFIN|KARVY)\b/i;
const UNITS_OFF = 0.0055;

const numberOf = text => { const value = Number(String(text).replace(/[(),-]/g, '')); return Number.isFinite(value) ? (/^[(-]/.test(text) ? -value : value) : null; };
export const dayOf = text => { const parts = DATE.exec(String(text).trim()), month = parts ? MONTHS.indexOf(parts[2].toLowerCase()) + 1 : 0; return month ? Number(parts[3]) * 10_000 + month * 100 + Number(parts[1]) : null; };

/** Items on a page become lines of words, from top to bottom. An item is { text, x, y, w, h }, with y counted from the bottom. */
export function linesOf(items) {
  const kept = [];
  for (const item of items) {
    if (!item.text.trim()) continue;
    // Some statements print a date twice, a hair apart, to make it look bold.
    if (kept.some(other => other.text === item.text && Math.abs(other.x - item.x) < 2 && Math.abs(other.y - item.y) < 3)) continue;
    kept.push(item);
  }
  kept.sort((a, b) => b.y - a.y || a.x - b.x);
  const rows = [];
  for (const item of kept) { const row = rows.at(-1); if (row && row.y - item.y < 2) row.items.push(item); else rows.push({ y: item.y, items: [item] }); }
  return rows.map(({ y, items: parts }) => {
    const words = [];
    for (const item of parts.sort((a, b) => a.x - b.x)) {
      const each = item.w / item.text.length;
      for (const match of item.text.matchAll(/\S+/g)) {
        const from = item.x + each * match.index, to = from + each * match[0].length, last = words.at(-1);
        // Letters set one by one belong to one word.
        if (last && match.index === 0 && last.item !== item && from - last.to < 0.12 * (item.h || 8)) { last.text += match[0]; last.to = to; last.item = item; } else words.push({ text: match[0], from, to, item });
      }
    }
    return { y, words, text: words.map(word => word.text).join(' ') };
  });
}
/** The right edges of the number columns, from the headings above the rows. They stand on two to four lines. */
function columnsOf(lines, at) {
  const near = []; for (let index = at; index < lines.length && lines[at].y - lines[index].y <= 15; index += 1) near.push(...lines[index].words);
  const edge = name => near.find(word => word.text === name), amount = edge('Amount'), units = edge('Units'), price = edge('Price') ?? edge('NAV'), balance = edge('Balance') ?? edge('Unit'), what = edge('Transaction');
  if (!amount || !units || !price || !balance || !what || !edge('Date')) return null;
  return { start: what.from, amount: amount.to, units: units.to, price: price.to, balance: Math.max(balance.to, edge('Unit')?.to ?? 0) };
}
/** Every number goes to the column whose right edge it ends at. The rest is the description. */
function cellsOf(words, columns) {
  const cells = {}, rest = [], taken = new Map();
  for (const word of words) {
    if (!NUMBER.test(word.text)) { rest.push(word); continue; }
    const [name, away] = ['amount', 'units', 'price', 'balance'].map(id => [id, Math.abs(word.to - columns[id])]).sort((a, b) => a[1] - b[1])[0];
    if (away > 22 || (taken.has(name) && taken.get(name).away <= away)) { rest.push(word); continue; }
    if (taken.has(name)) rest.push(taken.get(name).word);
    taken.set(name, { word, away });
  }
  for (const [name, { word }] of taken) cells[name] = numberOf(word.text);
  return { ...cells, what: rest.sort((a, b) => a.from - b.from).map(word => word.text).join(' ') };
}

const UNDONE = /revers(?:al|ed)|reject|dishonou?red|mismatch|insufficient|payment\s+not\s+received|bounced/i;
/** What a row did: its place in the book, or why it has none. */
function actOf({ what, units, amount }) {
  const has = pattern => pattern.test(what);
  if (!units) {
    if (has(/stamp/i)) return 'stamp'; if (has(/\bstt\b|securities\s+transaction/i)) return 'stt'; if (has(/\btds\b|tax\s+deducted/i)) return 'tds';
    return has(/dividend|idcw|div\./i) && amount && !has(/reinvest/i) ? 'dividend' : null;
  }
  if (has(UNDONE)) return units > 0 ? 'unsold' : 'unbought';
  if (units < 0) return 'sell';
  if (has(/bonus/i)) return 'bonus';
  return !has(/reinvest|switch|transfer|\bs\s*t\s*p\b/i) && has(/\bsip\b|systematic|instal+ment|sys\S*\s+invest/i) ? 'sip' : 'buy';
}

function readHeader(lines) {
  const place = pattern => lines.findIndex(line => pattern.test(line) && !DATE.test(line)), at = place(SCHEME) < 0 ? place(SCHEME_LOOSE) : place(SCHEME), text = (at < 0 ? lines : lines.slice(at)).join(' ').replace(/\s+/g, ' ').trim();
  const isin = ISIN.exec(text)?.[0] ?? ISIN.exec(text.replace(/\s|Registrar:|CAMS|KFINTECH/gi, ''))?.[0] ?? null;
  const name = text.replace(SCHEME_LOOSE, '').replace(/\(\s*(?:formerly|erstwhile)[^)]*\)/gi, ' ').replace(/[-\s]*ISIN\s*:\s*(?:INF[A-Z0-9]*)?/i, ' ').split(NAME_ENDS)[0].replace(/\(\s*(?:Non-)?Demat.*$/i, '').replace(/\s+/g, ' ').replace(/[^\w)]+$/, '').trim();
  return at < 0 && !isin ? null : { name: name || isin, isin };
}

/** pages: a list of lists of items. Gives { rows, funds, warnings, from, to, … }. */
export function parseStatement(pages) {
  const lines = pages.map(linesOf), top = lines.slice(0, 2).flat().map(line => line.text).join('\n');
  if (!lines.some(page => page.length)) refuse('That file has no text in it. It may be a scan. Use the PDF from the email itself');
  if (/NSDL\s+Consolidated|About\s+NSDL|Central\s+Depository\s+Services/i.test(top)) refuse('That statement comes from NSDL or CDSL. It lists what you hold, but not what you paid. Ask CAMS or KFintech for the detailed statement');
  if (/consolidated\s+account\s+summary/i.test(top)) refuse('That is the summary, which has no purchases in it. Ask for the same statement again and choose "Detailed"');
  const funds = [], stray = []; let period = null, folio = null, fund = null, header = null, columns = null, last = null;
  for (const page of lines) {
    last = null;
    for (const [index, line] of page.entries()) {
      const { text } = line; let found;
      period ??= PERIOD.exec(text); if (PERIOD.test(text)) continue;
      if (HEADINGS.test(text)) { columns = columnsOf(page, index) ?? columns; last = null; continue; }
      if (HOUSE.test(text.trim()) && !DATE.test(text)) { header = null; fund = null; continue; }
      if ((found = FOLIO.exec(text)) && !DATE.test(text)) { folio = found[1].replace(/\s/g, ''); fund = null; header = []; continue; }
      if ((found = OPENING.exec(text))) {
        const about = header ? readHeader(header) : null; header = null; last = null;
        if (about) { fund = { ...about, folio, opening: numberOf(found[1]) ?? 0, closing: null, rows: [] }; funds.push(fund); } else if (!fund) stray.push(folio ?? '?');
        continue;
      }
      if ((found = CLOSING.exec(text))) { if (fund) fund.closing = numberOf(found[1]) ?? 0; fund = null; header = []; last = null; continue; }
      if (header) { header.push(text); continue; }
      if (!fund || !columns) continue;
      const day = dayOf(text);
      if (!day) {
        // A long description goes on right below its row.
        if (last && last.y - line.y <= 11 && line.words.every(word => word.from >= columns.start - 4 && word.to < columns.amount - 8 && !NUMBER.test(word.text))) { last.row.what += ' ' + text; last.y = line.y; }
        continue;
      }
      const words = [...line.words]; let date = ''; while (words.length && !dayOf(date)) date += (date ? ' ' : '') + words.shift().text;
      const row = { day, ...cellsOf(words, columns) };
      if (row.amount === undefined && row.units === undefined) continue;
      fund.rows.push(row); last = { row, y: line.y };
    }
  }
  if (!funds.length) refuse('No funds were found in that file. It has to be the detailed statement of all funds from CAMS or KFintech');
  return { format: STATEMENT_FORMAT, from: period ? dayOf(period[1]) : null, to: period ? dayOf(period[2]) : null, ...tradesOf(funds), ...(stray.length ? { stray: stray.length } : {}) };
}

function tradesOf(funds) {
  const rows = [], warnings = [], opening = [], places = new Map(); let undone = 0, tax = 0;
  for (const fund of funds) {
    const { name, isin, folio } = fund, own = []; let units = fund.opening;
    if (units > 0) opening.push({ name, units });
    for (const row of fund.rows) {
      row.units ??= 0;
      if (row.units && row.balance !== undefined) {
        // Some rows that undo another are printed with the wrong sign. The balance settles it.
        if (Math.abs(units + row.units - row.balance) > UNITS_OFF && Math.abs(units - row.units - row.balance) <= UNITS_OFF) row.units = -row.units;
        if (Math.abs(units + row.units - row.balance) > UNITS_OFF) { warnings.push({ name, day: row.day, off: round(row.balance - units - row.units) }); units = row.balance - row.units; }
      }
      const act = actOf(row), before = units, qty = Math.abs(row.units), money = Math.abs(row.amount ?? 0); units = round(units + row.units);
      if (!act) continue;
      const mate = own.findLast(item => item.day === row.day);
      if (act === 'stamp' || act === 'stt') { if (mate) mate.charges = Math.max(0, round(mate.charges + row.amount)); continue; }
      // Tax taken from a sale is not a cost of the sale. It counts when the tax return is made.
      if (act === 'tds') { tax += money; if (mate?.kind === 'dividend') mate.charges = round(mate.charges + money); else if (mate) mate.note += `, tax taken Rs ${money.toFixed(2)}`; continue; }
      if (act === 'unbought' || act === 'unsold') {
        const kinds = act === 'unbought' ? ['buy', 'sip'] : ['sell'], at = own.findLastIndex(item => kinds.includes(item.kind) && Math.abs(item.qty - qty) <= UNITS_OFF);
        if (at >= 0) { own.splice(at, 1); undone += 1; continue; }
      }
      const kind = act === 'unbought' ? 'sell' : act === 'unsold' ? 'buy' : act;
      if (kind === 'bonus') { if (before > 0) own.push({ day: row.day, kind, qty: qty / before, price: null, charges: 0, note: 'Folio ' + folio }); continue; }
      own.push({ day: row.day, kind, qty: kind === 'dividend' ? 1 : qty, price: kind === 'dividend' ? money : money ? money / qty : row.price ?? 0, charges: 0, note: 'Folio ' + folio + (/gift|transmission/i.test(row.what) ? ', came or went without a sale' : '') });
    }
    if (fund.closing === null || Math.abs(units - fund.closing) > UNITS_OFF) warnings.push({ name, day: null, off: fund.closing === null ? null : round(fund.closing - units) });
    for (const item of own) { const id = item.day; places.set(id, (places.get(id) ?? -1) + 1); rows.push({ ...item, seq: places.get(id), said: { isin, symbol: name } }); }
  }
  rows.sort((a, b) => a.day - b.day || a.seq - b.seq);
  return { rows, funds: new Set(funds.map(fund => fund.isin ?? fund.name)).size, folios: new Set(funds.map(fund => fund.folio)).size, warnings, opening, undone, tax: round(tax) };
}
const round = value => Math.round(value * 1e4) / 1e4;
