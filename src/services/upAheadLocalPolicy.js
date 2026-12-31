import sources from '../config/upAheadLocalSources.json';
import { matchesUpAheadLocation, matchesUpAheadLocationText, upAheadCityLocation, servesPlaces } from './upAheadLocation.js';

const normalize = value => String(value || '').toLowerCase().trim();
const itemText = item => `${item?.title || ''} ${item?.description || item?.summary || ''}`;
const hasWord = (text, word) => new RegExp(`\\b${word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(text);

// Collected directly from the authority, so its own wording is the evidence.
const OFFICIAL_NOTICES = new Set(['ndma-sachet', 'delhi-traffic']);
export const isOfficialNotice = item => OFFICIAL_NOTICES.has(item?.sourceGroup);

function host(value) {
  try { return new URL(value).hostname.toLowerCase().replace(/^www\./, ''); } catch { return ''; }
}

export function getLocalSourceDirectory(locations = ['Chennai', 'Muscat'], channel = null) {
  const selected = locations.map(normalize);
  return {
    retailers: sources.retailers.filter(row => servesPlaces(row.cities, locations)
      && (!channel || row.channels.includes(channel))),
    alerts: sources.alerts.filter(row => selected.includes(normalize(row.city))),
  };
}

// Search scope and country-level metadata alone cannot prove an alert affects a city.
export function matchesLocalAlert(item, locations) {
  // locationCanonical may come from the search pack; publisher city is explicit.
  if (item?.city) return matchesUpAheadLocation(item, locations, { allowUnknown: false });
  if (matchesUpAheadLocationText(item, locations)) return true;
  if (Array.isArray(item?.affectedLocations) && item.affectedLocations.some(cityName =>
    locations.some(location => normalize(cityName) === normalize(location)))) return true;
  return ['countrywide', 'statewide'].includes(item?.affectedScope)
    && matchesUpAheadLocation(item, locations, { allowUnknown: false });
}

export function getAlertProvenance(item) {
  const sourceHost = host(item?.sourceUrl || item?.link || item?.url);
  const official = sources.alerts.some(row => {
    const domain = host(row.url);
    return sourceHost === domain || sourceHost.endsWith(`.${domain}`);
  });
  return official || isOfficialNotice(item) ? 'Official notice' : 'News report · verify with authority';
}

// News articles about an individual rescue or evacuation are not notices
// addressed to residents. Browser-side filtering also protects retained v1
// snapshots while the publisher transitions to the tighter Python rule.
export function isActionableLocalAlert(item) {
  const text = itemText(item);
  // Same intent boundary as the GitHub publisher: a source reporting on an
  // individual patient is not an actionable resident notice. Require concrete
  // disruptions or instructions to the affected community.
  const impact = /\b(?:power (?:cut|shutdown|outage)|electricity (?:outage|cut)|(?:power|electricity|water)\s+supply(?:\s+(?:will|may|is|was|be|been|being|has|to|temporarily|scheduled|remain)){0,6}\s+(?:suspended|interrupted|cut|shut\s+off)|water (?:supply )?(?:cut|outage|interruption|shutdown)|road (?:closure|closed|blocked)|traffic (?:diversion|restriction|ban)|public transport (?:suspended|disruption)|evacuation order|evacuate (?:residents|homes|areas)|public safety (?:warning|advisory)|(?:residents|commuters|drivers) (?:warned|advised|urged) to|service (?:shutdown|suspension|disruption)|airport (?:closure|closed)|school (?:closure|closed))\b/i.test(text);
  const publicHealth = /\b(?:boil[\s-]+water (?:advisory|warning|notice|order)|water[\s-]+contamination (?:warning|advisory|notice)|(?:tap|drinking) water (?:contamination|warning|advisory)|(?:contaminated|unsafe) (?:(?:tap|drinking) )?water.{0,80}(?:residents|advised|avoid drinking|boil|warning|advisory)|(?:residents|households) (?:are )?(?:warned|advised|urged) to (?:boil|avoid drinking) (?:(?:tap|drinking) )?water)\b/i.test(text);
  return impact || publicHealth;
}

// Retained public records are subject to the same current admission rules.
// Neither court notices nor long-term water-supply projects are civic actions.
export function isActionableCivicNotice(item) {
  if (isOfficialNotice(item)) return true;
  const text = itemText(item);
  const utility = /\bwater supply\b.{0,60}\b(interrupt\w*|suspend\w*|cut|disrupt\w*|halt\w*|reduc\w*|restor\w*|notice|advisory)\b|\b(interrupt\w*|suspend\w*|cut|disrupt\w*|halt\w*|reduc\w*|restor\w*|notice|advisory)\b.{0,60}\bwater supply\b/i;
  return utility.test(text) || /\b(power (cut|shutdown)|shutdown|water interruption|traffic (diversion|restriction|ban)|truck (traffic|movement).{0,40}(restrict\w*|suspend\w*|ban)|road (closure|closed)|service disruption|(property|municipal|water) tax|(public|civic|municipal) (notice|advisory)|(apply|application|registration|payment).{0,35}deadline|deadline.{0,35}(apply|application|registration|payment))\b/i.test(text);
}

// News about exams, travel, gadgets or history is not a holiday. Only the
// app's own official calendar is.
export function isLocalHoliday(item) {
  return Boolean(item?.calendarDataset);
}

export function classifyRetailOffer(item, locations = ['Chennai', 'Muscat']) {
  const text = itemText(item);
  const urls = `${item?.sourceUrl || ''} ${item?.link || item?.url || ''}`.toLowerCase();
  const sourceHost = host(item?.sourceUrl || item?.link || item?.url);
  const city = upAheadCityLocation(item);
  const region = normalize(item?.offerMarket || item?.region || item?.locationCanonical);
  // Explicit foreign-market stories must not acquire India/Oman applicability from a query.
  if (/\b(usa|united states|united kingdom|uae|dubai|abu dhabi|saudi arabia|riyadh|qatar|doha|bahrain|kuwait)\b/i.test(text)) return null;
  // Shops that trade only in India need no other evidence of the country.
  const indianShop = sources.retailers.some(row => row.onlyIndia && row.aliases.some(alias => hasWord(text, alias)));
  const market = indianShop || ['india', 'in', 'tn', 'tamil nadu'].includes(region) || /\b(india|indian|chennai|madras)\b/i.test(text)
    || /amazon\.in|aboutamazon\.in|luluhypermarket\.in/.test(urls) || /\bflipkart\b/i.test(text)
    ? 'india'
    : ['oman', 'om'].includes(region) || /\b(oman|muscat|seeb|ghubrah|mawaleh)\b/i.test(text)
      || /hypermax\.com\.om|oman\.sharafdg\.com|\/en-om(?:\/|$)/.test(urls) ? 'oman' : null;
  if (!market) return null;
  const retailer = sources.retailers.find(row => row.market === market
    && servesPlaces(row.cities, locations)
    && (row.aliases.some(alias => hasWord(text, alias))
      || row.domains.some(domain => sourceHost === domain || sourceHost.endsWith(`.${domain}`))));
  if (!retailer) return null;
  if (city && !servesPlaces(retailer.cities, [city])) return null;
  const explicitChannel = normalize(item?.offerChannel);
  const onlineOnly = /\b(online.only|online exclusive|app.only|website.only)\b/i.test(text);
  const offlineOnly = /\b(in.store.only|instore.only|stores.only)\b/i.test(text);
  const locallyApplicable = matchesLocalAlert(item, retailer.cities)
    || market === 'oman' && /\b(across oman|all oman stores|all stores in oman)\b/i.test(text);
  const online = retailer.channels.includes('online') && !offlineOnly && explicitChannel !== 'offline'
    && (explicitChannel === 'online' || explicitChannel === 'both'
      || retailer.id === 'amazon-in' || retailer.id === 'flipkart-in' || retailer.onlyIndia
      || /\b(online|website|app|delivery)\b/i.test(text));
  // A chain's sale runs in its shops too, unless the report names another city or says it is online only.
  const offline = retailer.channels.includes('offline') && !onlineOnly
    && (retailer.onlyIndia || locallyApplicable && explicitChannel !== 'online');
  return online || offline ? { retailer, market, online, offline } : null;
}
