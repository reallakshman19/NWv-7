/** Tabs, sub-tabs and addresses, for example #/market-b?tab=day&sub=options&key=NSE_INDEX|Nifty 50 */
const freeze = list => Object.freeze(list.map(Object.freeze));
export const MARKET_B_TABS = freeze([
  { id: 'desk', label: 'Desk', subs: [] },
  { id: 'day', label: 'Day trade', subs: freeze([{ id: 'live', label: 'Live' }, { id: 'options', label: 'Options' }, { id: 'scanners', label: 'Scanners' }, { id: 'futures', label: 'Futures' }]) },
  { id: 'invest', label: 'Invest', subs: freeze([{ id: 'stock', label: 'Stock' }, { id: 'screener', label: 'Screener' }, { id: 'compare', label: 'Compare' }, { id: 'value', label: 'Index value' }]) },
  { id: 'funds', label: 'Funds', subs: freeze([{ id: 'all', label: 'All funds' }, { id: 'fund', label: 'Fund' }, { id: 'compare', label: 'Compare' }, { id: 'sip', label: 'SIP plan' }]) },
  { id: 'currency', label: 'Currency+', subs: freeze([{ id: 'board', label: 'Board' }, { id: 'converter', label: 'Converter' }, { id: 'economy', label: 'Economy' }]) },
  { id: 'portfolio', label: 'Portfolio', subs: freeze([{ id: 'holdings', label: 'Holdings' }, { id: 'trades', label: 'Trades' }, { id: 'returns', label: 'Returns' }, { id: 'tax', label: 'Tax' }, { id: 'plan', label: 'Plan' }]) },
  { id: 'news', label: 'News', subs: freeze([{ id: 'feed', label: 'Feed' }, { id: 'ipo', label: 'IPO' }, { id: 'results', label: 'Results' }, { id: 'events', label: 'Company events' }, { id: 'flows', label: 'FII and DII' }]) },
  { id: 'alerts', label: 'Alerts', subs: freeze([{ id: 'rules', label: 'Rules' }, { id: 'history', label: 'History' }, { id: 'channels', label: 'Channels' }]) },
  { id: 'data', label: 'Data', subs: freeze([{ id: 'sources', label: 'Sources' }, { id: 'jobs', label: 'Jobs' }, { id: 'gaps', label: 'Gaps' }, { id: 'export', label: 'Export' }, { id: 'shared', label: 'Shared' }, { id: 'backup', label: 'Backup' }, { id: 'settings', label: 'Settings' }]) },
]);

export function parseAddress(params) {
  const tab = MARKET_B_TABS.find(item => item.id === params.get('tab')) ?? MARKET_B_TABS[0];
  const sub = tab.subs.find(item => item.id === params.get('sub')) ?? tab.subs[0];
  return { tab: tab.id, sub: sub?.id ?? null, item: params.get('item'), panel: params.get('panel') };
}
export function addressOf({ tab = 'desk', sub, item, panel } = {}) {
  const params = new URLSearchParams({ tab });
  if (sub) params.set('sub', sub);
  if (item) params.set('item', item);
  if (panel) params.set('panel', panel);
  return '/market-b?' + params;
}
