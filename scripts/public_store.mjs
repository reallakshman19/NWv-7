// Writes to the separate public repository. It must hold no trace of this one:
// commits there carry only its own name.
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { PUBLIC_STORE } from '../src/config/publicStore.js';

const NAME = PUBLIC_STORE.split('/')[1];
export const storeUrl = `https://github.com/${PUBLIC_STORE}.git`;

/** An expired key would otherwise fail, and email the owner, after every data job. */
export function reportFailure(what, error, { event = process.env.GITHUB_EVENT_NAME, quiet = ['workflow_run'] } = {}) {
  console.log(`::error::${what}: ${String(error.stderr || error.message).replace(/\s+/g, ' ').trim().slice(0, 300)}`);
  if (!quiet.includes(event)) process.exitCode = 1;
}

/** A throwaway copy of the storage repository. The key stays in the environment: never in a command, an address or a file. */
export function openStore(url, key) {
  const dir = mkdtempSync(join(tmpdir(), 'store-'));
  const git = (...args) => execFileSync('git', [
    '-c', 'credential.helper=', '-c', 'credential.helper=!f() { echo username=key; echo "password=$STORE_KEY"; }; f',
    '-c', `user.name=${NAME}`, '-c', `user.email=${NAME}@localhost`, '-c', 'commit.gpgsign=false', ...args,
  ], { cwd: dir, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, STORE_KEY: key, GIT_TERMINAL_PROMPT: '0' } });
  git('init', '-q', '-b', 'main');
  git('config', 'core.autocrlf', 'false');
  git('remote', 'add', 'origin', url);
  /** Null when the branch does not exist yet, as in a new repository. */
  const fetch = branch => {
    if (!git('ls-remote', 'origin', `refs/heads/${branch}`)) return null;
    git('fetch', '-q', '--depth', '1', 'origin', branch);
    return git('rev-parse', 'FETCH_HEAD').trim();
  };
  return {
    update() { if (fetch('main')) git('checkout', '-q', '-f', '-B', 'main', 'FETCH_HEAD'); },
    read: path => (existsSync(join(dir, path)) ? readFileSync(join(dir, path), 'utf8') : null),
    /** False when someone else saved first, for example the owner editing the list. */
    save(files) {
      for (const [path, text] of Object.entries(files)) {
        mkdirSync(dirname(join(dir, path)), { recursive: true });
        writeFileSync(join(dir, path), text);
      }
      git('add', '--', ...Object.keys(files));
      git('commit', '-q', '-m', 'Update');
      try { git('push', '-q', 'origin', 'HEAD:refs/heads/main'); return true; } catch (error) {
        if (/fetch first|non-fast-forward|cannot lock ref/i.test(error.stderr)) return false;
        throw error;
      }
    },
    /** What a branch holds now: when it was made, and its small files by name. */
    look(branch) {
      const commit = fetch(branch);
      return commit && { commit, at: Number(git('show', '-s', '--format=%ct', commit)) * 1000, read: path => { try { return git('show', `${commit}:${path}`); } catch { return null; } } };
    },
    /** Makes a branch hold exactly this folder, as a single commit without a past. `keep` names files taken from the branch as it was. */
    replace(branch, folder, { before = null, keep = [] } = {}) {
      for (const name of readdirSync(dir)) if (name !== '.git') rmSync(join(dir, name), { recursive: true, force: true });
      cpSync(folder, dir, { recursive: true });
      git('read-tree', '--empty');
      git('add', '-A', '-f', '.');
      if (before) for (const path of keep) {
        const entry = git('ls-tree', before.commit, '--', path).split(/\s+/);
        if (entry[2]) git('update-index', '--add', '--cacheinfo', `${entry[0]},${entry[2]},${path}`);
      }
      const tree = git('write-tree').trim();
      if (before && tree === git('rev-parse', `${before.commit}^{tree}`).trim()) return false;
      const commit = git('commit-tree', tree, '-m', 'Update').trim();
      git('push', '-q', '--force', 'origin', `${commit}:refs/heads/${branch}`);
      return true;
    },
    close: () => rmSync(dir, { recursive: true, force: true }),
  };
}
