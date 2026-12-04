import { describe, expect, it } from 'vitest';
import { INDEX_CSV_HEADER, INDEX_CSV_MAX_BYTES, parseIndexHistory } from './indexHistory.js';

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
    ['invalid date', `${id},2026-11-31,25000`, /session date/],
    ['future date', `${id},2026-12-05,25000`, /session date/],
    ['zero', `${id},2026-12-02,0`, /positive closing/],
    ['negative', `${id},2026-12-02,-1`, /positive closing/],
    ['comma', `${id},2026-12-02,"25,000"`, /expected an index ID/],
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
