export const APP_NAV_ITEMS = Object.freeze([
  { path: '/', label: 'Main', icon: '🏠' },
  { path: '/insight', label: 'Insight', icon: '📊' },
  { path: '/up-ahead', label: 'Up Ahead', icon: '🗓️' },
  { path: '/my-planner', label: 'Planner', icon: '📌' },
  { path: '/market-new', label: 'Market_NEW', icon: 'candlestick', moreOrder: 2, description: 'Market dashboard, quotes, and local reports' },
  // Only the copy that runs on the owner's PC has Market_B.
  ...(import.meta.env?.VITE_MARKET_B === '1' ? [{ path: '/market-b', label: 'Market_B', icon: 'candlestick', moreOrder: 2.5, description: 'Live prices, options, scanners and alerts on this PC' }] : []),
  { path: '/weather', label: 'Weather', icon: '☁️', moreOrder: 4, description: 'Detailed weather forecasts and conditions' },
  { path: '/newspaper', label: 'Newspaper', icon: '📰', moreOrder: 1, description: 'Daily headlines and e-paper format' },
  { path: '/tech-social', label: 'Hub', icon: '🎭', moreOrder: 3, description: 'Entertainment, sports, tech, business, science, health and gaming' },
  { path: '/settings', label: 'Settings', icon: '⚙️', moreOrder: 5, description: 'App configuration and customization' },
  { path: '/following', label: 'Following', icon: '⭐' },
  { path: '/refresh', label: 'Refresh', icon: '🔄' },
  { path: '/more', label: 'More', icon: '⋯' },
  { path: '/markets', label: 'Market', icon: '📈', moreOrder: 6, description: 'Stock indices, IPOs, and mutual funds' }
].map(Object.freeze));

export const MORE_NAV_ITEMS = Object.freeze(APP_NAV_ITEMS
  .filter(item => item.moreOrder != null)
  .sort((a, b) => a.moreOrder - b.moreOrder));
