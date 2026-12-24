/** The page's own colours, in the plain form a chart can draw with. */
const read = (element, name) => getComputedStyle(element).getPropertyValue(name).trim();
/** '#D0D7DE' at 0.2 becomes 'rgba(208, 215, 222, 0.2)'. Anything that isn't a hex colour stays as it is. */
export function faded(colour, share) {
  const hex = /^#([\da-f]{3}|[\da-f]{6})$/i.exec(colour)?.[1];
  if (!hex) return colour;
  const parts = hex.length === 3 ? [...hex].map(digit => digit + digit) : hex.match(/../g);
  return `rgba(${parts.map(part => parseInt(part, 16)).join(', ')}, ${share})`;
}
export function chartTheme(element) {
  const text = read(element, '--text-secondary');
  return { text, grid: faded(text, 0.18), volume: faded(text, 0.45), up: read(element, '--ms-up'), down: read(element, '--ms-down'), link: read(element, '--ms-link'), series: number => read(element, '--ms-' + number), font: getComputedStyle(element).fontFamily };
}
export function baseOptions({ text, grid, font }, { intraday, upright = true } = {}) {
  return {
    autoSize: true, layout: { background: { color: 'transparent' }, textColor: text, fontSize: 12, fontFamily: font, panes: { separatorColor: grid } },
    grid: { vertLines: { visible: upright, color: grid }, horzLines: { color: grid } }, rightPriceScale: { borderColor: grid },
    timeScale: { borderColor: grid, timeVisible: Boolean(intraday), secondsVisible: false, minBarSpacing: 0.02 }, localization: { locale: 'en-IN' },
  };
}
