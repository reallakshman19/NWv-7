/** Writes a made-up account statement as a PDF with a password, the way CAMS and KFintech send them. Every name and figure is invented. */
import { createHash } from 'node:crypto';

const PAD = Buffer.from('28BF4E5E4E758A4164004E56FFFA01082E2E00B6D0683E802F0CA9FE6453697A', 'hex'), md5 = (...parts) => createHash('md5').update(Buffer.concat(parts)).digest();
function rc4(key, data) {
  const box = Uint8Array.from({ length: 256 }, (_, at) => at), out = Buffer.from(data); let j = 0;
  for (let i = 0; i < 256; i += 1) { j = (j + box[i] + key[i % key.length]) & 255; [box[i], box[j]] = [box[j], box[i]]; }
  for (let at = 0, i = 0, k = 0; at < out.length; at += 1) { i = (i + 1) & 255; k = (k + box[i]) & 255; [box[i], box[k]] = [box[k], box[i]]; out[at] ^= box[(box[i] + box[k]) & 255]; }
  return out;
}
const twenty = (key, data) => Array.from({ length: 20 }, (_, turn) => turn).reduce((sum, turn) => rc4(key.map(byte => byte ^ turn), sum), data);
/** Helvetica's own widths, for the letters used in numbers and roughly for the rest. */
const widthOf = (text, size) => [...text].reduce((sum, letter) => sum + (/[\d]/.test(letter) ? 556 : /[.,:/ ]/.test(letter) ? 278 : /[()-]/.test(letter) ? 333 : /[A-Z]/.test(letter) ? 680 : 500), 0) / 1000 * size;
/** pages: lists of [x, y, text, 'right'?]. */
export function makePdf(pages, password) {
  const id = md5(Buffer.from('made up')), padded = Buffer.concat([Buffer.from(password ?? '', 'latin1'), PAD]).subarray(0, 32), rights = Buffer.from([0xfc, 0xff, 0xff, 0xff]);
  const again = (value, times) => { for (let turn = 0; turn < times; turn += 1) value = md5(value); return value; };
  const owner = twenty(again(md5(padded), 50), padded), key = again(md5(padded, owner, rights, id), 50), user = Buffer.concat([twenty(key, md5(PAD, id)), Buffer.alloc(16)]);
  const seal = (number, data) => (password ? rc4(md5(key, Buffer.from([number & 255, number >> 8, 0, 0, 0])), data) : data);
  const objects = [null, '<< /Type /Catalog /Pages 2 0 R >>', `<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, at) => `${4 + at * 2} 0 R`).join(' ')}] >>`, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>'];
  pages.forEach((items, at) => {
    const text = items.map(([x, y, words, side]) => `BT /F1 8 Tf 1 0 0 1 ${(side === 'right' ? x - widthOf(words, 8) : x).toFixed(2)} ${y.toFixed(2)} Tm (${words.replace(/[\\()]/g, '\\$&')}) Tj ET`).join('\n');
    objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R >> >> /Contents ${5 + at * 2} 0 R >>`, { stream: seal(5 + at * 2, Buffer.from(text, 'latin1')) });
  });
  const lock = objects.length; if (password) objects.push(`<< /Filter /Standard /V 2 /R 3 /Length 128 /P -4 /O <${owner.toString('hex')}> /U <${user.toString('hex')}> >>`);
  const parts = [Buffer.from('%PDF-1.4\n')], places = []; let size = parts[0].length; const add = data => { const bytes = Buffer.isBuffer(data) ? data : Buffer.from(data, 'latin1'); parts.push(bytes); size += bytes.length; };
  for (let number = 1; number < objects.length; number += 1) { places[number] = size; const one = objects[number]; add(`${number} 0 obj\n`); if (one.stream) { add(`<< /Length ${one.stream.length} >>\nstream\n`); add(one.stream); add('\nendstream'); } else add(one); add('\nendobj\n'); }
  const start = size; add(`xref\n0 ${objects.length}\n0000000000 65535 f \n${places.slice(1).map(at => String(at).padStart(10, '0') + ' 00000 n \n').join('')}trailer\n<< /Size ${objects.length} /Root 1 0 R ${password ? `/Encrypt ${lock} 0 R ` : ''}/ID [<${id.toString('hex')}> <${id.toString('hex')}>] >>\nstartxref\n${start}\n%%EOF\n`);
  return Buffer.concat(parts);
}

/** Two funds with one of everything: a reversed instalment, a switch, a dividend paid out and one put back in, stamp duty and tax. */
export const FLEXI = Object.freeze({ house: 'Example Mutual Fund', folio: '1234567890 / 12', code: '128EXDGG', name: 'Example Flexi Cap Fund - Direct Plan - Growth (formerly Example Old Fund) (Non-Demat)', isin: 'INF123A01AB7', close: '150.000', rows: [
  ['05-Jan-2024', 'Purchase', '9,999.50', '100.000', '99.9950', '100.000'], ['05-Jan-2024', '*** Stamp Duty ***', '0.50'],
  ['05-Feb-2024', ['SIP Purchase - Instalment No - 1/120 - via Internet -', 'INA000000001'], '4,999.75', '40.000', '124.9938', '140.000'], ['05-Feb-2024', '*** Stamp Duty ***', '0.25'],
  ['05-Mar-2024', 'SIP Purchase - Instalment No - 2/120', '4,999.75', '39.000', '128.1987', '179.000'], ['07-Mar-2024', 'SIP Purchase Reversal - Payment not received', '(4,999.75)', '(39.000)', '128.1987', '140.000'],
  ['01-Jul-2024', '***Registration of Nominee***'], ['01-Aug-2024', 'Redemption', '(4,500.00)', '(30.000)', '150.0000', '110.000'], ['01-Aug-2024', '*** STT Paid ***', '0.05'], ['01-Aug-2024', '*** TDS on Above ***', '93.60'],
  ['10-Sep-2024', 'Switch-In - From Example Liquid Fund', '6,400.00', '40.000', '160.0000', '150.000'],
] });
export const PAYER = Object.freeze({ house: 'Example Mutual Fund', folio: '1234567890 / 12', code: 'IDP2', name: 'Example Dividend Fund - IDCW Payout', isin: 'INF123A01CD3', registrar: 'KFINTECH', close: '1,100.000', rows: [
  ['10-Jan-2023', 'Purchase - NFO', '10,000.00', '1,000.000', '10.0000', '1,000.000'], ['10-Mar-2023', 'IDCW Paid @ Rs. 0.5000 per unit', '500.00'], ['10-Mar-2023', '*** TDS on Above ***', '50.00'], ['10-Apr-2023', 'IDCW Reinvested @ Rs. 1.2500 per unit', '1,250.00', '100.000', '12.5000', '1,100.000'],
] });

const EDGE = { cams: { amount: 372, units: 436, price: 496, balance: 566 }, kfin: { amount: 380, units: 440, price: 502, balance: 570 } }, DATE = 28, WHAT = 84;
/** funds: [{ house, folio, code, name, isin, registrar, open, close, rows: [[date, what, amount, units, price, balance]] }] */
export function statementPages(funds, { kind = 'cams', title = 'Consolidated Account Statement', period = '01-Jan-2015 To 21-Dec-2026', perPage = 60 } = {}) {
  const pages = [], edge = EDGE[kind]; let page, y;
  const put = (x, text, side) => page.push([x, y, text, side]), down = (step = 11) => { y -= step; if (y < 842 - perPage * 11) fresh(); };
  function heading() {
    if (kind === 'cams') { put(DATE, 'Date'); put(WHAT, 'Transaction'); put(edge.amount, 'Amount', 'right'); put(edge.units, 'Units', 'right'); put(edge.price, 'Price', 'right'); put(edge.balance - 8, 'Unit', 'right'); y -= 9; put(edge.amount, '(INR)', 'right'); put(edge.price, '(INR)', 'right'); put(edge.balance, 'Balance', 'right'); }
    else { put(edge.amount, 'Amount', 'right'); put(edge.price, 'Price', 'right'); y -= 3; put(edge.balance - 6, 'Unit', 'right'); y -= 3; put(DATE, 'Date'); put(WHAT, 'Transaction'); put(edge.units, 'Units', 'right'); y -= 5; put(edge.amount, '(INR)', 'right'); put(edge.price, '(INR)', 'right'); put(edge.balance, 'Balance', 'right'); }
    y -= 14;
  }
  function fresh() { page = []; pages.push(page); y = 800; page.push([DATE, 20, `${kind === 'cams' ? 'CAMSCASWS' : 'KFINCASWS'}-00000000-made-up  Page ${pages.length}`]); if (pages.length === 1) { put(200, title); y -= 12; put(220, period); y -= 14; put(DATE, 'Email Id: someone@example.com'); y -= 11; put(DATE, 'SOMEONE INVENTED'); y -= 14; } heading(); }
  fresh(); let house = null, folio = null;
  for (const fund of funds) {
    if (fund.house !== house) { house = fund.house; folio = null; put(DATE, house); down(); }
    if (fund.folio !== folio) { folio = fund.folio; put(DATE, `Folio No: ${folio}`); put(300, 'PAN: ABCDE1234F'); put(420, 'KYC: OK'); put(480, 'PAN: OK'); down(); put(DATE, 'Someone Invented'); down(); }
    for (const line of fund.lines ?? [`${fund.code}-${fund.name}${fund.isin ? ` - ISIN: ${fund.isin}` : ''}(Advisor: DIRECT)`]) { put(DATE, line); down(0); y -= 9; }
    put(430, `Registrar : ${fund.registrar ?? 'CAMS'}`); down(); put(DATE, 'Nominee 1: Someone Else Nominee 2: Nominee 3:'); down();
    put(WHAT, `Opening Unit Balance: ${fund.open ?? '0.000'}`); down();
    for (const [date, what, amount, units, price, balance] of fund.rows) {
      const [first, ...more] = [what].flat(); put(DATE, date); if (fund.twice) page.push([DATE + 0.2, y - 0.7, date]); put(WHAT, first);
      for (const [name, value] of Object.entries({ amount, units, price, balance })) if (value) put(edge[name], value, 'right');
      for (const line of more) { y -= 8; put(WHAT, line); } down();
    }
    put(DATE, `Closing Unit Balance: ${fund.close}`); put(220, `NAV on 21-Dec-2026: INR ${fund.nav ?? '10.0000'}`); put(400, `Market Value on 21-Dec-2026: INR ${fund.value ?? '1,000.00'}`); down(); put(DATE, 'Entry Load - NIL. Exit Load - 1% if redeemed within 1 year from the date of allotment'); down();
  }
  return pages;
}
