// The Main page story ranking. Main keeps today's ranking; this one shows only after "Try the new story ranking" in Settings (see ../newMainRanking).
// read (event, place, day) -> group -> importance -> section adapter -> repeats, with a trace at every step.
import { ADAPTERS, rankSection } from './adapters.js';
import { dateStory } from './dates.js';
import { classifyEvent } from './eventFamilies.js';
import { groupReadings } from './grouping.js';
import { rateImportance } from './importance.js';
import { locateStory } from './places.js';
import { removeRepeats } from './repeats.js';
import { storyText } from './text.js';
import { newsIdentityKey } from '../newsStoryIdentity.js';

const NEAR = { muscat: 'OM', local: 'OM', india: 'IN', tn: 'IN', chennai: 'IN', trichy: 'IN' };
const stampOf = story => (typeof story.publishedAt === 'number' ? story.publishedAt : Date.parse(story.publishedAt)) || 0;

/** What one report says: its event, place and day. */
export function readStory(raw, feeds = [raw.section].filter(Boolean)) {
  const story = { ...raw, publishedAt: stampOf(raw), section: raw.section || feeds[0] };
  const text = storyText(story);
  const where = locateStory(text, story, { near: NEAR[feeds.find(feed => NEAR[feed])] || '' });
  const event = classifyEvent(text, story, { countries: new Set(where.title.map(place => place.country)).size });
  const when = dateStory(text, story);
  return { id: newsIdentityKey(story), story, feeds, text, event, where, when, trace: [...event.trace, ...where.trace, ...when.trace] };
}

/** `sections`: { world: [...], india: [...], tn: [...], trichy: [...], muscat: [...], topStories: [...], … } as published. */
export function rankMainStories(sections, { now = Date.now(), maxAgeHours = Math.max(...Object.values(ADAPTERS).map(adapter => adapter.maxAgeHours)) + 12 } = {}) {
  const feedsOf = new Map();
  const wanted = new Set(Object.values(ADAPTERS).flatMap(adapter => adapter.feeds));
  for (const [feed, rows] of Object.entries(sections || {})) {
    if (!wanted.has(feed)) continue;
    for (const row of Array.isArray(rows) ? rows : []) {
      if (!row?.title || now - stampOf(row) > maxAgeHours * 3_600_000) continue;
      const id = newsIdentityKey(row);
      if (!feedsOf.has(id)) feedsOf.set(id, { row, feeds: [] });
      if (!feedsOf.get(id).feeds.includes(feed)) feedsOf.get(id).feeds.push(feed);
    }
  }
  const readings = [...feedsOf.values()].map(({ row, feeds }) => readStory({ ...row, section: feeds[0] }, feeds));
  const groups = groupReadings(readings);
  groups.forEach((group, at) => {
    group.id = `event-${at + 1}`;
    const toll = group.members.map(member => member.event.toll).sort((a, b) => Number(b.stated) - Number(a.stated) || b.dead - a.dead)[0];
    for (const member of group.members) member.importance = rateImportance(member, { publishers: group.publishers.length, toll: { ...toll, hurt: Math.max(...group.members.map(row => row.event.toll.hurt)) } });
  });
  const ranked = {};
  const dropped = {};
  for (const adapter of Object.values(ADAPTERS)) {
    const result = rankSection(adapter, groups, now);
    ranked[adapter.id] = { show: adapter.show, rows: result.rows };
    dropped[adapter.id] = result.dropped;
  }
  const onMain = Object.fromEntries(Object.entries(ranked).filter(([id]) => ADAPTERS[id].onMain));
  const { shown, hidden } = removeRepeats(onMain);
  return { now, readings, groups, ranked, dropped, shown, hidden };
}
