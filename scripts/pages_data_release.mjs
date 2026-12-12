import {SHARED_PUBLICATION_PATHS} from '../src/utils/sharedPublication.js';
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const HASH = /^[0-9a-f]{64}$/;
export const RECEIPT = 'pages-data-receipt.json';
export const SNAPSHOTS = SHARED_PUBLICATION_PATHS;
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const insightRoot = 'newsdata/insight_story_first/';
const insightManifest = insightRoot + 'manifest.json';
// Optional publication, never a release gate. Record availability and exact
// content-addressed closure using the same existing deployment receipt.
export async function insightReceipt(root) {
  const files = {};
  const load = async file => {
    const bytes = await readFile(path.join(root, file));
    const json = JSON.parse(bytes.toString('utf8'));
    files[file] = hash(bytes);
    const immutable = /-([a-f0-9]{64})\.json$/.exec(file);
    if (immutable && files[file] !== immutable[1]) throw Error('Content address mismatch: ' + file);
    return json;
  };
  try {
    const manifest = await load(insightManifest);
    if (!Array.isArray(manifest.stories) || !manifest.stories.length || manifest.version !== 1) throw Error('Missing usable manifest stories');
    if (!Number.isFinite(manifest.referenceMs) || manifest.referenceMs <= 0) throw Error('Invalid manifest clock');
    const details = new Set();
    const add = story => {
      for (const row of [story, ...(story.alternateBriefings || [])]) {
        if (!/^detail-[a-f0-9]{64}\.json$/.test(row.detail)) throw Error('Invalid detail path');
        details.add(row.detail);
      }
    };
    manifest.stories.forEach(add);
    if (manifest.candidatePool) {
      const file = manifest.candidatePool.file;
      if (!/^candidates-[a-f0-9]{64}\.json$/.test(file)) throw Error('Invalid candidate path');
      const pool = await load(insightRoot + file);
      if (!Array.isArray(pool.stories)) throw Error('Invalid candidate pool');
      pool.stories.forEach(add);
    }
    for (const file of details) await load(insightRoot + file);
    return {status: 'available', referenceMs: manifest.referenceMs, files};
  } catch (error) {
    console.warn('::warning::Insight publication incomplete: ' + error.message);
    return {status: 'unavailable', files};
  }
}
const validHash = value => typeof value === 'string' && HASH.test(value);
const request = () => ({ cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(10000) });

function pageRoot(value) {
  const root = new URL(value);
  if (root.protocol !== 'https:' || root.username || root.password || root.hash || root.search) {
    throw new Error('Invalid public Pages URL');
  }
  root.pathname = root.pathname.replace(/\/?$/, '/');
  return root;
}

export async function writeReceipt(root, input) {
  if (!validHash(input)) throw new Error('Invalid Pages data digest');
  const snapshots = Object.fromEntries(await Promise.all(SNAPSHOTS.map(async file => {
    const bytes = await readFile(path.join(root, file));
    if (!JSON.parse(bytes.toString('utf8')) || bytes.length === 0) throw new Error('Invalid Pages JSON: ' + file);
    return [file, hash(bytes)];
  })));
  await writeFile(path.join(root, RECEIPT), JSON.stringify({ version: 1, input, snapshots, insight: await insightReceipt(root) }) + '\n');
}

async function readReceipt(root, input, fetcher) {
  const url = new URL(RECEIPT, root);
  url.searchParams.set('data_check', input);
  const response = await fetcher(url, request());
  if (!response.ok) throw new Error('Pages data receipt is not available');
  const receipt = await response.json();
  if (receipt?.version !== 1 || !validHash(receipt.input)
    || !SNAPSHOTS.every(file => validHash(receipt.snapshots?.[file]))) {
    throw new Error('Invalid Pages data receipt');
  }
  return receipt;
}

export async function needsPublication(url, input, fetcher = fetch) {
  if (!validHash(input)) throw new Error('Invalid Pages data digest');
  // An absent receipt on older deployments or an unreachable live probe
  // cannot suppress an otherwise eligible publication.
  try { return (await readReceipt(pageRoot(url), input, fetcher)).input !== input; }
  catch { return true; }
}

export async function verifyDataOnce(url, input, fetcher = fetch) {
  if (!validHash(input)) throw new Error('Invalid Pages data digest');
  const root = pageRoot(url);
  const receipt = await readReceipt(root, input, fetcher);
  if (receipt.input !== input) throw new Error('Live Pages still serves an older data receipt');
  await Promise.all(SNAPSHOTS.map(async file => {
    const endpoint = new URL(file, root);
    endpoint.searchParams.set('data_check', input);
    const response = await fetcher(endpoint, request());
    if (!response.ok || hash(Buffer.from(await response.arrayBuffer())) !== receipt.snapshots[file]) {
      throw new Error('Live Pages snapshot does not match its release receipt: ' + file);
    }
  }));
  if (receipt.insight?.status === 'available') {
    // Advisory only: verify every declared immutable asset, without making
    // unrelated app deployment depend on optional Insight availability.
    const entries = Object.entries(receipt.insight.files || {});
    let failures = 0;
    for (let offset = 0; offset < entries.length; offset += 8) {
      await Promise.all(entries.slice(offset, offset + 8).map(async ([file, expected]) => {
        try {
          if (!/^newsdata\/insight_story_first\/(?:manifest|(?:detail|candidates)-[a-f0-9]{64})\.json$/.test(file) || !validHash(expected)) throw Error('Invalid receipt entry');
          const response = await fetcher(new URL(file, root), request());
          if (!response.ok || hash(Buffer.from(await response.arrayBuffer())) !== expected) throw Error('Asset unavailable or changed');
        } catch { failures++; console.warn('::warning::Insight asset not verified: ' + file); }
      }));
    }
    console.log('Insight publication receipt: ' + (entries.length - failures) + '/' + entries.length + ' assets verified');
  } else console.warn('::warning::No complete Story-First publication in this release');
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const [, , mode, root, input] = process.argv;
  if (mode === 'needs') {
    console.log('publish=' + await needsPublication(root, input));
  } else if (mode === 'write') {
    await writeReceipt(root, input);
  } else if (mode === 'verify') {
    let failure;
    for (let attempt = 0; attempt < 6; attempt++) {
      try { await verifyDataOnce(root, input); failure = null; break; }
      catch (error) { failure = error; if (attempt < 5) await new Promise(resolve => setTimeout(resolve, 5000)); }
    }
    if (failure) throw failure;
    console.log('All 15 public snapshot files match the live Pages release receipt.');
  } else {
    throw new Error('Expected needs, write, or verify');
  }
}
