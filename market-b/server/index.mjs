/** Starts Market_B. Run it with run_market_b.bat or `npm run market:b`. */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { homeFolder, HOST, paths as pathsOf, PORT } from './config.mjs';

const [major, minor] = process.versions.node.split('.').map(Number);
if (major < 22 || (major === 22 && minor < 13)) {
  console.error(`Market(Desktop) needs Node 22.13 or newer. This PC has ${process.versions.node}. Get the LTS version from https://nodejs.org`);
  process.exit(1);
}
const { createApi } = await import('./api.mjs');
const { createApp } = await import('./app.mjs');
const { createAuth, createTokenBox, readPrivate, writePrivate } = await import('./auth.mjs');
const { createServer, listen } = await import('./server.mjs');

const port = Number(process.env.MARKET_B_PORT) || PORT;
const paths = pathsOf(homeFolder());
fs.mkdirSync(paths.home, { recursive: true });
const quiet = process.argv.includes('--no-browser'), again = process.argv.includes('--again'), since = Date.now();
/** run_market_b.bat starts the program again when it ends with this number. */
const START_AGAIN = 70;

function openBrowser(address) {
  if (quiet) return console.log('Open this once in your browser:\n  ' + address);
  const [command, ...rest] = process.platform === 'win32' ? ['rundll32', 'url.dll,FileProtocolHandler', address] : process.platform === 'darwin' ? ['open', address] : ['xdg-open', address];
  const child = spawn(command, rest, { stdio: 'ignore', detached: true });
  child.on('error', () => console.log('Open this once in your browser:\n  ' + address));
  child.unref();
  return undefined;
}

// A second start only opens the page of the program that is already running. With nothing there the port
// refuses at once, so waiting costs nothing. A program that is reading in its share list needs a moment.
const linkFile = path.join(paths.secrets, 'open-link');
const busy = setTimeout(() => console.log(`The program on port ${port} is busy. Waiting for its answer.`), 3_000);
const running = await fetch(`http://${HOST}:${port}/api/mb/v1/state`, { signal: AbortSignal.timeout(30_000) }).then(reply => reply.status === 401, () => false);
clearTimeout(busy);
if (running && readPrivate(linkFile)) {
  console.log('Market(Desktop) is already running.');
  openBrowser(readPrivate(linkFile));
  setTimeout(() => process.exit(0), 500);
} else {
  const tokens = createTokenBox({ folder: paths.secrets });
  if (fs.existsSync(paths.log) && fs.statSync(paths.log).size > 5 * 1024 * 1024) fs.renameSync(paths.log, paths.log + '.old');
  const log = text => {
    const line = `${new Date().toISOString()} ${tokens.hide(text)}`;
    console.log(line);
    try { fs.appendFileSync(paths.log, line + '\n'); } catch { /* a full disk must not stop the program */ }
  };
  const auth = createAuth({ folder: paths.secrets, port });
  let app; try { app = createApp({ paths, tokens, log }); } catch (error) { log(error.code === 'full' ? error.message : 'Market(Desktop) could not start: ' + (error.stack ?? error)); process.exit(1); }
  const server = createServer({ app, api: createApi(app), auth, site: fileURLToPath(new URL('../dist', import.meta.url)), log });
  try { await listen(server, port); }
  catch (error) {
    console.error(error.code === 'EADDRINUSE' ? `Another program is using port ${port}. Close it, or set MARKET_B_PORT to another number.` : error.message);
    process.exit(1);
  }
  const link = () => { const address = `http://${HOST}:${port}${auth.launchPath()}`; try { writePrivate(linkFile, address); } catch (error) { log('The start link was not kept: ' + error.message); } return address; };
  auth.onNewKey(link);
  app.start();
  log(`Market(Desktop) runs at http://${HOST}:${port}. Data is in ${paths.home}. Close this window to stop it.`);
  // After a crash the page that is still open finds the program again by itself.
  if (again) link(); else openBrowser(link());

  let stopping = false;
  const stop = async () => {
    if (stopping) return;
    stopping = true;
    fs.rmSync(linkFile, { force: true });
    server.close(); server.closeAllConnections();
    await app.stop();
    process.exit(0);
  };
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP', 'SIGBREAK']) process.on(signal, stop);
  process.on('unhandledRejection', error => log('Unexpected: ' + (error?.stack ?? error)));
  // What is kept is safe at any moment. A fresh start is better than going on half broken, but not again and again.
  process.on('uncaughtException', error => { log('Stopped by an error: ' + (error?.stack ?? error)); process.exit(Date.now() - since > 60_000 ? START_AGAIN : 1); });
}
