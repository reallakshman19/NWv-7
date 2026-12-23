import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFileSync, spawnSync } from 'node:child_process';
import {
  auditMarketPublicationRoot,
  validateQuoteFreeFinancialAsset,
  QUOTE_FREE_ASSETS
} from './check_market_publication_assets.mjs';

function policyPayload(name) {
  return JSON.parse(fs.readFileSync(path.join('public/data', name), 'utf8'));
}

test('R3D-S01 true free-only public and docs roots pass without pretending to have observations', () => {
  for (const root of ['public', 'docs']) {
    const result = auditMarketPublicationRoot(root);
    assert.deepEqual(result.errors, [], root + ': ' + result.errors.join(', '));
  }
  assert.equal(fs.existsSync('public/data/fx_snapshot.json'), false);
  assert.equal(fs.existsSync('docs/data/fx_snapshot.json'), false);
});

test('R3D-S02 a legacy Yahoo FX file is rejected at the publication boundary', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'newsapp-market-guard-'));
  try {
    fs.mkdirSync(path.join(root, 'data'));
    for (const file of QUOTE_FREE_ASSETS) {
      fs.copyFileSync(path.join('public/data', file), path.join(root, 'data', file));
    }
    fs.writeFileSync(path.join(root, 'data', 'fx_snapshot.json'),
      JSON.stringify({ currencies: [{ symbol: 'USDINR=X', source: 'yahoo-yfinance', rate: 88 }] }));
    const failed = auditMarketPublicationRoot(root);
    assert.ok(failed.errors.some(e => e.includes('FORBIDDEN_PUBLIC_FX_ASSET:fx_snapshot.json')));
    fs.rmSync(path.join(root, 'data', 'fx_snapshot.json'));
    fs.writeFileSync(path.join(root, 'data', 'nse_quotes.json'),
      JSON.stringify({ value: 999, source: 'unlicensed' }));
    assert.ok(auditMarketPublicationRoot(root).errors.some(e =>
      e.includes('UNREVIEWED_FINANCIAL_PUBLIC_ASSET:nse_quotes.json')));
    fs.rmSync(path.join(root, 'data', 'nse_quotes.json'));
    const archive = path.join(root, 'data', 'archive');
    fs.mkdirSync(archive);
    const archivedQuote = path.join(archive, 'market_snapshot.json');
    fs.writeFileSync(archivedQuote, JSON.stringify({ indices: [{ name: 'Fixture', close: 999 }] }));
    assert.ok(auditMarketPublicationRoot(root).errors.includes(
      'UNREVIEWED_FINANCIAL_PUBLIC_ASSET:archive/market_snapshot.json'
    ));
    fs.rmSync(archivedQuote);
    assert.deepEqual(auditMarketPublicationRoot(root).errors, []);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('a Navi Mumbai city file is publishable while net asset value files stay blocked', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'newsapp-market-guard-'));
  try {
    fs.mkdirSync(path.join(root, 'data', 'up_ahead'), { recursive: true });
    for (const file of QUOTE_FREE_ASSETS) {
      fs.copyFileSync(path.join('public/data', file), path.join(root, 'data', file));
    }
    fs.writeFileSync(path.join(root, 'data', 'up_ahead', 'navi-mumbai.json'), '{}');
    assert.deepEqual(auditMarketPublicationRoot(root).errors, []);
    for (const name of ['nav.json', 'dailynav.json', 'navhistory.json', 'nav-mumbai.json', 'navi-mumbai-nav.json', 'navi-mumbai-stocks.json']) {
      const file = path.join(root, 'data', 'up_ahead', name);
      fs.writeFileSync(file, '{}');
      assert.deepEqual(auditMarketPublicationRoot(root).errors, ['UNREVIEWED_FINANCIAL_PUBLIC_ASSET:up_ahead/' + name]);
      fs.rmSync(file);
    }
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('publication guard CLI checks a missing data root from a path containing spaces', () => {
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'news-app market guard '));
  const script = path.join(scratch, 'scripts', 'check_market_publication_assets.mjs');
  const policyDir = path.join(scratch, 'src', 'market', 'contracts');
  try {
    fs.mkdirSync(path.dirname(script), { recursive: true });
    fs.mkdirSync(policyDir, { recursive: true });
    fs.copyFileSync('scripts/check_market_publication_assets.mjs', script);
    fs.copyFileSync('src/market/contracts/economyNews.js', path.join(policyDir, 'economyNews.js'));
    const missingRoot = path.join(scratch, 'missing-publication-root');
    const processResult = spawnSync(process.execPath, [script, missingRoot], { encoding: 'utf8' });
    assert.equal(processResult.error, undefined);
    assert.equal(processResult.status, 1);
    const report = JSON.parse(processResult.stdout);
    assert.equal(report.status, 'FAIL');
    assert.deepEqual(report.roots[0].errors, ['MISSING_DATA_ROOT']);
  } finally {
    fs.rmSync(scratch, { recursive: true, force: true });
  }
});

test('official headline asset cannot carry quotes, unknown sources, or false dates', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'newsapp-headlines-'));
  try {
    const data = path.join(root, 'data');
    fs.mkdirSync(data);
    for (const file of QUOTE_FREE_ASSETS) {
      fs.copyFileSync(path.join('public/data', file), path.join(data, file));
    }
    const file = 'market_economy_news.json';
    const prior = policyPayload(file);
    const target = path.join(data, file);
    fs.writeFileSync(target, JSON.stringify(prior));
    assert.deepEqual(auditMarketPublicationRoot(root).errors, []);
    for (const override of [
      { nav: 123 }, { url: 'https://example.com/' }, { publishedOn: '2099-01-01' }
    ]) {
      fs.writeFileSync(target, JSON.stringify({ ...prior, items: [{ ...prior.items[0], ...override }] }));
      assert.ok(auditMarketPublicationRoot(root).errors.some(error => error.startsWith(file + ':INVALID_ECONOMY_NEWS_')));
    }
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('R3D-S03 injected price, NAV, rate, quote row, timestamp and policy override all fail closed', () => {
  const market = policyPayload('market_snapshot.json');
  const nav = policyPayload('mutual_fund_snapshot.json');
  const health = policyPayload('market_source_health.json');
  const probes = [
    ['market_source_health.json', {
      ...health, sources: { ...health.sources, indices: { ...health.sources.indices, close: 999 } }
    }, 'UNEXPECTED_POLICY_FIELD:sources.indices.close'],
    ['market_snapshot.json', { ...market, sourceMode: 'live' }, 'SOURCE_MODE_NOT_FREE_OPEN_ONLY'],
    ['market_snapshot.json', { ...market, fetchedAt: new Date().toISOString() }, 'UNAUTHORIZED_PUBLICATION_CLOCK'],
    ['market_snapshot.json', { ...market, indices: [{ name: 'NIFTY', value: 1 }] }, 'NONEMPTY_FINANCIAL_DATA'],
    ['market_snapshot.json', { ...market, surprise: { price: 200 } }, 'FORBIDDEN_MARKET_PAYLOAD'],
    ['mutual_fund_snapshot.json', { ...nav, mutualFunds: [{ nav: 1.5 }] }, 'NONEMPTY_FINANCIAL_DATA']
  ];
  for (const [name, data, failure] of probes) {
    const errors = validateQuoteFreeFinancialAsset(name, data);
    assert.ok(errors.some(x => x.includes(failure)),
      'Validator failed to reject ' + failure + ': ' + JSON.stringify(errors));
  }
});

test('R3D-S04 inactive market manifests use policy-only validation, not fake timestamp freshness', () => {
  const output = execFileSync(process.execPath,
    ['scripts/test_public_snapshot_freshness_static.mjs'],
    { env: { ...process.env, SNAPSHOT_FRESHNESS_FILES: 'market_snapshot.json,mutual_fund_snapshot.json' },
      encoding: 'utf8' });
  assert.match(output, /QUOTE_FREE_POLICY_ONLY/);
  assert.match(output, /"freshnessVerified": false/);
  assert.match(output, /"status": "PASS"/);
  const integrity = execFileSync(process.execPath,
    ['scripts/test_market_snapshot_integrity.mjs'], { encoding: 'utf8' });
  assert.match(integrity, /PASS_POLICY_ONLY/);
  assert.match(integrity, /"nativeQuotesAvailable": false/);
});

test('R3D-S05 weather snapshot still requires its authentic freshness clock', () => {
  const code = fs.readFileSync('scripts/test_public_snapshot_freshness_static.mjs', 'utf8');
  assert.match(code, /fileName === 'weather_snapshot\.json'/);
  assert.match(code, /assertWeatherCitiesFresh\(/);
  assert.match(code, /assertFresh\(/);
});

test('R3D-S06 actual Netlify and CI builds inspect the built market assets', () => {
  const deploy = fs.readFileSync('.github/workflows/deploy.yml', 'utf8');
  const ci = fs.readFileSync('.github/workflows/ci.yml', 'utf8');
  const netlify = fs.readFileSync('netlify.toml','utf8');
  const pkg=JSON.parse(fs.readFileSync('package.json','utf8'));
  const guard='node scripts/check_market_publication_assets.mjs public docs dist';
  assert.match(netlify,/command\s*=\s*"npm run build:netlify"/);
  assert.match(netlify,/publish\s*=\s*"dist"/);
  const command=pkg.scripts['build:netlify'];
  assert.ok(command.indexOf('vite build')>=0 && command.indexOf('vite build')<command.indexOf(guard) && command.indexOf(guard)<command.indexOf('node scripts/prepare_netlify_release.mjs'));
  assert.ok(ci.includes(guard),'PR CI must inspect built output');
  assert.doesNotMatch(deploy,/^\s*\- "Market Refresh"\s*$/m);
});

test('R3D-S07 retired Yahoo/AMFI/FX Python publisher cannot write an asset', () => {
  const python = process.platform === 'win32' ? 'python' : 'python3';
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'newsapp-worker-disabled-'));
  try {
    const command = spawnSync(python, ['scripts/market_snapshot_worker.py'],
      { encoding: 'utf8', timeout: 15000,
        env: { ...process.env, MARKET_OUTPUT_DIR: root } });
    assert.equal(command.error, undefined, 'Python is required to test the retired publisher');
    assert.notEqual(command.status, 0, 'Legacy publisher must refuse execution');
    assert.match((command.stdout || '') + (command.stderr || ''),
      /DISABLED_FREE_OPEN_ONLY/);
    assert.deepEqual(fs.readdirSync(root), [], 'Retired publisher must not write quote files');
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
