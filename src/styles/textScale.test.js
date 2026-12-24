import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

// The embedded market workspace has its own sizes, and the debug pages are for developers.
const EXCLUDED = /src\/market\/|market-b|index_clean|MarketPage|MarketNew|QuickMarket|Debug|\.test\./;
const files = fs.readdirSync('src', { recursive: true }).map(name => path.join('src', String(name)).replaceAll('\\', '/'))
  .filter(name => /\.(css|jsx)$/.test(name) && !EXCLUDED.test(name));

describe('text follows the size chosen in Settings', () => {
  it('uses no fixed pixel text size', () => {
    const fixed = files.flatMap(name => fs.readFileSync(name, 'utf8').split('\n')
      .filter(line => /(font-size:|fontSize:\s*['"]?|--ib-(headline|story|copy|small):)\s*[1-9][0-9.]*(px|['"]?\s*[,}])/.test(line))
      .map(line => `${name}: ${line.trim().slice(0, 100)}`));
    expect(fixed).toEqual([]);
  });

  it('passes the setting to the style sheet, which sizes the page from it', () => {
    expect(fs.readFileSync('src/context/SettingsContext.jsx', 'utf8')).toContain("setProperty('--text-size'");
    expect(fs.readFileSync('src/index.css', 'utf8')).toMatch(/html\[data-layout-mode='desktop'\] \{\s*font-size: var\(--text-size\)/);
  });
});
