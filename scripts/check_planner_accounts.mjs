// Checks a deployed Planner accounts project from the outside. It signs nobody
// in and changes nothing.
//   node scripts/check_planner_accounts.mjs https://<project>.netlify.app [https://other-app-address]
import { readSites } from '../netlify/planner-accounts/service.mjs';

const [address, ...added] = process.argv.slice(2);
if (!/^https:\/\/[^/]+\/?$/.test(address || '')) { console.error('Give the address of the project, such as https://example.netlify.app'); process.exit(2); }
const root = address.replace(/\/$/, '');
let failed = 0;
async function check(name, work) {
  let problem;
  try { problem = await work(); } catch (error) { problem = error.cause?.code || error.message; }
  if (problem) failed += 1;
  console.log(`${problem ? 'PROBLEM' : 'OK     '} ${name}${problem ? `: ${problem}` : ''}`);
}
const open = (response, site) => { const allowed = response.headers.get('access-control-allow-origin'); return allowed === site || allowed === '*' ? '' : 'this address of the app is not allowed'; };
const ask = (path, options) => fetch(root + path, { ...options, signal: AbortSignal.timeout(15_000) });
const asking = (site, headers) => ({ method: 'OPTIONS', headers: { Origin: site, 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': headers } });

await check('Identity is switched on', async () => {
  const response = await ask('/.netlify/identity/settings');
  if (!response.ok) return `it answers ${response.status}. Select Enable Identity in the project`;
  const settings = await response.json();
  console.log(`        New accounts: ${settings.disable_signup ? 'by invitation only' : 'open to everyone'}`);
  return settings.autoconfirm ? 'addresses are not confirmed by mail. Switch the confirmation mail on' : '';
});
await check('The page for sign-in mails works', async () => {
  const [page, library] = await Promise.all([ask('/'), ask('/gotrue.js')]);
  return page.ok && library.ok && (await page.text()).includes('Planner account') ? '' : 'the page or its library is missing';
});
for (const site of readSites(added.join(','))) {
  await check(`Sign-in from ${site}`, async () => open(await ask('/.netlify/identity/token', asking(site, 'content-type')), site));
  await check(`Plans from ${site}`, async () => open(await ask('/api/planner-account', asking(site, 'authorization,content-type')), site));
}
await check('Nobody gets a plan without signing in', async () => {
  const response = await ask('/api/planner-account', { method: 'POST', headers: { Origin: readSites()[0], 'Content-Type': 'application/json', Authorization: 'Bearer not-a-pass' }, body: '{"action":"read"}' });
  const { code } = await response.json();
  return response.status === 401 && code === 'signin' ? '' : `it answers ${response.status} ${code || ''}. If this says busy, Identity is not reachable from the service`;
});
process.exit(failed ? 1 : 0);
