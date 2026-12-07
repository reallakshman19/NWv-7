import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const HASH = /^[0-9a-f]{64}$/;
export const RECEIPT = 'pages-data-receipt.json';
export const SNAPSHOTS = [
  'newsdata/sections_latest.json', 'newsdata/breaking_latest.json',
  'newsdata/insight_latest.json', 'newsdata/buzz_retained_latest.json',
  'data/weather_snapshot.json',
];
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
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
  await writeFile(path.join(root, RECEIPT), JSON.stringify({ version: 1, input, snapshots }) + '\n');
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
    console.log('Live Pages Sections, Breaking, Insight, Buzz and weather match the release receipt.');
  } else {
    throw new Error('Expected needs, write, or verify');
  }
}
