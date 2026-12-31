import { addCalendarDays } from '../utils/dateKey.js';
import { upAheadDateKey, upAheadEventBounds, upAheadEventDayKey } from './upAheadLifecycle.js';
import { findPlace } from './upAheadPlaces.js';
import { SEVERITIES, groupMembers } from './upAheadGrouping.js';

// Each tab's own filters. A field's `of` lists every choice an item belongs to;
// an empty list means that the source does not say.
const textOf = item => `${item.title || ''} ${item.description || item.summary || ''}`;
const matching = (rules, text) => Object.entries(rules).filter(([, rule]) => rule.test(text)).map(([id]) => id);

const LANGUAGES = {
  ta: ['Tamil', /\b(?:tamil|kollywood)\b/i], ml: ['Malayalam', /\b(?:malayalam|mollywood)\b/i], te: ['Telugu', /\btelugu\b/i],
  hi: ['Hindi', /\b(?:hindi|bollywood)\b/i], kn: ['Kannada', /\b(?:kannada|sandalwood)\b/i], bn: ['Bengali', /\bbengali\b/i],
  mr: ['Marathi', /\bmarathi\b/i], en: ['English', /\b(?:hollywood|english)\b/i],
};
const PLATFORMS = {
  netflix: ['Netflix', /\bnetflix\b/i], prime: ['Prime Video', /\b(?:amazon )?prime(?: video)?\b/i], hotstar: ['JioHotstar', /\b(?:jio ?)?hotstar\b/i],
  zee5: ['ZEE5', /\bzee ?5\b/i], sonyliv: ['SonyLIV', /\bsony ?liv\b/i], sunnxt: ['Sun NXT', /\bsun ?nxt\b/i], aha: ['aha', /\baha\b/i],
  appletv: ['Apple TV+', /\bapple tv\b/i], manoramamax: ['ManoramaMAX', /\bmanorama[ -]?max\b/i],
};
const FORMATS = {
  cinema: ['In cinemas', /\b(?:theat(?:re|er)s?|theatrical(?:ly)?|cinemas?|box office|big screen)\b/i],
  streaming: ['Streaming', /\b(?:ott|stream(?:s|ing)?|digital (?:premiere|release))\b/i],
};
const EVENT_TYPES = {
  music: ['Music', /\b(?:concert|music(?:al)?|kutcher[iy]|gig|band|singer|orchestra|jazz|dj|raga|sangeeth?a?m?|carnatic|hindustani)\b/i],
  stage: ['Theatre, dance and comedy', /\b(?:play|theat(?:re|er)|drama|dance|bharath?anath?yam|ballet|comedy|stand-?up)\b/i],
  talks: ['Talks and books', /\b(?:talk|discussion|seminar|lecture|conference|summit|panel|book|author|literature|literary|poetry|meeting)\b/i],
  workshops: ['Workshops and classes', /\b(?:workshop|bootcamp|course|class(?:es)?|training|masterclass|hackathon|diy|yoga|making|painting)\b/i],
  art: ['Exhibitions and art', /\b(?:exhibition|expo|gallery|art|photography|museum|biennale|craft)\b/i],
  fairs: ['Festivals and fairs', /\b(?:festival|fair|mela|carnival|market|bazaar|celebrations?|utsav\w*)\b/i],
  social: ['Food and parties', /\b(?:food|dinner|lunch|brunch|buffet|feast|tasting|bar|part(?:y|ies)|ladies night|(?:christmas|x-?mas|new year(?:'s)?) eve)\b/i],
  films: ['Films', /\b(?:movies?|film|screening|documentary)\b/i],
  sports: ['Sports', /\b(?:match|tournament|marathon|run|cricket|football|badminton|tennis|chess|league|cup|vs)\b/i],
};
const PRICES = {
  free: ['Free', /\b(?:free (?:entry|admission|event|to attend)|(?:entry|admission)(?: is)?[ :]+free|no (?:entry|admission) fee)\b/i],
  paid: ['Paid', /(?:₹|\brs\.? ?|\binr ?|\bomr ?)\d|\b(?:tickets? (?:from|start|priced|at|cost)|participation fee|entry fee of)\b/i],
};
const ALERT_TYPES = {
  storm: ['Rain, storms and floods', /\b(?:rain\w*|flood\w*|cyclon\w*|thunder\w*|lightning|storms?|squall|hail\w*|cloudburst)\b/i],
  heat: ['Heat', /\b(?:heat ?waves?|heat|hot day)\b/i],
  cold: ['Cold, fog and snow', /\b(?:fog|cold|frost|snow\w*|avalanche)\b/i],
  sea: ['Wind and sea', /\b(?:winds?|gale|high waves?|swell|rough seas?|tide|tsunami|fishermen|dust)\b/i],
  ground: ['Earthquake, landslide and fire', /\b(?:earthquake|landslides?|(?:forest|wild) ?fires?)\b/i],
};
const SERVICES = {
  power: ['Power', /\b(?:power|electricity|electrical|load shedding)\b/i],
  water: ['Water', /\bwater\b/i],
  traffic: ['Traffic and transport', /\b(?:traffic|roads?|lanes?|diversions?|highway|flyover|metro|bus(?:es)?|trains?|airport|carriageway|truck)\b/i],
};
// The civic notices carry their own kind.
const KIND_OF_SERVICE = { power: 'power', water: 'water', road: 'traffic', transport: 'traffic' };

const labels = rules => Object.fromEntries(Object.entries(rules).map(([id, [label]]) => [id, label]));
const rulesOf = rules => Object.fromEntries(Object.entries(rules).map(([id, [, rule]]) => [id, rule]));
const read = (rules, text) => matching(rulesOf(rules), text);
const isListing = item => item.sourceGroup === 'tmdb';

const servicesOf = item => {
  if (item.kind && KIND_OF_SERVICE[item.kind]) return [KIND_OF_SERVICE[item.kind]];
  if (item.kind) return [];
  // The headline decides: a road notice can mention the water board's work.
  const named = read(SERVICES, item.title || '');
  return named.length ? named : read(SERVICES, textOf(item));
};
const orOther = values => (values.length ? values : ['other']);

const atLeast = item => SEVERITIES.slice(0, SEVERITIES.indexOf(item.severity) + 1).map(name => name.toLowerCase());

const weekday = key => new Date(`${key}T00:00:00Z`).getUTCDay();
function daysOf(item, now) {
  const first = upAheadDateKey(item);
  if (!first) return [];
  const { end } = upAheadEventBounds(item);
  const last = (end && upAheadEventDayKey(end - 1, item)) || first;
  const today = upAheadEventDayKey(now, item);
  // Friday and Saturday in Oman, Saturday and Sunday in India.
  const weekendStart = findPlace(item.city || item.region)?.country === 'Oman' ? 5 : 6;
  const intoWeekend = (weekday(today) - weekendStart + 7) % 7;
  const saturday = addCalendarDays(today, intoWeekend < 2 ? -intoWeekend : 7 - intoWeekend);
  const spans = { today: [today, today], weekend: [saturday < today ? today : saturday, addCalendarDays(saturday, 1)], week: [today, addCalendarDays(today, 6)] };
  return ['any', ...Object.keys(spans).filter(id => first <= spans[id][1] && last >= spans[id][0])];
}

export const TAB_FILTERS = {
  releases: {
    language: { label: 'Language', options: labels(LANGUAGES), of: item => (item.filmLanguage ? [item.filmLanguage] : read(LANGUAGES, textOf(item))), missing: 'the language' },
    format: { label: 'Where', options: labels(FORMATS), missing: 'cinema or streaming',
      of: item => item.releaseFormats || [...new Set([...read(FORMATS, textOf(item)), ...(read(PLATFORMS, textOf(item)).length ? ['streaming'] : [])])] },
    platform: { label: 'Platform', options: labels(PLATFORMS), of: item => read(PLATFORMS, isListing(item) ? (item.platforms || []).join(', ') : textOf(item)), missing: 'a platform' },
  },
  events: {
    type: { label: 'Type', options: { ...labels(EVENT_TYPES), other: 'Other' },
      of: item => orOther(item.category === 'sports' ? ['sports'] : read(EVENT_TYPES, `${item.eventType || ''} ${item.title || ''}`)) },
    when: { label: 'When', options: { today: 'Today', weekend: 'This weekend', week: 'Next 7 days' }, of: daysOf },
    price: { label: 'Price', options: labels(PRICES), of: item => read(PRICES, textOf(item)).slice(0, 1), missing: 'a price' },
  },
  alerts: {
    type: { label: 'Type', options: { ...labels(ALERT_TYPES), service: 'Power, water and traffic', other: 'Other' },
      of: item => {
        const weather = read(ALERT_TYPES, item.hazard || (item.kind && item.kind !== 'weather' ? '' : item.title || ''));
        return orOther([...weather, ...(!weather.length && servicesOf(item).length ? ['service'] : [])]);
      } },
    severity: { label: 'Minimum severity', options: { moderate: 'Moderate', severe: 'Severe', extreme: 'Extreme' }, of: atLeast, missing: 'an official severity' },
  },
  holidays: {
    kind: { label: 'Type', options: { public: 'Public holidays', bank: 'Bank holidays', festival: 'Festivals' }, of: item => item.holidayKinds || [] },
  },
  civics: {
    type: { label: 'Type', options: { ...labels(SERVICES), other: 'Other' }, of: item => orOther(servicesOf(item)) },
  },
};

/** The tab's saved choices, with "all" for anything missing or unknown. */
export function tabFilters(upAhead, tab) {
  const saved = upAhead?.filters?.[tab] || {};
  return Object.fromEntries(Object.entries(TAB_FILTERS[tab]).map(([field, { options }]) =>
    [field, Object.hasOwn(options, saved[field]) ? saved[field] : 'all']));
}

/** Items that match, and how many were left out because the source does not say. */
export function applyTabFilters(tab, items, filters, now = Date.now()) {
  const active = Object.entries(TAB_FILTERS[tab]).filter(([field]) => filters[field] !== 'all');
  if (!active.length) return { items: items || [], unstated: {} };
  const unstated = {};
  const shown = (items || []).filter(item => {
    const results = active.map(([field, rule]) => {
      // A grouped card matches when any of its listings does.
      const values = groupMembers(item).flatMap(member => rule.of(member, now));
      return { missing: !values.length && rule.missing, ok: values.includes(filters[field]) };
    });
    const silent = results.filter(row => row.missing);
    if (silent.length && results.every(row => row.ok || row.missing)) unstated[silent[0].missing] = (unstated[silent[0].missing] || 0) + 1;
    return results.every(row => row.ok);
  });
  return { items: shown, unstated };
}
