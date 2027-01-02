import plannerStorage from '../../utils/plannerStorage.js';
import { createAccountAuth } from './accountAuth.js';
import { accountsUrl } from './accountOption.js';
import { createAccountStore } from './accountStore.js';

const SETTLE = 4000;
const REST = 60_000;
let store = null, keeping = false;
export const plannerAccountStore = () => (store ||= createAccountStore({ url: accountsUrl(), auth: createAccountAuth({ url: accountsUrl() }) }));

/** Save a few seconds after a change, and look for changes from other devices when the
 *  app opens or comes back into view. Nothing runs on a timer, and nothing while signed out. */
export function keepPlannerAccount(account = plannerAccountStore(), planner = plannerStorage) {
  if (keeping) return;
  keeping = true;
  let timer = 0, looked = 0;
  const look = () => { clearTimeout(timer); timer = 0; if (!account.get().link) return; looked = Date.now(); void account.sync(); };
  planner.onChange(() => { if (!account.get().link) return; clearTimeout(timer); timer = setTimeout(look, SETTLE); });
  document.addEventListener('visibilitychange', () => { if (document.hidden ? timer : Date.now() - looked > REST) look(); });
  window.addEventListener('online', look);
  look();
}
