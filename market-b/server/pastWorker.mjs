/** Runs one test of a scan on past prices beside the program, so live prices keep flowing. It only reads. */
import { DatabaseSync } from 'node:sqlite';
import { parentPort, workerData } from 'node:worker_threads';
import { createTest } from './calc/past.mjs';

const { file, shares, spec, index, since } = workerData;
const db = new DatabaseSync(file, { readOnly: true });
try {
  const read = db.prepare('SELECT day,o,h,l,c,v FROM candles_day WHERE key=? AND day>=? ORDER BY day'), test = createTest(spec, read.all(index, since));
  shares.forEach((share, at) => { test.share(share, read.all(share.key, since)); if (at % 50 === 49) parentPort.postMessage({ done: at + 1 }); });
  parentPort.postMessage({ result: test.finish() });
} finally { db.close(); }
