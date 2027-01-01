// How much a story matters, 0 to 100, the same for every section.
import settings from './settings/importance.json' with { type: 'json' };
import { firstWording } from './text.js';
import { trace } from './trace.js';

const FILE = { file: 'importance.json', version: settings.version };
const PAGES = settings.pages.map(page => ({ ...page, pattern: new RegExp(page.url, 'i') }));
const clamp = value => Math.max(0, Math.min(100, value));

/** `publishers`: separate newsrooms in the story's group. `toll`: the group's highest stated toll. */
export function rateImportance(reading, { publishers = 1, toll = reading.event.toll } = {}) {
  const { text: { title }, event: { family } } = reading;
  const steps = [];
  const add = (rule, detail, points) => { if (points) steps.push(trace('importance', FILE, rule, detail, Math.round(points * 10) / 10)); return points; };
  const base = settings.base[family.id] ?? settings.base.other;
  let score = add('kind of event', family.id, base);

  const { scale } = settings;
  if (scale.families.includes(family.id)) {
    const dead = toll.stated ? toll.dead : 0;
    if (dead >= scale.deathsFrom) {
      let target = Math.max(score, scale.deathFloor) + Math.min(scale.deathCap, scale.pointsPerDoubling * Math.log2(dead / scale.deathsFrom + 1));
      target = dead >= scale.massDeaths ? Math.max(target, scale.massFloor) : Math.max(score, Math.min(target, scale.belowMassCap));
      score += add('deaths', String(dead), target - score);
    } else if (toll.hurt >= scale.injuredFrom) score += add('people hurt or in danger', String(toll.hurt), scale.injuredPoints);
  }
  if (reading.event.weak) score += add('kind read only from the summary', '', settings.weakEvidence);
  const url = String(reading.story?.url || '');
  const page = PAGES.find(({ pattern }) => pattern.test(url));
  if (page) score += add(page.id, '', page.points);
  const { frontPage } = settings;
  if (reading.feeds?.includes(frontPage.feed) && reading.feeds.some(feed => frontPage.besides.includes(feed))) score += add("on the publisher's front page", '', frontPage.points);
  for (const { words, points, minBase } of settings.reach) {
    const found = base >= minBase && firstWording(words, title);
    if (found) { score += add('reach', found.text, points); break; }
  }
  for (const { id, families = [], kinds = [], notKinds, words, points } of settings.adjust) {
    const fits = families.includes(family.id) || kinds.includes(family.kind) || Boolean(notKinds && !notKinds.includes(family.kind));
    const found = fits && firstWording(words, title);
    if (found) score += add(id, `"${found.text}"`, points);
  }
  const { pointsPerDoubling, cap, weakBelow, weakKindsShare } = settings.publishers;
  const spread = Math.min(cap, pointsPerDoubling * Math.log2(Math.max(1, publishers))) * (base < weakBelow ? weakKindsShare : 1);
  score += add('separate publishers', String(publishers), spread);
  if (family.id === 'opinion' && score > settings.essayCap) score += add('essays stay low', '', settings.essayCap - score);
  add('points end at 100', '', clamp(score) - score);
  return { level: Math.round(clamp(score)), base, trace: steps };
}

/** Newer is better, but never more than the kind of event. */
export function freshnessPoints(publishedAt, now) {
  const hours = Math.max(0, (now - Number(publishedAt)) / 3_600_000);
  return Math.round(settings.freshness.points * 0.5 ** (hours / settings.freshness.halfLifeHours) * 10) / 10;
}

export const IMPORTANCE_SETTINGS = FILE;
