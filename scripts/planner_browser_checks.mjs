// Layout checks shared by the Planner browser tests.

// Controls a finger must hit: at least 44px both ways.
export const smallControls = page => page.evaluate(() => [...document.querySelectorAll('main button, main select, main summary, main .ua-source-link, main .nw-btn')]
  .filter(node => node.offsetParent && !node.closest('.image-card')).map(node => ({ name: node.textContent.trim().slice(0, 30) || node.ariaLabel, box: node.getBoundingClientRect() }))
  .filter(({ box }) => box.width < 43.5 || box.height < 43.5).map(({ name, box }) => `${name} ${Math.round(box.width)}x${Math.round(box.height)}`));
// Visible text whose contrast with the nearest solid background is below 4.5:1.
export const faintText = page => page.evaluate(() => {
  const paint = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  const rgba = value => { paint.clearRect(0, 0, 1, 1); paint.fillStyle = value; paint.fillRect(0, 0, 1, 1); return [...paint.getImageData(0, 0, 1, 1).data]; };
  const light = ([r, g, b]) => [r, g, b].map(v => v / 255).map(v => (v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4)).reduce((sum, v, i) => sum + v * [.2126, .7152, .0722][i], 0);
  const back = node => { for (let at = node; at; at = at.parentElement) { const c = rgba(getComputedStyle(at).backgroundColor); if (c[3] > 250) return c; } return [255, 255, 255]; };
  const found = [];
  for (const node of document.querySelectorAll('main *')) {
    if (!node.offsetParent || node.closest('[aria-hidden="true"], :disabled, option') || ![...node.childNodes].some(child => child.nodeType === 3 && /[a-z]/i.test(child.textContent))) continue;
    const [a, b] = [light(rgba(getComputedStyle(node).color)), light(back(node))].sort((x, y) => y - x);
    if ((a + .05) / (b + .05) < 4.5) found.push(`${node.textContent.trim().slice(0, 40)} (${((a + .05) / (b + .05)).toFixed(1)}) .${node.className || node.tagName}`);
  }
  return [...new Set(found)].slice(0, 12);
});
