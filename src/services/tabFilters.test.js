import { describe, expect, it } from 'vitest';
import { TAB_FILTERS, applyTabFilters, tabFilters } from './tabFilters.js';
import { createSettingsBackup } from '../utils/settingsBackup.js';
import { DEFAULT_SETTINGS } from '../utils/storage.js';

const NOW = Date.parse('2026-12-22T06:00:00Z'); // Tuesday
const show = (tab, items, filters) => applyTabFilters(tab, items, { ...tabFilters({}, tab), ...filters }, NOW).items.map(item => item.title);
const day = (title, eventDateKey, extra = {}) => ({ title, eventDateKey, date: eventDateKey, city: 'Chennai', category: 'events', ...extra });

describe('saved tab filters', () => {
  it('reads saved choices and treats missing or unknown ones as all', () => {
    expect(tabFilters({}, 'releases')).toEqual({ language: 'all', format: 'all', platform: 'all' });
    expect(tabFilters({ filters: { releases: { language: 'ta', format: 'gone', platform: 'toString' } } }, 'releases'))
      .toEqual({ language: 'ta', format: 'all', platform: 'all' });
  });

  it('keeps every filter in a settings backup and rejects unknown values', () => {
    const filters = Object.fromEntries(Object.entries(TAB_FILTERS).map(([tab, fields]) =>
      [tab, Object.fromEntries(Object.entries(fields).map(([field, { options }]) => [field, Object.keys(options)[0]]))]));
    const backup = value => createSettingsBackup({ ...DEFAULT_SETTINGS, upAhead: { ...DEFAULT_SETTINGS.upAhead, filters: value } }).settings.upAhead.filters;
    expect(backup(filters)).toEqual(filters);
    expect(backup({ events: { type: 'music', when: 'someday' } })).toEqual({ events: { type: 'music' } });
  });
});

describe('releases', () => {
  const film = { title: 'Film', sourceGroup: 'tmdb', filmLanguage: 'ml', releaseFormats: ['cinema', 'streaming'], platforms: ['Amazon Prime Video'], description: 'Malayalam film. A Tamil family moves to Kochi.' };
  const news = { title: 'New Tamil film to release in theatres on December 25' };
  it('uses the film’s own facts, and the wording only for news', () => {
    expect(show('releases', [film, news], { language: 'ta' })).toEqual([news.title]);
    expect(show('releases', [film, news], { language: 'ml' })).toEqual(['Film']);
    expect(show('releases', [film, news], { format: 'cinema' })).toEqual(['Film', news.title]);
    expect(show('releases', [film, news], { platform: 'prime' })).toEqual(['Film']);
  });
  it('finds ManoramaMAX in its usual spellings, and only there', () => {
    const titles = ['Sidhu streaming on ManoramaMAX from December 24', 'Milan OTT release: Manorama Max premiere', 'Kerala web series streams on manoramaMAX', 'Manorama-Max to stream Mayan'];
    const others = ['Mayan to stream on JioHotstar', 'Manorama reports a new release', 'Max premieres a new series'];
    expect(show('releases', [...titles, ...others].map(title => ({ title })), { platform: 'manoramamax' })).toEqual(titles);
    // A platform is a streaming release even when the headline does not say OTT.
    expect(show('releases', [{ title: 'Milan premieres on ManoramaMAX' }], { format: 'streaming' })).toHaveLength(1);
    expect(tabFilters({ filters: { releases: { platform: 'manoramamax' } } }, 'releases').platform).toBe('manoramamax');
  });
  it('counts what a source does not state instead of guessing', () => {
    const result = applyTabFilters('releases', [film, { title: 'Release date fixed: December 25' }], { language: 'ml', format: 'all', platform: 'all' }, NOW);
    expect(result.items).toEqual([film]);
    expect(result.unstated).toEqual({ 'the language': 1 });
  });
});

describe('events', () => {
  it('filters by type, using the calendar’s own type first', () => {
    const rows = [day('Ryosuke Kiyasu', '2026-12-26', { eventType: 'Music' }), day('Yoga workshop', '2026-12-26'), day('Sisters meet', '2026-12-26')];
    expect(show('events', rows, { type: 'music' })).toEqual(['Ryosuke Kiyasu']);
    expect(show('events', rows, { type: 'workshops' })).toEqual(['Yoga workshop']);
    expect(show('events', [...rows, day('Christmas Eve Dinner at Mercato', '2026-12-24')], { type: 'social' })).toEqual(['Christmas Eve Dinner at Mercato']);
    expect(show('events', rows, { type: 'other' })).toEqual(['Sisters meet']);
  });
  it('knows the local weekend and events that run over several days', () => {
    const rows = [day('Tue', '2026-12-22'), day('Fri', '2026-12-25'), day('Sat', '2026-12-26'), day('Oman Fri', '2026-12-25', { city: 'Muscat' }),
      day('Long', '2026-12-10', { eventDateEndKey: '2027-01-10' }), day('Next week', '2026-12-30')];
    expect(show('events', rows, { when: 'weekend' })).toEqual(['Sat', 'Oman Fri', 'Long']);
    expect(show('events', rows, { when: 'today' })).toEqual(['Tue', 'Long']);
    expect(show('events', rows, { when: 'week' })).toEqual(['Tue', 'Fri', 'Sat', 'Oman Fri', 'Long']);
    const sunday = applyTabFilters('events', [day('Sat', '2026-12-26'), day('Sun', '2026-12-27')], { type: 'all', when: 'weekend', price: 'all' }, Date.parse('2026-12-27T06:00:00Z'));
    expect(sunday.items.map(item => item.title)).toEqual(['Sun']);
  });
  it('calls an event free or paid only when the source says so', () => {
    const rows = [day('A', '2026-12-26', { description: 'Entry is free for all' }), day('B', '2026-12-26', { description: 'Tickets from ₹499' }), day('Free Fire finals', '2026-12-26')];
    expect(show('events', rows, { price: 'free' })).toEqual(['A']);
    expect(applyTabFilters('events', rows, { type: 'all', when: 'all', price: 'paid' }, NOW)).toMatchObject({ items: [rows[1]], unstated: { 'a price': 1 } });
  });
});

describe('alerts, holidays and civics', () => {
  const fog = { title: 'Dense Fog warning for Amritsar', hazard: 'Dense Fog', severity: 'Severe', category: 'weather_alerts' };
  const rain = { title: 'Heavy rain expected in Chennai', category: 'weather_alerts' };
  const cut = { title: 'Scheduled maintenance', kind: 'power' };
  it('filters alerts by type and minimum severity, and counts unrated ones', () => {
    expect(show('alerts', [fog, rain, cut], { type: 'cold' })).toEqual([fog.title]);
    expect(show('alerts', [fog, rain, cut], { type: 'storm' })).toEqual([rain.title]);
    expect(show('alerts', [fog, rain, cut], { type: 'service' })).toEqual([cut.title]);
    expect(show('alerts', [fog, rain, cut], { severity: 'moderate' })).toEqual([fog.title]);
    expect(applyTabFilters('alerts', [fog, rain, cut], { type: 'all', severity: 'extreme' }, NOW)).toMatchObject({ items: [], unstated: { 'an official severity': 2 } });
  });
  it('keeps a grouped card when any of its warnings matches', () => {
    const card = { ...fog, severity: 'Moderate', groupedListings: [{ ...fog, severity: 'Moderate' }, fog] };
    expect(show('alerts', [card], { severity: 'severe' })).toEqual([fog.title]);
    expect(show('alerts', [card], { severity: 'extreme' })).toEqual([]);
  });
  it('filters holidays and civic notices', () => {
    expect(show('holidays', [{ title: 'Republic Day', holidayKinds: ['public', 'bank'] }, { title: 'Holi', holidayKinds: ['bank', 'festival'] }], { kind: 'festival' })).toEqual(['Holi']);
    const lane = { title: 'Lane closure on Ring Road', description: 'Closed for Delhi Jal Board water work.' };
    expect(show('civics', [cut, lane, { title: 'Water supply cut', category: 'civic' }], { type: 'water' })).toEqual(['Water supply cut']);
    expect(show('civics', [cut, lane], { type: 'traffic' })).toEqual([lane.title]);
    expect(show('civics', [cut, lane], { type: 'power' })).toEqual([cut.title]);
  });
});
