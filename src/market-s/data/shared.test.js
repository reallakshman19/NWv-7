import { describe, expect, it } from 'vitest';
import { readShared, SHARED_START } from './shared.js';

describe('the shared text file', () => {
  it('reads each kind of list, however it is typed', () => {
    const found = readShared('\uFEFF[stocks: Big ones]\r\nreliance, nse:infy M&M\r\n\r\n [ Funds : Compare ] \n122639 Some fund, 5 star\nno code here\n[Scan: Busy]\nCHANGE > 2\nignored\n[Screen: Cheap]\n{"rule":"PE < 15"}\n[Layout: Mine]\n{"panels":[]}');
    expect(found.stocks).toEqual([{ name: 'Big ones', items: ['RELIANCE', 'INFY', 'M&M'] }]);
    expect(found.funds).toEqual([{ name: 'Compare', items: ['122639'] }]);
    expect(found.scans).toEqual([{ name: 'Busy', value: { rule: 'CHANGE > 2' } }, { name: 'Cheap', value: { rule: 'PE < 15', screen: true } }]);
    expect(found.layouts).toEqual([{ name: 'Mine', value: { panels: [] } }]);
  });
  it('leaves out what it cannot read, repeats and comments', () => {
    expect(readShared('INFY\n[Stocks: A]\n# note\nINFY, INFY <script>\n[Stocks: A]\nTCS\n[Funds: Empty]\n[Layout: Bad]\n{half\n[Other: x]\nTCS')).toEqual({ stocks: [{ name: 'A', items: ['INFY', 'TCS'] }], funds: [], scans: [], layouts: [] });
    for (const nothing of [null, '', '<!doctype html><title>x</title>']) expect(readShared(nothing).stocks).toEqual([]);
  });
  it('starts with examples only, which work once the # is gone', () => {
    expect(Object.values(readShared(SHARED_START)).flat()).toEqual([]);
    const tried = readShared(SHARED_START.split('\n').map(line => line.replace(/^# (?=\[|[A-Z]+,|\d|CHANGE)/, '')).join('\n'));
    expect([tried.stocks[0].items.length, tried.funds[0].items, tried.scans[0].value.rule]).toEqual([3, ['122639'], 'CHANGE > 2 and VOLUME_X > 2']);
  });
});
