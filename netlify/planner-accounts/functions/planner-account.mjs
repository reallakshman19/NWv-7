import { getStore } from '@netlify/blobs';
import { admin, getIdentityConfig } from '@netlify/identity';
import { askIdentity, readSites, servePlannerAccount } from '../service.mjs';

export default request => servePlannerAccount(request, {
  store: getStore({ name: 'planner-accounts', consistency: 'strong' }),
  sites: readSites(process.env.PLAN_SITES),
  maxAccounts: Number(process.env.PLAN_MAX_ACCOUNTS) || undefined,
  whoIs: askIdentity(getIdentityConfig()?.url),
  removeUser: id => admin.deleteUser(id),
});

export const config = { path: '/api/planner-account', rateLimit: { windowLimit: 120, windowSize: 60, aggregateBy: ['ip', 'domain'] } };
