import { describe, expect, it } from 'vitest';
import { isUrgentNotice, mixShops, orderAlerts } from './upAheadListOrder.js';

const now = Date.parse('2026-12-24T06:00:00Z'), HOUR = 3_600_000;
const window = (from, to, precision = 'time') => [{ startAt: now + from * HOUR, endAt: now + to * HOUR, precision }];
const notice = (id, extra = {}) => ({ id, kind: 'road', title: id, impactWindows: [], ...extra });

describe('order of alerts', () => {
  it('puts warnings and notices for today first and keeps everything', () => {
    const rows = [notice('court news'), notice('power cut today', { kind: 'power', impactWindows: window(-3, 3, 'day') }), notice('road next week', { impactWindows: window(150, 160) }),
      { id: 'heavy rain', category: 'weather_alerts', title: 'Heavy rain' }, { id: 'severe', category: 'alerts', title: 'Severe', severity: 'Severe' },
      notice('sea state', { kind: 'weather' }), notice('road closed now', { impactWindows: window(-1, 1) })];
    const result = orderAlerts(rows, now);
    expect(result.items.map(row => row.id)).toEqual(['power cut today', 'heavy rain', 'severe', 'sea state', 'road closed now', 'court news', 'road next week']);
    expect(result.urgent).toBe(5);
  });
  it('does not call a lifted, postponed or ended notice urgent', () => {
    expect(isUrgentNotice(notice('lifted', { kind: 'weather', status: 'resolved' }), now)).toBe(false);
    expect(isUrgentNotice(notice('postponed', { kind: 'safety', status: 'postponed' }), now)).toBe(false);
    expect(isUrgentNotice(notice('ended', { kind: 'weather', impactWindows: window(-5, -1) }), now)).toBe(false);
  });
});

describe('order of offers', () => {
  it('takes one from each shop in turn, flyers first, and keeps every offer', () => {
    const rows = ['a1', 'a2', 'a3', 'b1', 'c1', 'b2'].map(id => ({ id, retailerId: id[0] })).concat({ id: 'f1', retailerId: 'z', kind: 'flyer' });
    expect(mixShops(rows).map(row => row.id)).toEqual(['f1', 'a1', 'b1', 'c1', 'a2', 'b2', 'a3']);
    expect(mixShops([])).toEqual([]);
  });
});
