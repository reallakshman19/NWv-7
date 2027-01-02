import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

// The embedded market workspace and the developers' pages keep their own look.
const EXCLUDED = /src\/market\/|market-b|index_clean|MarketPage|MarketNew|QuickMarket|App\.css|Debug|\.test\./;
const files = fs.readdirSync('src', { recursive: true }).map(name => path.join('src', String(name)).replaceAll('\\', '/'))
  .filter(name => /\.(css|jsx)$/.test(name) && !EXCLUDED.test(name)).map(name => [name, fs.readFileSync(name, 'utf8')]);
// Headlines may grow with the screen: clamp(), min() and max() are left alone.
// A sign drawn with a letter or an emoji is a picture, so its size is free.
const PICTURE = /icon|emoji|glyph|chevron|arrow|__close|loading|brand|temp|letter|::before|::after/i;

describe('one look on every page', () => {
  it('uses the named text sizes instead of its own', () => {
    const own = files.flatMap(([name, text]) => (name.endsWith('.css')
      ? [...text.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]*)\{([^{}]*)\}/g)].filter(([, selector]) => !PICTURE.test(selector))
        .flatMap(([, selector, body]) => [...body.matchAll(/font(?:-size)?:(?![^;]*(?:clamp|min|max)\()[^;]*?(?<![\w.])(\d*\.?\d+)rem/g)].filter(([, size]) => Number(size) < 2).map(([rule]) => `${name}: ${selector.trim().slice(0, 60)} ${rule}`))
      : [...text.matchAll(/fontSize:\s*['"](\d*\.?\d+)rem['"]/g)].filter(([, size]) => Number(size) < 2).map(([rule]) => `${name}: ${rule}`)));
    expect(own).toEqual([]);
  });

  it('changes its layout only at the shared screen widths', () => {
    const allowed = { max: [340, 400, 599, 767, 1023, 1279], min: [600, 768, 1024, 1280, 1440] };
    const other = files.filter(([name]) => name.endsWith('.css')).flatMap(([name, text]) => [...text.matchAll(/@media[^{]*/g)]
      .flatMap(([query]) => [...query.matchAll(/(min|max)-width:\s*([\d.]+)(\w+)/g)].filter(([, side, width, unit]) => unit !== 'px' || !allowed[side].includes(Number(width))).map(([rule]) => `${name}: ${rule}`)));
    expect(other).toEqual([]);
  });

  it('keeps the two scales the same on a phone', () => {
    const base = fs.readFileSync('src/index.css', 'utf8');
    for (const [step, factor] of [['tiny', .75], ['small', .86], ['title', 1.16], ['big', 1.35]]) {
      expect(base).toMatch(new RegExp(`--type-${step}:[^;]*?${String(factor).replace('0.', '\\.')}rem`));
      expect(base).toMatch(new RegExp(`--nw-${step}:[^;]*var\\(--nw-text\\) \\* ${String(factor).replace('0.', '\\.')}\\)`));
    }
  });
});
