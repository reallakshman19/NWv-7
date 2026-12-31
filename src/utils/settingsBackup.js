import { DEFAULT_SETTINGS } from './storage.js';
import { AREA_MAX, offerStoreIds } from '../services/offerFilters.js';
import { OFFER_CATEGORIES, OFFER_TYPES } from './offerCategories.js';
import { UP_AHEAD_TABS } from '../services/upAheadTabPlaces.js';
import { EVENT_ORDERS } from '../services/upAheadEventOrder.js';
import { TAB_FILTERS } from '../services/tabFilters.js';
import { LANGUAGE_CODES } from '../i18n/language.js';
import { MARKET_VISIBILITY_CONTROLS } from '../config/settings_market.js';

const FORMAT = 'newsnweather-settings';
const VERSION = 1;
export const SETTINGS_BACKUP_MAX_BYTES = 256 * 1024;

const bool = value => typeof value === 'boolean';
const between = (min, max, decimals = false) => value => Number.isFinite(value) &&
  (decimals || Number.isInteger(value)) && value >= min && value <= max;
const oneOf = (...choices) => value => choices.includes(value);
const textList = value => Array.isArray(value) && value.length <= 256 &&
  value.every(item => typeof item === 'string' && item.length <= 160 && [...item].every(char => char >= ' ' && char !== '\u007f'));
const group = (name, fields, test = bool) => fields.map(field => [`${name}.${field}`, test]);
const homeZone = oneOf('Chennai', 'Trichy', 'Muscat', 'chennai', 'trichy', 'muscat');

// Only settings with an explicit portable contract can cross this boundary.
// Keys, URLs, account/browser state, feeds and positions never enter the preview.
const rules = [
  ['uiMode', oneOf('timeline', 'classic', 'newspaper')],
  ['homeExecution', oneOf('adaptive','parallel','on-demand')],
  ['theme', oneOf('dark', 'light')],
  ['language', oneOf(...LANGUAGE_CODES)],
  ['fontSize', between(14, 34)],
  ['customSortTopStories', bool],
  ['enableCache', bool],
  ['strictFreshness', bool],
  ['hideOlderThanHours', between(1, 168)],
  ['enableNewScoring', bool],
  ['enableProximityScoring', bool],
  ['maxTopicPercent', between(1, 100)],
  ['maxGeoPercent', between(1, 100)],
  ['boostLocalStories', bool],
  ['topWebsitesOnly', bool],
  ['editorialPolicies.enabled', bool],
  ['weather.tempUnit', oneOf('celsius', 'fahrenheit')],
  ['weather.homeCity', homeZone],
  ...group('weather', ['showHumidity', 'showWind']),
  ...group('weather.models', Object.keys(DEFAULT_SETTINGS.weather.models)),
  ...group('newsSources', Object.keys(DEFAULT_SETTINGS.newsSources)),
  ...Object.keys(DEFAULT_SETTINGS.sections).flatMap(section => [
    [`sections.${section}.enabled`, bool],
    [`sections.${section}.count`, between(1, 100)]
  ]),
  ...group('sectionKeywords', Object.keys(DEFAULT_SETTINGS.sections), textList),
  ...group('buzzRegionKeywords', Object.keys(DEFAULT_SETTINGS.buzzRegionKeywords), textList),
  ...group('hub', ['order', 'hidden', 'shown', 'hiddenSubs', 'favourites'], textList),
  ['feedBlockedKeywords', textList],
  ...group('storyDeduplication', ['similarityThreshold', 'secondarySimilarityThreshold', 'tokenOverlapThreshold', 'strongTokenOverlapThreshold'], between(0, 1, true)),
  ...group('rankingWeights.impact', ['boost', 'highImpactBoost'], between(0.5, 5, true)),
  ...group('rankingWeights.geo', ['cityMatch'], between(0, 5, true)),
  ['rankingWeights.keyword.matchBoost', between(0, 5, true)],
  ['rankingWeights.freshness.decayHours', between(1, 168)],
  ['rankingWeights.trending.threshold', between(5, 20, true)],
  ['buzzRankingWeights.visual.videoBoost', between(1, 3, true)],
  ['buzzRankingWeights.trending.threshold', between(5, 20, true)],
  ...group('topicSuggestions', Object.keys(DEFAULT_SETTINGS.topicSuggestions)),
  ...group('market', MARKET_VISIBILITY_CONTROLS.map(control => control.key)),
  ...['timeline','newspaper'].flatMap(mode=>[
    [mode+'.sections',textList],
    [mode+'.excludedPublishers',textList],
    [mode+'.refreshMinutes',between(1,180)],
    [mode+'.providerMode',oneOf('auto','published','live')]
  ]),
  ['newspaper.editionSchedule',oneOf('manual','daily','twice-daily')],
  ['timeline.hours', between(1, 168)],
  ['timeline.limit', between(1, 500)],
  ['timeline.grouping', oneOf('day','hour','none')],
  ['timeline.groupEvents', bool],
  ['timeline.showImages', bool],
  ['timeline.showSummaries', bool],
  ['timeline.eventHours', between(1,168)],
  ['timeline.historyDepth', between(1,50)],
  ['timeline.similarity', between(.7,1,true)],
  ['newspaper.hours', between(1,168)],
  ['newspaper.retentionDays', between(1,30)],
  ['newspaper.diversity', between(0,1,true)],
  ['newspaper.rankingWeight', between(0,1,true)],
  ['newspaper.similarity', between(.7,1,true)],
  ['newspaper.enableImages', bool],
  ['newspaper.editorialRanking', oneOf('publisher','classic','chronological')],
  ...group('newspaper', ['headlinesCount', 'leadsCount', 'briefsCount'], between(1, 100)),
  ['upAhead.locations', textList],
  ...group('upAhead.tabs', Object.keys(UP_AHEAD_TABS), textList),
  ...Object.entries(TAB_FILTERS).flatMap(([tab, fields]) => Object.entries(fields)
    .map(([field, { options }]) => [`upAhead.filters.${tab}.${field}`, oneOf('all', ...Object.keys(options))])),
  ['upAhead.eventOrder', oneOf(...Object.keys(EVENT_ORDERS))],
  ['upAhead.offers.type', oneOf('all', ...Object.keys(OFFER_TYPES))],
  ['upAhead.offers.store', oneOf('all', ...offerStoreIds())],
  ['upAhead.offers.category', oneOf('all', ...Object.keys(OFFER_CATEGORIES))],
  ['upAhead.offers.area', value => value === '' || textList([value]) && value.length <= AREA_MAX],
  ...group('upAhead.categories', Object.keys(DEFAULT_SETTINGS.upAhead.categories)),
  ...group('upAhead.keywords', Object.keys(DEFAULT_SETTINGS.upAhead.keywords), textList)
];

const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);
function readPath(source, path) {
  return path.split('.').reduce((value, key) => record(value) && Object.hasOwn(value, key) ? value[key] : undefined, source);
}

function patchPath(source, path, value) {
  const [key, ...rest] = path.split('.');
  const branch = record(source) ? source : {};
  return { ...branch, [key]: rest.length ? patchPath(branch[key], rest.join('.'), value) : value };
}

function cleanSettings(source) {
  let safe = {};
  let invalid = 0;
  for (const [path, accepts] of rules) {
    const value = readPath(source, path);
    if (value === undefined) continue;
    if (accepts(value)) safe = patchPath(safe, path, value);
    else invalid += 1;
  }
  return { safe, invalid };
}

function countLeaves(value) {
  let count = 0;
  const pending = [value];
  while (pending.length) {
    const item = pending.pop();
    const keys = record(item) ? Object.keys(item) : [];
    if (!keys.length) count += 1;
    else for (const key of keys) pending.push(item[key]);
  }
  return count;
}

export function createSettingsBackup(settings) {
  return { format: FORMAT, version: VERSION, settings: cleanSettings(settings).safe };
}

export function parseSettingsBackup(text) {
  if (typeof text !== 'string' || new TextEncoder().encode(text).length > SETTINGS_BACKUP_MAX_BYTES) {
    throw Error('The backup file is larger than 256 KB.');
  }
  let data;
  try { data = JSON.parse(text); } catch { throw Error('This file is not valid JSON.'); }
  if (!record(data)) throw Error('This file is not a NewsnWeather settings backup.');
  if (Object.hasOwn(data, 'format') && ((data.format !== FORMAT && !(typeof data.format === 'string' && /^nw(?:v)?-?\d+-settings$/i.test(data.format))) || data.version !== VERSION)) {
    throw Error('This backup format or version is not supported.');
  }
  const wrapped = Object.hasOwn(data, 'settings');
  const source = wrapped ? data.settings : data;
  if (!record(source) || (Object.hasOwn(data, 'format') && !wrapped)) {
    throw Error('This file does not contain a settings object.');
  }
  const { safe, invalid } = cleanSettings(source);
  if (!Object.keys(safe).length) throw Error('This file contains no supported preferences to restore.');
  // Counts only; never keep the original payload or display unexpected fields.
  return {
    settings: safe,
    ignored: countLeaves(source) - countLeaves(safe) + (wrapped
      ? Object.keys(data).filter(key => !['settings', 'format', 'version'].includes(key)).length : 0),
    invalid,
  };
}

export function previewSettingsRestore(settings, imported) {
  let nextSettings = settings;
  const changes = [];
  for (const [path, accepts] of rules) {
    const desired = readPath(imported, path);
    if (!accepts(desired)) continue;
    const previous = readPath(settings, path);
    const before = accepts(previous) ? previous : undefined;
    if (JSON.stringify(before) === JSON.stringify(desired)) continue;
    changes.push({ path, before, after: desired });
    nextSettings = patchPath(nextSettings, path, desired);
  }
  return { changes, nextSettings };
}
