import { getStore } from '@netlify/blobs';
import { readSites, serveSharedPlan } from '../service.mjs';

export default request => serveSharedPlan(request, {
  store: getStore({ name: 'shared-plans', consistency: 'strong' }),
  sites: readSites(process.env.PLAN_SITES),
});

export const config = { path: '/api/shared-plan', rateLimit: { windowLimit: 120, windowSize: 60, aggregateBy: ['ip', 'domain'] } };
