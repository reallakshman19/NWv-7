/**
 * Market_B on a real Windows PC, started the way the owner starts it: run_market_b.bat, in a fresh copy of this repository.
 * It gets the libraries, builds the page, opens, survives a second start, a crash and a power cut, and keeps what was written.
 * With --folder <folder> it does the same with the extracted download, which has its libraries and page ready.
 * Only for a machine nobody uses, because it writes to %LOCALAPPDATA%\Market_B. Elsewhere, --start <command> tries this file itself.
 */
import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { homeFolder, paths } from '../market-b/server/config.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url)), BASE = 'http://127.0.0.1:4310', API = BASE + '/api/mb/v1', WINDOWS = process.platform === 'win32';
const option = name => { const at = process.argv.indexOf('--' + name); return at > 0 ? process.argv[at + 1] : null; };
const own = option('start'), folder = option('folder'), places = paths(homeFolder());
if (!WINDOWS && !own) throw new Error('This check is for Windows');
if (fs.existsSync(places.home)) throw new Error(`${places.home} already exists. This check needs a PC without Market(Desktop)`);

const began = Date.now(), say = text => console.log(`${String(Math.round((Date.now() - began) / 1000)).padStart(4)}s  ${text}`), wait = ms => new Promise(done => setTimeout(done, ms));
async function until(work, what, seconds) { for (const end = Date.now() + seconds * 1000; Date.now() < end; await wait(250)) { const found = await work(); if (found) return found; } throw new Error('Waited too long for ' + what); }
const answers = () => fetch(API + '/state', { signal: AbortSignal.timeout(2_000) }).then(reply => reply.status === 401, () => false);
const read = file => { try { return fs.readFileSync(file, 'utf8'); } catch { return ''; } };

// The first start gets an error in the middle of nowhere after 75 seconds. A start after a crash doesn't.
const crash = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'market b crash ')), 'crash.mjs');
fs.writeFileSync(crash, "if (process.argv[1]?.replaceAll('\\\\', '/').endsWith('market-b/server/index.mjs') && !process.argv.includes('--again')) setTimeout(() => { throw new Error('made-up crash'); }, 75_000);\n");
function start({ crashes = false } = {}) {
  const env = { ...process.env, ...(crashes ? { NODE_OPTIONS: `--import=${pathToFileURL(crash)}` } : {}) }, options = { cwd: folder ? path.resolve(folder) : ROOT, env, stdio: ['ignore', 'pipe', 'pipe'], detached: !WINDOWS };
  const child = WINDOWS && !own ? spawn('cmd.exe', ['/d', '/c', 'run_market_b.bat'], options) : spawn('bash', ['-c', own], options), window_ = { text: '', ended: null };
  for (const stream of [child.stdout, child.stderr]) stream.setEncoding('utf8').on('data', text => { window_.text += text; });
  child.on('exit', code => { window_.ended = code ?? 'killed'; });
  /** No goodbye, like a power cut. taskkill also reports an error when a helper, such as the one that opens the browser, ended by itself a moment before. Whether the program is gone is checked right after. */
  window_.cut = async () => { if (WINDOWS) spawnSync('taskkill', ['/f', '/t', '/pid', String(child.pid)], { stdio: 'ignore' }); else process.kill(-child.pid, 'SIGKILL'); await until(async () => !await answers(), 'the program to be gone', 15); };
  windows.push(window_); return window_;
}
const windows = [], up = async (run, seconds) => until(async () => { if (run.ended !== null) throw new Error('The window closed with ' + run.ended); return answers(); }, 'the program to answer', seconds);

try {
  const first = start({ crashes: true }); await up(first, 900); say('started: libraries, page and program');
  if (folder) assert.ok(!/Getting the libraries|Building the page/.test(first.text), 'the download has both already'); else assert.match(first.text, /Getting the libraries[\s\S]*Building the page/); assert.match(first.text, /Market\(Desktop\) runs at http:\/\/127\.0\.0\.1:4310/);
  const linkFile = path.join(places.secrets, 'open-link'), shown = read(linkFile);
  const opened = await until(() => read(linkFile) !== shown, 'the browser', 25).catch(() => false);
  say(opened ? 'the usual browser opened the page by itself' : 'NOTE: no browser opened the page by itself here');

  const door = await fetch(await until(() => read(linkFile).trim(), 'the link', 5), { redirect: 'manual' }), cookie = door.headers.get('set-cookie')?.split(';')[0]; assert.equal(door.status, 303); assert.ok(cookie);
  const ask = async (route, method = 'GET', body) => { const reply = await fetch(API + route, { method, headers: { cookie, 'x-market-b': '1', 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }); assert.ok(reply.ok, `${method} ${route}: ${reply.status} ${reply.ok ? '' : await reply.text()}`); return reply.json(); };
  const page = await fetch(BASE + '/', { headers: { cookie } }).then(reply => reply.text()), script = /src="([^"]+\.js)"/.exec(page)?.[1]; assert.ok(script); assert.equal((await fetch(new URL(script, BASE + '/'), { headers: { cookie } })).status, 200);
  const state = await ask('/state'); assert.ok(state.room.free > 0); assert.equal(state.room.full, false); say('the page and its data open');
  await ask('/docs/note/windows', 'PUT', { text: 'kept' }); const copy = await ask('/backup', 'POST', {}); assert.equal(copy.backups.length, 1); say(`a backup is made: ${copy.note}`);
  if (WINDOWS) { const who = execFileSync('icacls', [linkFile], { encoding: 'utf8' }); assert.ok(!/Everyone|BUILTIN\\Users|Authenticated Users/i.test(who), who); say('the private folder is closed to other Windows users'); }

  const second = start(); await until(() => second.ended !== null, 'the second window to close', 60); assert.match(second.text, /already running/); assert.equal(second.ended, 0); assert.ok(await answers()); say('a second start only opens the page again');

  await until(() => /Starting it again/.test(first.text), 'the restart', 90); assert.match(read(places.log), /made-up crash/); await up(first, 60); assert.equal((await ask('/docs/note/windows')).text, 'kept'); say('after a crash it is back by itself, and the open page goes on');

  await first.cut(); const third = start(); await up(third, 120); assert.ok(!/Getting the libraries|Building the page/.test(third.text), 'nothing is built twice');
  assert.equal((await ask('/docs/note/windows')).text, 'kept'); const symbols = (await until(async () => { const now = await ask('/state'); return now.symbols > 1_000 && now; }, 'the share list', 60).catch(() => null))?.symbols; say(`after a power cut everything is still there${symbols ? ', and the share list too' : '. NOTE: no share list, its address did not answer here'}`);
  await third.cut(); say('done');
} catch (error) {
  console.error('\nFAILED: ' + error.message); for (const [index, item] of windows.entries()) console.error(`\n--- window ${index + 1}, ended ${item.ended}\n${item.text.replace(/key=[\w-]+/g, 'key=...').split('\n').slice(-40).join('\n')}`);
  process.exitCode = 1;
} finally { for (const item of windows) if (item.ended === null) await item.cut().catch(() => {}); }
process.exit();
