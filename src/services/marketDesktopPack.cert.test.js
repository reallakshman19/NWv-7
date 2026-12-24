// @vitest-environment node
/** The Market(Desktop) download: complete, openable by Windows, and without a private name. */
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import zlib from 'node:zlib';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { isNeeded, pack, programFiles, versionOf } from '../../scripts/pack_market_desktop.mjs';
import { inspectPublicText } from '../../scripts/public_release_identity.mjs';
import { DESKTOP_FILE, DESKTOP_LABEL } from '../config/publicStore.js';

let root;
const put = (file, text) => { mkdirSync(dirname(join(root, file)), { recursive: true }); writeFileSync(join(root, file), text); };
/** Reads the ZIP by its own list at the end, as Explorer does. */
function unzip(bytes) {
  const end = bytes.lastIndexOf('PK\x05\x06', undefined, 'latin1'), found = {};
  for (let count = bytes.readUInt16LE(end + 10), at = bytes.readUInt32LE(end + 16); count > 0; count -= 1) {
    const [method, crc, packed, size, title] = [bytes.readUInt16LE(at + 10), bytes.readUInt32LE(at + 16), bytes.readUInt32LE(at + 20), bytes.readUInt32LE(at + 24), bytes.readUInt16LE(at + 28)];
    const start = bytes.readUInt32LE(at + 42), name = bytes.toString('utf8', at + 46, at + 46 + title), body = bytes.subarray(start + 30 + title, start + 30 + title + packed);
    expect(bytes.toString('utf8', start + 30, start + 30 + title)).toBe(name);
    const text = method === 8 ? zlib.inflateRawSync(body) : body;
    expect([text.length, zlib.crc32(text)]).toEqual([size, crc]);
    found[name] = text.toString('utf8'); at += 46 + title;
  }
  return found;
}
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'pack-test-'));
  put('package.json', '{"dependencies":{}}'); put('package-lock.json', '{}'); put('run_market_b.bat', '@echo off\nrem hi\n'); put('market-b/start-here.txt', 'Start\nhere\n');
  put('market-b/prepare.mjs', "import fs from 'node:fs';\nfs.existsSync('x');\n"); put('market-b/server/check.mjs', 'export default 1;\n');
  put('market-b/server/index.mjs', "import { a } from '../../src/market-s/a.js';\nconst { b } = await import('./b.mjs');\nnew Worker(new URL('./worker.mjs', import.meta.url));\nexport { a, b };\n");
  put('market-b/server/b.mjs', 'export const b = 1;\n'); put('market-b/server/worker.mjs', 'export {};\n'); put('src/market-s/a.js', "// don't stop at this\nexport const a = '✓';\n"); put('src/market-s/a.test.js', "import 'vitest';\n"); put('market-b/server/unused.mjs', 'export {};\n');
  put('market-b/dist/index.html', '<!doctype html>'); put('market-b/dist/assets/a.js', 'let a = 1;'.repeat(200)); put('market-b/dist/newsdata/x.md', 'no'); put('market-b/dist/.nojekyll', '');
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

describe('the Market(Desktop) download', () => {
  it('holds what the program and its page need, with Windows line ends where Windows reads', () => {
    const label = pack({ root, out: join(root, 'out'), now: new Date('2026-12-24T10:00:00Z') }), bytes = readFileSync(join(root, 'out', DESKTOP_FILE)), found = unzip(bytes);
    expect(Object.keys(found).map(name => name.replace(/^Market-Desktop\//, '')).sort()).toEqual(['LICENCES.txt', 'START HERE.txt', 'market-b/dist/assets/a.js', 'market-b/dist/index.html', 'market-b/packaged.json', 'market-b/prepare.mjs', 'market-b/server/b.mjs', 'market-b/server/check.mjs', 'market-b/server/index.mjs', 'market-b/server/worker.mjs', 'package.json', 'run_market_b.bat', 'src/market-s/a.js']);
    expect([found['Market-Desktop/run_market_b.bat'], found['Market-Desktop/START HERE.txt'], found['Market-Desktop/src/market-s/a.js']]).toEqual(['@echo off\r\nrem hi\r\n', 'Start\r\nhere\r\n', "// don't stop at this\nexport const a = '✓';\n"]);
    expect(JSON.parse(readFileSync(join(root, 'out', DESKTOP_LABEL), 'utf8'))).toEqual({ id: versionOf(root), built: '2026-12-24T10:00:00.000Z', file: DESKTOP_FILE, bytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') });
    expect(JSON.parse(found['Market-Desktop/market-b/packaged.json'])).toEqual({ id: label.id, built: label.built });
  });
  it('writes nothing when a file or its name gives something away, or a library is missing', () => {
    const name = 'nwv' + '-7', key = 'ghp_' + 'a'.repeat(36), out = join(root, 'out');
    for (const [file, text, revisions = []] of [['src/market-s/a.js', `// ${name}`], ['market-b/dist/data/a.json', `{"by":"${key}"}`], [`market-b/dist/${name}.js`, ''], ['market-b/dist/b.js', 'c'.repeat(40), ['c'.repeat(40)]]]) {
      const copy = root; root = mkdtempSync(join(tmpdir(), 'pack-test-')); cpSync(copy, root, { recursive: true }); put(file, text);
      expect(() => pack({ root, out, revisions }), file).toThrow(/private name, key or revision/); rmSync(root, { recursive: true, force: true }); root = copy;
    }
    put('market-b/server/b.mjs', "import x from 'left-pad';\nexport const b = x;\n");
    expect(() => pack({ root, out })).toThrow(/needs "left-pad"/); expect(existsSync(out)).toBe(false);
  });
  it('is a new version when the program changes, and not when a test does', () => {
    const before = versionOf(root); put('src/market-s/a.test.js', '1'); put('market-b/test/x.mjs', '1'); put('market-b/dist/index.html', '2'); put('run_market_b.bat', '@echo off\r\nrem hi\r\n'); expect(versionOf(root)).toBe(before);
    put('market-b/server/b.mjs', 'export const b = 2;\n'); expect(versionOf(root)).not.toBe(before);
  });
  it('is asked for when none is published or another one is, but not when nobody answers', async () => {
    const answer = (body, status = 200) => vi.fn(async () => new Response(JSON.stringify(body), { status }));
    expect(await isNeeded('a', answer({ id: 'a' }))).toBe(false); expect(await isNeeded('a', answer({ id: 'b' }))).toBe(true); expect(await isNeeded('a', answer({}, 404))).toBe(true);
    await expect(isNeeded('a', answer({}, 503))).rejects.toThrow(/503/);
  });
  it('finds every file of the real program, and React as the only library', () => {
    const files = programFiles();
    expect(files).toEqual(expect.arrayContaining(['market-b/server/index.mjs', 'market-b/server/pastWorker.mjs', 'market-b/server/shared.mjs', 'src/market-s/data/shared.js', 'src/config/marketEquityUniverse.json', 'node_modules/react/index.js']));
    expect(files.filter(file => file.startsWith('node_modules/') && !file.startsWith('node_modules/react/'))).toEqual([]);
    for (const file of files) expect(inspectPublicText(readFileSync(file, 'utf8')).identity, file).toBe(false);
  });
});
