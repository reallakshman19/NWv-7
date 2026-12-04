import { describe, expect, it } from 'vitest';
import { INDEX_CSV_HEADER, INDEX_CSV_MAX_BYTES, parseIndexHistory, parseMappedIndexHistory, readIndexCsv, readRememberedIndexHistory, rememberIndexHistory } from './indexHistory.js';

const id = 'INDEX:NSE:NIFTY50';
const today = '2026-12-04';
const csv = (...lines) => [INDEX_CSV_HEADER, ...lines].join('\n');
const parse = text => parseIndexHistory(text, id, today);
const first = `${id},2026-12-01,25123.45678000`;

describe('local index history import', () => {
  it('sorts actual dates, accepts simple spreadsheet quotes and preserves close text', () => {
    expect(parse('\uFEFF' + csv(`"${id}","2026-12-04","25200.00"`, first).replaceAll('\n', '\r\n')))
      .toEqual([
        { date: '2026-12-01', value: 25123.45678, exact: '25123.45678000' },
        { date: '2026-12-04', value: 25200, exact: '25200.00' }
      ]);
  });
  it('limits to latest 30 supplied dates without filling gaps', () => {
    const rows = Array.from({ length: 31 }, (_, i) => `${id},2026-10-${String(i + 1).padStart(2, '0')},25000`);
    const result = parse(csv(...rows.reverse()));
    expect(result).toHaveLength(30);
    expect([result[0].date, result.at(-1).date]).toEqual(['2026-10-02', '2026-10-31']);
  });
  it.each([
    ['other benchmark', 'INDEX:BSE:SENSEX,2026-12-02,25000', /index must be/],
    ['duplicate', `${id},2026-12-01,25000`, /duplicate date/],
    ['invalid date', `${id},2026-11-31,25000`, /valid date/],
    ['future date', `${id},2026-12-05,25000`, /valid date/],
    ['zero', `${id},2026-12-02,0`, /positive closing/],
    ['negative', `${id},2026-12-02,-1`, /positive closing/],
    ['comma', `${id},2026-12-02,"25,000"`, /positive closing/],
    ['formula', `${id},2026-12-02,=1+2`, /positive closing/],
    ['nonfinite', `${id},2026-12-02,Infinity`, /positive closing/]
  ])('rejects %s rather than keeping a subset', (_, row, error) => {
    expect(() => parse(csv(first, row))).toThrow(error);
  });
  it('rejects missing headers, single rows, oversize data and unknown IDs', () => {
    expect(() => parse(first)).toThrow(/header|Start the CSV/);
    expect(() => parse(csv(first))).toThrow(/at least two/);
    expect(() => parse('a'.repeat(INDEX_CSV_MAX_BYTES + 1))).toThrow(/256 KB/);
    expect(() => parseIndexHistory(csv(first), 'INDEX:UNKNOWN', today)).toThrow(/supported index/);
  });
});

describe('mapped imports and opt-in history', () => {
  const mapping = { dateColumn: 2, closeColumn: 0, dateFormat: 'dmy' };

  it('maps reordered columns, ignores unrelated quoted cells and never guesses a slash date', () => {
    const table = readIndexCsv('Last,Note,Trading day\r\n25123.00,"comma, and ""quote""\nnext line",02/12/2026\r\n25000.01,other,01/12/2026');
    expect(parseMappedIndexHistory(table, id, mapping, today).map(point => [point.date, point.exact]))
      .toEqual([['2026-12-01', '25000.01'], ['2026-12-02', '25123.00']]);
    expect(() => parseMappedIndexHistory(table, id, { ...mapping, dateFormat: 'iso' }, today)).toThrow(/YYYY-MM-DD/);
  });

  it('rejects malformed CSV, repeated mapping and a conflicting known ID column', () => {
    expect(() => readIndexCsv('day,close\n"unfinished,25')).toThrow(/malformed CSV/);
    const table = readIndexCsv('Last,Instrument_ID,Trading day\n25,INDEX:BSE:SENSEX,01/12/2026');
    expect(() => parseMappedIndexHistory(table, id, mapping, today)).toThrow(/index must be/);
    expect(() => parseMappedIndexHistory(table, id, { ...mapping, closeColumn: 2 }, today)).toThrow(/different columns/);
  });

  it('saves per-index validated closes only, ignores invalid stored bytes and clears just that history', () => {
    const map = new Map();
    const storage = {
      getItem: key => map.get(key), setItem: (key, value) => map.set(key, value), removeItem: key => map.delete(key)
    };
    const points = parse(csv(first.replace('2026-', '2020-'), `${id},2020-12-02,25000`));
    rememberIndexHistory(storage, id, points);
    expect(readRememberedIndexHistory(storage, id)).toEqual(points);
    const other = 'INDEX:BSE:SENSEX';
    expect(readRememberedIndexHistory(storage, other)).toBeNull();
    map.set('nw7.index-history.v1.' + other, 'broken');
    expect(readRememberedIndexHistory(storage, other)).toBeNull();
    expect(map.get('nw7.index-history.v1.' + other)).toBe('broken');
    rememberIndexHistory(storage, id, null);
    expect(readRememberedIndexHistory(storage, id)).toBeNull();
  });
});
