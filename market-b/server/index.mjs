/** Starts Market_B. Run it with run_market_b.bat or `npm run market:b`. */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { homeFolder, HOST, paths as pathsOf, PORT } from './config.mjs';

const [major, minor] = process.versions.node.split('.').map(Number);
if (major < 22 || (major === 22 && minor < 13)) {
  console.error(`Market_B needs Node 22.13 or newer. This PC has ${process.versions.node}. Get the LTS version from https://nodejs.org`);
  process.exit(1);
}
const { createApi } = await import('./api.mjs');
const { createApp } = await import('./app.mjs');
const { createAuth, createTokenBox, readPrivate, writePrivate } = await import('./auth.mjs');
const { createServer, listen } = await import('./server.mjs');

const port = Number(process.env.MARKET_B_PORT) || PORT;
const paths = pathsOf(homeFolder());
fs.mkdirSync(paths.home, { recursive: true });
const quiet = process.argv.includes('--no-browser');

function openBrowser(address) {
  if (quiet) return console.log('Open this once in your browser:\n  ' + address);
  const [command, ...rest] = process.platform === 'win32' ? ['rundll32', 'url.dll,FileProtocolHandler', address] : process.platform === 'darwin' ? ['open', address] : ['xdg-open', address];
  const child = spawn(command, rest, { stdio: 'ignore', detached: true });
  child.on('error', () => console.log('Open this once in your browser:\n  ' + address));
  child.unref();
  return undefined;
}

// A second start only opens the page of the program that is already running.
const linkFile = path.join(paths.secrets, 'open-link');
const running = await fetch(`http://${HOST}:${port}/api/mb/v1/state`, { signal: AbortSignal.timeout(1_500) }).then(reply => reply.status === 401, () => false);
if (running && readPrivate(linkFile)) {
  console.log('Market_B is already running.');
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
  const app = createApp({ paths, tokens, log });
  const server = createServer({ app, api: createApi(app), auth, site: fileURLToPath(new URL('../dist', import.meta.url)), log });
  try { await listen(server, port); }
  catch (error) {
    console.error(error.code === 'EADDRINUSE' ? `Another program is using port ${port}. Close it, or set MARKET_B_PORT to another number.` : error.message);
    process.exit(1);
  }
  const link = () => { const address = `http://${HOST}:${port}${auth.launchPath()}`; writePrivate(linkFile, address); return address; };
  auth.onNewKey(link);
  app.start();
  log(`Market_B runs at http://${HOST}:${port}. Data is in ${paths.home}. Close this window to stop it.`);
  openBrowser(link());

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
}
