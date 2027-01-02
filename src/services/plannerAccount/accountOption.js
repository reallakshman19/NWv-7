import { ownServiceUrl } from '../followingSchedule.js';

// A Planner account is an optional extra, off unless the site was built with
// an address. Even then nothing here asks for one: without an account this
// file reads one key of this browser and does nothing else.
// Steps to switch it on: docs/operations/PLANNER_ACCOUNTS_NETLIFY.md
export const ACCOUNT_KEY = 'newsapp.planner.account.v1';
export const accountsUrl = (address = import.meta.env.VITE_PLANNER_ACCOUNTS_URL) => ownServiceUrl(address).replace(/\/+$/, '');

export function hasPlannerAccount(storage = globalThis.localStorage) {
  try { return Boolean(storage.getItem(ACCOUNT_KEY)); } catch { return false; }
}

/** Keep the plan of someone who signed in earlier up to date. Sign-in code is fetched only for them. */
export const resumePlannerAccount = import.meta.env.VITE_PLANNER_ACCOUNTS_URL
  ? async (load = () => import('./accountRuntime.js')) => {
    if (!hasPlannerAccount()) return false;
    try { (await load()).keepPlannerAccount(); return true; } catch { return false; }
  } : async () => false;
