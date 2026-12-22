// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { collectMarketLists, describeMarketLists, marketListsFile, parseMarketLists, restoreMarketLists } from './marketLists.js';

const put = (key, value) => localStorage.setItem(key, JSON.stringify(value));
const WATCH = 'newsapp.market-watchlist.v2', FUNDS = 'newsapp.market-saved-funds.v1', NOTES = 'newsapp.market-equity-notes.v1';
const note = text => ({ text, updatedAt: '2026-12-01T00:00:00.000Z', isPersistent: true });
const asset = { id: 'asset-1', kind: 'gold', karat: 22, quantity: 50, paid: 390_000 };

function fill() {
  put(WATCH, { schemaVersion: 2, exchange: 'NSE', revision: 4, keys: ['NSE:RELIANCE', 'NSE:INFY'], updatedAt: '2026-12-01T00:00:00.000Z' });
  put(FUNDS, ['122639', '125497']);
  put(NOTES, { schemaVersion: 1, exchange: 'NSE', notes: { 'NSE:INFY': note('Target 2,000') } });
  put('newsapp.market-s.assets.v1', [asset]);
  put('newsapp.market-s.pairs.v1', ['OMR/INR', 'USD/INR']);
}

describe('market lists file', () => {
  beforeEach(() => { localStorage.clear(); vi.restoreAllMocks(); });

  it('a saved file puts every list back', () => {
    fill();
    const { lists, damaged } = collectMarketLists();
    expect(damaged).toEqual([]);
    expect(describeMarketLists(lists)).toBe('2 stocks, 2 funds, 1 note, 1 gold and cash entry, 2 currency pairs');
    const text = marketListsFile(lists);
    localStorage.clear();
    restoreMarketLists(parseMarketLists(text).lists);
    expect(collectMarketLists().lists).toEqual(lists);
    expect(JSON.parse(localStorage.getItem(WATCH))).toMatchObject({ schemaVersion: 2, keys: ['NSE:RELIANCE', 'NSE:INFY'] });
  });
  it('reads the oldest watchlist and names a damaged list instead of saving it', () => {
    put('newsapp.india-watchlist.v1', ['RELIANCE', 'TCS']);
    localStorage.setItem(FUNDS, '{broken');
    expect(collectMarketLists()).toEqual({ lists: { stocks: ['NSE:RELIANCE', 'NSE:TCS'] }, damaged: ['funds'] });
  });
  it('lists that are not in the file stay as they are', () => {
    fill();
    restoreMarketLists({ funds: ['100033'] });
    expect(collectMarketLists().lists).toMatchObject({ funds: ['100033'], stocks: ['NSE:RELIANCE', 'NSE:INFY'] });
  });
  it.each([
    ['other files', '{"schema":"something"}'], ['text', 'hello'], ['an unknown list', JSON.stringify({ schema: 'market-lists-v1', lists: { orders: [] } })],
    ['a bad symbol', JSON.stringify({ schema: 'market-lists-v1', lists: { stocks: ['<img>'] } })],
    ['a bad fund code', JSON.stringify({ schema: 'market-lists-v1', lists: { funds: ['12x'] } })],
    ['an oversized note', JSON.stringify({ schema: 'market-lists-v1', lists: { notes: { 'NSE:INFY': note('x'.repeat(2001)) } } })],
    ['an empty file', JSON.stringify({ schema: 'market-lists-v1', lists: {} })],
  ])('refuses %s', (_, text) => expect(() => parseMarketLists(text)).toThrow());
  it('puts everything back when the browser refuses a write', () => {
    fill();
    const before = { ...localStorage };
    const real = Storage.prototype.setItem;
    let calls = 0;
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function write(key, value) {
      calls += 1;
      if (calls === 2) throw new Error('full');
      real.call(this, key, value);
    });
    expect(() => restoreMarketLists({ stocks: ['NSE:TCS'], funds: ['100033'] })).toThrow('your old ones are back');
    expect({ ...localStorage }).toEqual(before);
  });
});
