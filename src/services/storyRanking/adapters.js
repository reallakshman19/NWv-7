// One adapter per section: which feeds it reads, which places it accepts, what it raises, how much it shows.
import settings from './settings/adapters.json' with { type: 'json' };
import { freshnessPoints } from './importance.js';
import { holds, namedPlace } from './places.js';
import { trace } from './trace.js';

const FILE = { file: 'adapters.json', version: settings.version };

function resolve(definition) {
  const { extends: parent, ...own } = definition;
  return parent ? { ...resolve(settings[parent]), ...own } : own;
}
export const ADAPTERS = Object.fromEntries(Object.entries(settings.sections).map(([id, definition]) => [id, { id, ...resolve(definition) }]));

const COUNTRY = { India: 'IN', Oman: 'OM' };
const placeOf = name => namedPlace(name, COUNTRY[name]) || namedPlace(name);

/** Does the story belong in this section? { ok, tier, reason }; tier 0 is the closest place. */
export function checkPlace(adapter, where) {
  const rule = adapter.place;
  if (!rule) return { ok: true, tier: 0, reason: 'no place check' };
  const evidence = where.title.length ? [...where.title, ...where.pointers.filter(place => !where.title.includes(place))] : where.dateline && where.summary.length ? [where.dateline, ...where.summary.slice(0, 2)] : where.summary.length ? where.summary : where.section ? [where.section] : [];
  if (rule.accept) {
    const inside = evidence.map(place => rule.accept.findIndex(name => holds(placeOf(name), place))).filter(tier => tier >= 0);
    // The publisher's own city page is proof that its city is concerned.
    const section = where.section ? rule.accept.findIndex(name => holds(placeOf(name), where.section)) : -1;
    if (inside.length) return { ok: true, tier: Math.min(...inside), reason: `${evidence.find(place => holds(placeOf(rule.accept[Math.min(...inside)]), place)).name} is in ${rule.accept[Math.min(...inside)]}` };
    // "Muscat: ..." is written by a newsroom there about a matter there, even when the headline names Kenya.
    const lead = where.dateline ? rule.accept.findIndex(name => holds(placeOf(name), where.dateline)) : -1;
    if (lead >= 0 && !where.title.some(place => place.country !== where.dateline.country && place.kind !== 'country')) return { ok: true, tier: rule.accept.length - 1, reason: `written from ${where.dateline.name}` };
    // A city page reports on its city, whatever else the headline names.
    if (where.cityPage && section >= 0) return { ok: true, tier: section, reason: `publisher's ${where.cityPage.name} page` };
    if (!evidence.length) return { ok: rule.acceptUnknown, tier: rule.accept.length - 1, reason: 'no place named' };
    // "Centre" or "India" in a Tamil Nadu report of the publisher's state page.
    if (section >= 0 && evidence.every(place => place.kind === 'country' ? place.country === placeOf(rule.accept.at(-1)).country : false)) return { ok: true, tier: section, reason: `publisher's ${where.section.name} page` };
    return { ok: false, tier: -1, reason: `about ${evidence[0].name}` };
  }
  const outside = evidence.some(place => !rule.reject.some(name => holds(placeOf(name), place)));
  if (!evidence.length) return { ok: rule.acceptUnknown, tier: 0, reason: 'no place named' };
  return outside ? { ok: true, tier: 0, reason: `names a place outside ${rule.reject.join(' and ')}` } : { ok: false, tier: -1, reason: `about ${evidence[0].name}` };
}

/** Ranks the groups for one section. Nothing is lost silently: `dropped` names the reason for each story left out. */
export function rankSection(adapter, groups, now) {
  const rows = [];
  const dropped = [];
  for (const group of groups) {
    const own = group.members.filter(member => member.feeds.some(feed => adapter.feeds.includes(feed)));
    if (!own.length) continue;
    const checked = own.map(member => ({ member, check: checkPlace(adapter, member.where), age: (now - member.story.publishedAt) / 3_600_000, drop: adapter.drop.includes(member.event.family.id) }));
    const usable = checked.filter(({ check, age, drop }) => check.ok && age <= adapter.maxAgeHours && age >= -1 && !drop);
    if (!usable.length) {
      const { member, check, drop } = checked[0];
      dropped.push({ id: member.id, event: group.id, reason: drop ? 'essay or price list' : !check.ok ? check.reason : `older than ${adapter.maxAgeHours} hours`, trace: [...member.trace, trace('place check', FILE, check.ok ? 'accepted' : 'refused', check.reason)] });
      continue;
    }
    // The card shows the clearest recent report of the event.
    const best = [...usable].sort((a, b) => a.check.tier - b.check.tier || b.member.importance.level - a.member.importance.level || a.age - b.age)[0];
    const raise = adapter.raise[best.member.event.family.id] || 0;
    const near = adapter.placeBreaksTies ? settings.placeTiePoints[best.check.tier] || 0 : 0;
    const newest = Math.max(...usable.map(({ member }) => member.story.publishedAt));
    const fresh = freshnessPoints(newest, now);
    const { level } = best.member.importance;
    const score = Math.round((level + raise + near + fresh) * 10) / 10;
    rows.push({
      id: best.member.id, event: group.id, story: best.member.story, level, score, family: best.member.event.family.id, reports: group.members.length, publishers: group.publishers.length,
      trace: [...best.member.trace, ...group.trace, ...best.member.importance.trace,
        trace('place check', FILE, 'accepted', best.check.reason),
        ...(raise ? [trace('section', FILE, `${adapter.id} raises ${best.member.event.family.id}`, '', raise)] : []),
        ...(near ? [trace('section', FILE, 'closest place', best.check.reason, near)] : []),
        trace('freshness', { file: 'importance.json', version: settings.version }, 'newest report', `${((now - newest) / 3_600_000).toFixed(1)} hours old`, fresh)],
    });
  }
  // Below the needed importance a story waits behind all the others.
  rows.sort((a, b) => Number(b.level >= adapter.minLevel) - Number(a.level >= adapter.minLevel) || b.score - a.score || (a.id < b.id ? -1 : 1));
  if (!adapter.maxPerPublisher) return { rows, dropped };
  const count = new Map();
  const [first, later] = [[], []];
  for (const row of rows) {
    const source = row.story.sourceGroup || row.story.source || '';
    const seen = count.get(source) || 0;
    (seen < adapter.maxPerPublisher ? first : later).push(row);
    count.set(source, seen + 1);
  }
  return { rows: [...first, ...later], dropped };
}

export const ADAPTER_SETTINGS = FILE;
