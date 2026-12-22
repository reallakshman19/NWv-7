// Shared browser/relay registry; kept independent of edition state.
export const SHARED_PUBLICATION_PATHS=Object.freeze([
 'newsdata/sections_latest.json','newsdata/breaking_latest.json',
 'newsdata/insight_latest.json','newsdata/buzz_retained_latest.json','newsdata/hub_retained_latest.json',
 'data/weather_snapshot.json','data/up_ahead.json','data/retail_offers.json',
 'data/epaper_data.json','data/market_economy_news.json',
 'data/civic/muscat.json','data/civic/chennai.json',
 'data/travel-local-chennai.json','data/travel-local-trichy.json',
 'data/travel-local-muscat.json','data/travel-local-colombo.json'
]);
export const isInsightPublicationPath=path=>/^newsdata\/insight_story_first\/(?:status|manifest(?:\.previous)?|(?:detail|candidates)-[a-f0-9]{64})\.json$/.test(path);

export const isRegisteredPublicationPath=path=>SHARED_PUBLICATION_PATHS.includes(path)||isInsightPublicationPath(path);
