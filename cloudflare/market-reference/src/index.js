import { getArchive, updateArchive } from './archive.js';
import { DAY_MS, ecbWindow } from './ecb-calendar.js';

const API_PATH = '/v1/fx/usd-inr';
const PAGES_ORIGIN = 'https://reallakshman19.github.io';
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);
const ALLOWED_DAYS = new Set(['7', '30', '90']);

function isAllowedOrigin(origin) {
  if (origin === PAGES_ORIGIN) return true;
  try {
    const url = new URL(origin);
    return url.origin === origin && url.protocol === 'http:' && LOCAL_HOSTS.has(url.hostname);
  } catch {
    return false;
  }
}

export async function handleRequest(request, db, now = Date.now()) {
  const origin = request.headers.get('Origin');
  const headers = new Headers({ 'Cache-Control': 'no-store', Vary: 'Origin' });
  const reply = (status, body) => Response.json(body, { status, headers });

  if (origin !== null) {
    if (!isAllowedOrigin(origin)) return reply(403, { error: 'origin_not_allowed' });
    headers.set('Access-Control-Allow-Origin', origin);
  }

  const { pathname, searchParams } = new URL(request.url);
  if (pathname !== API_PATH) return reply(404, { error: 'not_found' });
  if (request.method === 'OPTIONS') {
    headers.set('Access-Control-Allow-Methods', 'GET, OPTIONS');
    return new Response(null, { status: 204, headers });
  }
  if (request.method !== 'GET') {
    headers.set('Allow', 'GET, OPTIONS');
    return reply(405, { error: 'method_not_allowed' });
  }

  const entries = [...searchParams];
  const days = entries.length === 0 ? '90' : searchParams.get('days');
  if (entries.length > 1 || !ALLOWED_DAYS.has(days)) return reply(400, { error: 'invalid_days' });
  try {
    const archive = await getArchive(db, Number(days), now);
    if (!archive) return reply(503, { error: 'archive_unavailable' });
    const today = ecbWindow(now);
    if (archive.observations.at(-1).date >= today.expectedDate &&
        now - archive.checkedAt >= 0 && now - archive.checkedAt < DAY_MS) {
      headers.set('Cache-Control', 'public, max-age=60, must-revalidate');
    }
    return reply(200, archive);
  } catch {
    console.error({ event: 'ecb_archive_read_failed' });
    return reply(503, { error: 'archive_unavailable' });
  }
}

export default {
  fetch(request, env) {
    return handleRequest(request, env.MARKET_REFERENCE_DB);
  },
  async scheduled(controller, env) {
    try {
      const result = await updateArchive(env.MARKET_REFERENCE_DB);
      console.log({ event: 'ecb_archive_update', ...result });
      if (result.outcome !== 'admitted' && result.outcome !== 'superseded') {
        throw new Error('ECB acquisition: ' + result.outcome);
      }
    } catch (error) {
      console.error({ event: 'ecb_archive_update_failed' });
      throw error;
    }
  },
};
