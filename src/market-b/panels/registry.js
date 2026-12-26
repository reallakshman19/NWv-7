/** Every panel the desk can show. A new one is a new entry here. w and h are grid steps: 24 across, 32 px down. */
export const PANELS = Object.freeze({
  prices: { label: 'Price list', w: 7, h: 11, needs: ['group', 'list'] },
  chart: { label: 'Chart', w: 11, h: 13, needs: ['group'] },
  book: { label: 'Order book', w: 6, h: 9, needs: ['group'] },
  day: { label: 'Day figures', w: 6, h: 8, needs: ['group'] },
  levels: { label: 'Levels', w: 6, h: 8, needs: ['group'] },
  breadth: { label: 'Breadth', w: 6, h: 8, needs: [] },
  brief: { label: 'The day in brief', w: 9, h: 13, needs: ['group'] },
  scan: { label: 'Scan results', w: 9, h: 10, needs: ['group', 'scan'] },
  options: { label: 'Options', w: 9, h: 13, needs: ['group'] },
  news: { label: 'News', w: 8, h: 9, needs: ['group', 'scope'] },
  coming: { label: 'Coming up', w: 6, h: 8, needs: [] },
  portfolio: { label: 'My portfolio', w: 8, h: 11, needs: ['group'] },
  sectors: { label: 'Sector map', w: 9, h: 9, needs: ['group'] },
  currency: { label: 'Currency', w: 7, h: 9, needs: ['group'] },
  funds: { label: 'My funds', w: 9, h: 9, needs: [] },
  flows: { label: 'FII and DII', w: 7, h: 9, needs: [] },
  alerts: { label: 'Alerts today', w: 7, h: 8, needs: [] },
  notes: { label: 'Notes', w: 6, h: 7, needs: [] },
});
const place = (type, x, y, w, h, settings = {}) => ({ type, x, y, w, h, group: 'A', ...settings });
const layout = (id, name, panels) => ({ id, name, ready: true, panels: panels.map((panel, index) => ({ id: `${panel.type}-${index}`, ...panel })) });
export const READY_LAYOUTS = Object.freeze([
  layout('morning', 'Morning', [place('prices', 0, 0, 7, 13), place('chart', 7, 0, 11, 13), place('breadth', 18, 0, 6, 13), place('scan', 0, 13, 8, 11, { scan: 'volume-burst' }), place('portfolio', 8, 13, 9, 11), place('coming', 17, 13, 7, 11), place('brief', 0, 24, 9, 13), place('sectors', 9, 24, 8, 13), place('news', 17, 24, 7, 13, { all: true })]),
  layout('trading', 'Trading', [place('prices', 0, 0, 6, 17), place('chart', 6, 0, 12, 17), place('book', 18, 0, 6, 8), place('day', 18, 8, 6, 9), place('scan', 0, 17, 12, 10, { scan: 'opening-range' }), place('levels', 12, 17, 6, 10), place('news', 18, 17, 6, 10)]),
  layout('expiry-day', 'Expiry day', [place('options', 0, 0, 11, 19), place('chart', 11, 0, 13, 12), place('breadth', 11, 12, 6, 12), place('levels', 17, 12, 7, 12), place('notes', 0, 19, 11, 5)]),
  layout('weekend', 'Weekend review', [place('scan', 0, 0, 10, 13, { scan: 'year-high' }), place('chart', 10, 0, 14, 13, { chart: { size: 'W', studies: ['sma50'] } }), place('prices', 0, 13, 8, 11), place('news', 8, 13, 9, 11, { all: true }), place('notes', 17, 13, 7, 11), place('brief', 0, 24, 9, 13), place('sectors', 9, 24, 8, 13), place('flows', 17, 24, 7, 13)]),
  layout('long-term', 'Long-term', [place('prices', 0, 0, 8, 14), place('chart', 8, 0, 16, 14, { chart: { size: 'D', studies: ['sma50', 'sma200'] } }), place('portfolio', 0, 14, 9, 12), place('funds', 9, 14, 8, 12), place('coming', 17, 14, 7, 12), place('news', 0, 26, 12, 10), place('levels', 12, 26, 12, 10)]),
]);
