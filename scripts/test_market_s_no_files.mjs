/**
 * Market_S is a public page without files. This check follows every import from
 * its page and fails when a save, download, CSV, export, import or backup
 * control, or a private data source, can be reached from it.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

const ROOT = path.resolve(import.meta.dirname, '..');
const ENTRY = 'src/pages/MarketSPage.jsx';
const read = file => fs.readFileSync(path.join(ROOT, file), 'utf8');
const withoutComments = text => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1');

function resolve(from, target) {
  const base = path.join(path.dirname(from), target);
  return [base, base + '.js', base + '.jsx', base + '/index.js', base + '/index.jsx'].find(file => {
    try { return fs.statSync(path.join(ROOT, file)).isFile(); } catch { return false; }
  });
}
function follow() {
  const seen = new Set(), queue = [ENTRY];
  while (queue.length) {
    const file = queue.pop();
    if (seen.has(file)) continue;
    seen.add(file);
    if (!/\.jsx?$/.test(file)) continue;
    for (const [, target] of withoutComments(read(file)).matchAll(/(?:from\s*|import\s*\(\s*|import\s+)['"](\.[^'"]+)['"]/g)) {
      const next = resolve(file, target);
      assert.ok(next, `${file} imports ${target}, which was not found`);
      queue.push(next);
    }
  }
  return [...seen];
}
const reachable = follow();
const own = reachable.filter(file => file.startsWith('src/market-s/') && /\.jsx?$/.test(file));

test('the check follows the whole page', () => {
  for (const name of ['Today', 'Indices', 'Stocks', 'Funds', 'Currency', 'News', 'Portfolio', 'Calculators']) {
    assert.ok(own.includes(`src/market-s/tabs/${name}.jsx`), `${name} was not followed`);
  }
});

test('no file component can be reached', () => {
  const banned = /(MarketFileButton|marketFileSave|WorkspaceBackup|MarketRecordsPanel|marketLists|SettingsBackupPanel|DashboardReports|DailyUpdateCentre|EquityResearchPanel|FundsPanel|OfficialIndexClosePanel|XirrLabPanel|MarketDashboardBoards|PortfolioPanel|MarketNewPage|MarketPage)\.jsx?$/;
  assert.deepEqual(reachable.filter(file => banned.test(file)), []);
});

test('Market_S code cannot make, open or read a file', () => {
  for (const file of own) {
    const code = withoutComments(read(file));
    for (const pattern of [/createObjectURL|showSaveFilePicker|showOpenFilePicker|FileReader|new Blob\(/, /type=["']file["']/, /\bdownload(?:=|\s|>)/, /data:(?:text|application)\//]) {
      assert.doesNotMatch(code, pattern, file);
    }
  }
});

test('no control is worded like a file action', () => {
  const word = /\b(?:save|download|csv|export|import|back ?up|restore)\b/i;
  for (const file of own.filter(name => name.endsWith('.jsx'))) {
    const code = withoutComments(read(file)).replace(/^\s*import[^;]*;$/gm, '').replace(/^\s*export .*$/gm, line => line.replace('export', ''));
    const texts = [...code.matchAll(/>([^<>{}]+)</g), ...code.matchAll(/(?:label|title|placeholder|aria-label)=["']([^"']+)["']/g), ...code.matchAll(/\?\s*'([^']+)'|:\s*'([^']+)'/g)];
    for (const match of texts) assert.doesNotMatch(match[1] ?? match[2] ?? '', word, file);
  }
});

test('no private or forbidden source is requested', () => {
  for (const file of own) {
    const code = withoutComments(read(file));
    assert.doesNotMatch(code, /upstox|127\.0\.0\.1|localhost|mcp\.nseindia/i, file);
    // Links to official pages are fine. Reading them is not.
    assert.doesNotMatch(code, /(?:fetch|getJson|getText)\([^)]*(?:nseindia|bseindia|amfiindia)/i, file);
  }
  assert.ok(!reachable.some(file => /nseDashboardClient|market-b\//.test(file)), 'the local companion must stay out of the public page');
});
