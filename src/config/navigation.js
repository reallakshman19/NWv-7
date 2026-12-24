export const APP_NAV_ITEMS = Object.freeze([
  { path: '/', label: 'Main', icon: '🏠' },
  { path: '/insight', label: 'Insight', icon: '📊' },
  { path: '/up-ahead', label: 'Up Ahead', icon: '🗓️' },
  { path: '/my-planner', label: 'Planner', icon: '📌' },
  { path: '/market-s', label: 'Quick Market info', icon: 'candlestick' },
  // Only the copy that runs on the owner's PC has Market_B.
  ...(import.meta.env?.VITE_MARKET_B === '1' ? [{ path: '/market-b', label: 'Market(Desktop)', icon: 'candlestick' }] : []),
  { path: '/weather', label: 'Weather', icon: '☁️' },
  { path: '/newspaper', label: 'Newspaper', icon: '📰' },
  { path: '/tech-social', label: 'Hub', icon: '🎭' },
  { path: '/settings', label: 'Settings', icon: '⚙️' },
  { path: '/following', label: 'Following', icon: '⭐' },
  { path: '/refresh', label: 'Refresh', icon: '🔄' },
  { path: '/more', label: 'More', icon: '⋯' }
].map(Object.freeze));
