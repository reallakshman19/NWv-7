import assert from 'node:assert/strict';
import { withoutMarketPreviewHash } from '../src/services/marketWorkspaceRoute.js';
import { test } from 'node:test';
import { selectTodayEvents, selectTodayFx, todayHistoryPoints } from '../src/market/features/today/todayModel.js';

const now = Date.parse('2026-12-04T10:00:00Z');
const usd = { base: 'USD', quote: 'INR', rate: 88.42, date: '2026-12-03', referenceProvider: 'ecb' };
const rates = source => Object.fromEntries(selectTodayFx(source, now).map(row => [row.id, row]));

test('old Today URLs keep their workspace and other search parameters', () => {
  assert.equal(withoutMarketPreviewHash('#/markets?preview=today'), '#/markets');
  assert.equal(withoutMarketPreviewHash('#/markets?pair=USD%2FINR&view=currency-macro&preview=today'),
    '#/markets?pair=USD%2FINR&view=currency-macro');
  assert.equal(withoutMarketPreviewHash('#/weather?preview=today'), '#/weather?preview=today');
  assert.equal(withoutMarketPreviewHash('#/markets?preview=other'), '#/markets?preview=other');
});

test('an eligible USD reference creates only a labeled, dated peg estimate', () => {
  const model = rates({ 'USD/INR': { value: usd }, 'EUR/INR': { status: 'loading' } });
  assert.equal(model['USD/INR'].status, 'Daily reference');
  assert.equal(model['OMR/INR'].status, 'Peg estimate');
  assert.equal(model['OMR/INR'].date, usd.date);
  assert.equal(model['OMR/INR'].rate.rate, usd.rate * 2.6008);
  assert.equal(model['EUR/INR'].rate, null);
  assert.equal(model['EUR/INR'].status, 'Checking');
  assert.equal(model['GBP/INR'].status, 'Unavailable');
});

test('same-date direct OMR wins, expired USD cannot be shown or supply a peg', () => {
  const withDirect = rates({ 'USD/INR': { value: usd },
    'OMR/INR': { value: { base: 'OMR', quote: 'INR', rate: 230, date: usd.date } } });
  assert.equal(withDirect['OMR/INR'].rate.rate, 230);
  assert.equal(withDirect['OMR/INR'].rate.pegDerived, undefined);
  const old = rates({ 'USD/INR': { value: { ...usd, date: '2026-11-30' } } });
  assert.equal(old['USD/INR'].rate, null);
  assert.equal(old['OMR/INR'].rate, null);
});

test('a retained or missed-fixing rate stays visibly dated without affecting siblings', () => {
  assert.equal(rates({ 'USD/INR': { value: usd, error: 'offline' } })['USD/INR'].status, 'Last available');
  const old = rates({ 'USD/INR': { value: { ...usd, date: '2026-12-02' } } });
  assert.equal(old['USD/INR'].status, 'Last available');
  assert.equal(old['USD/INR'].date, '2026-12-02');
  assert.equal(old['GBP/INR'].status, 'Unavailable');
});

test('only up to three dated upcoming verified events survive, sorted by date', () => {
  const item = date => ({ id: date, startDate: date, endDate: date,
    authority: 'Fixture authority', sourceUrl: 'https://example.invalid/', verification: 'CONFIRMED_SCHEDULE' });
  const rows = [item('2026-12-12'), item('2026-12-11'), item('2026-12-10'), item('2026-12-09'), item('2026-12-01'),
    { ...item('2026-12-05'), verification: 'TENTATIVE' }, { ...item('2026-12-06'), sourceUrl: null }];
  assert.deepEqual(selectTodayEvents(rows, now).map(row => row.id), ['2026-12-09','2026-12-10','2026-12-11']);
});

test('the plot shows valid, distinct fixing dates only, refusing conflicting duplicates', () => {
  const row = (date, rate = 88) => ({ date, rate });
  assert.deepEqual(todayHistoryPoints([row('2026-12-03'), row('2026-12-01'), row('2026-12-02'),
    row('2026-12-01', 89), row('2026-12-02'), row('2026-12-03', -1), row('2026-12-07'),
    row('2026-11-29'), row('2026-11-31'), null], now), [row('2026-12-02'), row('2026-12-03')]);
});
