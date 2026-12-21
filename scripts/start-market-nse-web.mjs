import {createServer} from 'node:http';
import {createNseDashboardHandler} from './market-nse-dashboard.mjs';
import {NSE_PAGES_ORIGIN, NSE_WEB_PORT} from '../src/market/services/nseDashboardClient.js';

const candidate = process.argv[2] ?? NSE_PAGES_ORIGIN;
const origin = URL.canParse(candidate) ? new URL(candidate) : null;
if (process.argv.length > 3 || origin?.protocol !== 'https:' || origin.origin !== candidate) {
  process.stderr.write('Usage: npm run market:nse-web -- [https://your-site.example]\n');
  process.exit(1);
}

const client = createServer(createNseDashboardHandler({browserOrigin:origin.origin}));
client.on('error', error => {
  process.stderr.write(`NSE client could not start: ${error.message}\n`);
  process.exitCode = 1;
});
client.listen(NSE_WEB_PORT, '127.0.0.1', () => {
  process.stdout.write(`NSE client listening on 127.0.0.1:${NSE_WEB_PORT} for ${origin.origin}\n`);
});
