// Drives the built site as a phone and a computer of one person, with the real
// account service, the real page behind the sign-in mails and a stand-in for
// Netlify Identity. Needs a build made with --base /app/ and
// VITE_PLANNER_ACCOUNTS_URL=https://accounts.example
//   ACCOUNTS_DIST=dist-accounts node scripts/test_planner_accounts_browser.mjs
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { askIdentity, servePlannerAccount } from '../netlify/planner-accounts/service.mjs';
import { faintText, smallControls } from './planner_browser_checks.mjs';

const HOME = 'https://accounts.example';
const IDENTITY = `${HOME}/.netlify/identity`;
const SITE = 'http://127.0.0.1:4197';
const SHOTS = process.env.ACCOUNTS_SHOTS;
const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1', '--port', '4197', '--strictPort', '--base', '/app/', '--outDir', process.env.ACCOUNTS_DIST || 'dist-accounts'], { stdio: 'ignore' });

const kept = new Map();
let edition = 0;
const store = {
  async getWithMetadata(key) { const found = kept.get(key); return found ? { etag: found.etag, data: JSON.parse(found.text) } : null; },
  async setJSON(key, value, { onlyIfMatch, onlyIfNew }) {
    if (onlyIfNew ? kept.has(key) : kept.get(key)?.etag !== onlyIfMatch) return { modified: false };
    const etag = `"v${++edition}"`;
    kept.set(key, { etag, text: JSON.stringify(value) });
    return { modified: true, etag };
  },
  async delete(key) { kept.delete(key); },
  async list() { return { blobs: [...kept.keys()] }; },
};

// Identity as its source describes it: an invitation works once, a pass ends, and a renewal code works once.
const AMMA = { id: '0a000000-0000-4000-8000-00000000000a', email: 'amma@example.com', confirmed_at: null, password: null };
const people = [AMMA], invites = new Map([['invite-1', AMMA]]), renewals = new Map(), passes = new Map();
let number = 0, lasts = 3600;
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
function session(person) {
  const exp = Math.floor(Date.now() / 1000) + lasts;
  const pass = `h.${Buffer.from(JSON.stringify({ exp, n: ++number })).toString('base64url')}.s`;
  passes.set(pass, { person, exp });
  renewals.set(`renew-${number}`, person);
  return json({ access_token: pass, refresh_token: `renew-${number}`, expires_in: lasts, token_type: 'bearer' });
}
async function identity(url, { method = 'GET', headers, body }) {
  const pass = passes.get(String(headers.authorization || headers.Authorization || '').slice(7));
  const person = pass && pass.exp > Date.now() / 1000 && people.includes(pass.person) ? pass.person : null;
  switch (`${method} ${url.slice(IDENTITY.length)}`) {
    case 'GET /settings': return json({ disable_signup: true, autoconfirm: false });
    case 'GET /user': return person ? json({ id: person.id, email: person.email, confirmed_at: person.confirmed_at }) : json({ msg: 'Invalid token' }, 401);
    case 'POST /logout': for (const [code, owner] of renewals) if (owner === person) renewals.delete(code); return new Response(null, { status: 204 });
    case 'POST /verify': {
      const { token, password } = JSON.parse(body), invited = invites.get(token);
      if (!invited) return json({ msg: 'Not found' }, 404);
      invites.delete(token);
      Object.assign(invited, { password, confirmed_at: new Date().toISOString() });
      return session(invited);
    }
    case 'POST /token': {
      const given = new URLSearchParams(body);
      if (given.get('grant_type') === 'refresh_token') {
        const owner = renewals.get(given.get('refresh_token'));
        renewals.delete(given.get('refresh_token'));
        return owner ? session(owner) : json({ error: 'invalid_grant', error_description: 'Invalid Refresh Token' }, 400);
      }
      const found = people.find(one => one.email === given.get('username') && one.password === given.get('password'));
      return found ? session(found) : json({ error: 'invalid_grant', error_description: 'No user found with that email, or password invalid.' }, 400);
    }
    default: return json({ msg: 'Not found' }, 404);
  }
}
async function home(request) {
  const url = request.url(), path = new URL(url).pathname, options = { method: request.method(), headers: request.headers(), body: request.postData() || undefined };
  if (path === '/api/planner-account') {
    return servePlannerAccount(new Request(url, options.method === 'POST' ? { ...options, headers: { ...options.headers, origin: SITE } } : { method: options.method, headers: { origin: SITE } }),
      { store, sites: [SITE], whoIs: askIdentity(IDENTITY, (to, more) => identity(to, more)), removeUser: async id => { people.splice(people.findIndex(one => one.id === id), 1); } });
  }
  if (url.startsWith(IDENTITY)) {
    const response = await identity(url, options);
    response.headers.set('access-control-allow-origin', options.headers.origin || '*');
    return response;
  }
  const file = path === '/gotrue.js' ? 'node_modules/gotrue-js/browser/gotrue.js' : `netlify/planner-accounts/public${path === '/' ? '/index.html' : path}`;
  const type = { js: 'text/javascript', css: 'text/css', html: 'text/html' }[file.split('.').pop()];
  return new Response(await readFile(file), { headers: { 'content-type': type } });
}

const sent = [];
let browser;
async function open(options = {}, theme = 'light') {
  const context = await browser.newContext({ serviceWorkers: 'block', timezoneId: 'Asia/Muscat', viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, ...options });
  await context.addInitScript(value => { if (location.protocol.startsWith('http') && !localStorage.getItem('dailyEventAI_settings')) localStorage.setItem('dailyEventAI_settings', JSON.stringify({ theme: value })); }, theme);
  const page = await context.newPage();
  page.online = true;
  await context.route('**/*', async route => {
    const request = route.request();
    if (request.url().startsWith(HOME)) {
      sent.push({ page, url: request.url() });
      if (!page.online) return route.abort('internetdisconnected');
      const response = await home(request);
      return route.fulfill({ status: response.status, headers: Object.fromEntries(response.headers), body: Buffer.from(await response.arrayBuffer()) });
    }
    return request.url().startsWith(SITE) ? route.continue() : route.fulfill({ status: 200, body: '' });
  });
  page.problems = [];
  page.on('pageerror', error => page.problems.push(String(error)));
  page.button = name => page.getByRole('button', { name, exact: true });
  page.planner = async () => { await page.goto('about:blank'); await page.goto(`${SITE}/app/#/my-planner`); await page.getByRole('tab', { name: /^Week/ }).waitFor({ timeout: 30000 }); };
  page.see = text => page.locator('main').getByText(text).first().waitFor({ timeout: 8000 });
  page.add = async title => { await page.button('+ Add item').click(); await page.getByLabel(/^Title/).fill(title); await page.button('Add item').click(); await page.see(title); };
  page.account = () => page.getByRole('button', { name: /^(Account \(optional\)|Your account)$/ }).click();
  page.signIn = async password => { await page.getByLabel('Email').fill(AMMA.email); await page.getByLabel('Password').fill(password); await page.button('Sign in').click(); };
  page.shot = async name => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.jpg`, type: 'jpeg', quality: 60 }); };
  page.layout = async name => {
    if (page.viewportSize().width < 768) assert.deepEqual(await smallControls(page), [], `${name}: controls too small`);
    assert.deepEqual(await faintText(page), [], `${name}: text too faint`);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), `${name}: scrolls sideways`);
  };
  return page;
}
const stored = () => Object.values(JSON.parse(kept.get(`plan/${AMMA.id}`)?.text || '{"plan":{}}').plan).flat().map(item => item.title).sort();
async function until(work, name) { for (let i = 0; i < 80; i++) { if (await work()) return; await new Promise(done => setTimeout(done, 100)); } throw new Error(`never happened: ${name}`); }
const passed = [];
const check = async (name, work) => { await work(); passed.push(name); };

try {
  for (let i = 0; ; i++) { try { if ((await fetch(`${SITE}/app/`)).ok) break; } catch { /* starting */ } if (i > 100) throw new Error('no preview'); await new Promise(done => setTimeout(done, 100)); }
  browser = await chromium.launch({ executablePath: process.env.NW_BROWSER || undefined });
  const [phone, laptop, mail] = [await open(), await open({ viewport: { width: 1366, height: 900 }, hasTouch: false, isMobile: false }, 'dark'), await open()];

  await check('Planner works without an account, and shows and sends nothing about one', async () => {
    await phone.planner();
    await phone.add('Dentist');
    assert.doesNotMatch(await phone.locator('main').innerText(), /account|sign in/i);
    assert.equal(sent.length, 0);
  });
  await check('an invited person chooses a password, and the code leaves the address bar', async () => {
    await mail.goto(`${HOME}/#invite_token=invite-1`);
    await mail.getByText('Choose a password to open your account.').waitFor();
    assert.equal(mail.url(), `${HOME}/`);
    assert.ok(invites.has('invite-1'), 'opening the page alone uses nothing up');
    await mail.getByLabel('New password').fill('short');
    await mail.button('Open my account').click();
    await mail.getByText('Use at least 10 characters.').waitFor();
    await mail.getByLabel('New password').fill('a long password');
    await mail.shot('1-mail-page');
    await mail.button('Open my account').click();
    await mail.getByText(/Your account is ready/).waitFor();
  });
  await check('the one entry is in Transfer', async () => {
    await phone.button('Transfer').click();
    await phone.button('Use an account').scrollIntoViewIfNeeded();
    await phone.layout('transfer'); await phone.shot('2-entry');
    assert.equal(sent.filter(entry => entry.page === phone).length, 0);
    await phone.button('Use an account').click();
    await phone.getByLabel('Email').waitFor();
    await phone.layout('sign in'); await phone.shot('3-sign-in');
  });
  await check('the icon fits beside the menu on narrow phones, and opens the same step', async () => {
    await phone.button('Close').click();
    await phone.locator('.nw-toast-region button').last().click().catch(() => {});
    for (const width of [390, 360, 320]) {
      await phone.setViewportSize({ width, height: 844 });
      const [icon, menu, title] = await Promise.all([phone.getByRole('button', { name: 'Account (optional)' }), phone.getByTitle('More Options'), phone.getByRole('heading', { level: 1 })].map(part => part.boundingBox()));
      assert.ok(Math.abs(icon.y - menu.y) < 2 && icon.x + icon.width <= menu.x + 1 && menu.x + menu.width <= width, `icon beside the menu at ${width}: ${JSON.stringify({ icon, menu })}`);
      assert.ok(title.x + title.width <= icon.x, `title clear of the icon at ${width}`);
      if (width > 320) await phone.layout(`icon ${width}`);
      await phone.shot(`6-icon-${width}`);
    }
    await phone.setViewportSize({ width: 390, height: 844 });
    await phone.account();
    await phone.getByLabel('Email').waitFor();
  });
  await check('a wrong password is explained, and a plan already here is not sent unasked', async () => {
    await phone.signIn('wrong');
    await phone.getByText('This email and password do not match an account.').waitFor();
    await phone.signIn('a long password');
    await phone.getByText(/This device already has a plan with 1 item/).waitFor();
    await phone.layout('choice'); await phone.shot('4-choice');
    assert.deepEqual(stored(), []);
    await phone.button('Add this plan to my account').click();
    await phone.getByText(/^Saved in your account/).waitFor();
    await phone.layout('account'); await phone.shot('5-account');
    assert.deepEqual(stored(), ['Dentist']);
    await phone.button('Close').click();
  });
  await check('the plan opens on a second device, and a change there reaches the first', async () => {
    await laptop.planner();
    await laptop.account();
    await laptop.signIn('a long password');
    await laptop.getByText(/^Saved in your account/).waitFor();
    await laptop.button('Close').click();
    await laptop.see('Dentist');
    await laptop.add('Groceries');
    await until(() => stored().length === 2, 'saved by itself');
    await phone.planner();
    await phone.see('Groceries');
  });
  await check('an ended pass is renewed, also by two windows at once', async () => {
    for (const pass of passes.values()) pass.exp = 0;
    await phone.evaluate(() => { const saved = JSON.parse(localStorage.getItem('gotrue.user')); saved.token.access_token = `h.${btoa(JSON.stringify({ exp: 1 }))}.s`; saved.token.expires_at = 1; localStorage.setItem('gotrue.user', JSON.stringify(saved)); });
    const second = await phone.context().newPage();
    await Promise.all([phone.reload(), second.goto(`${SITE}/app/#/my-planner`)]);
    await phone.getByRole('tab', { name: /^Week/ }).waitFor();
    await phone.add('Call Mum');
    await until(() => stored().includes('Call Mum'), 'saved after the renewal');
    assert.equal(await phone.getByText(/Sign in again/).count(), 0);
    await second.close();
  });
  await check('changes made without a connection are sent later', async () => {
    phone.online = false;
    await phone.add('Offline note');
    await phone.waitForTimeout(5000);
    assert.ok(!stored().includes('Offline note'));
    phone.online = true;
    await phone.planner();
    await until(() => stored().includes('Offline note'), 'sent when back');
  });
  await check('signing out keeps the plan here and stops sending', async () => {
    await phone.account();
    await phone.button('Sign out').click();
    await phone.getByRole('group', { name: 'Sign out' }).getByRole('button', { name: 'Sign out' }).click();
    await phone.getByText(/works fully without an account/).waitFor();
    await phone.button('Close').click();
    await phone.see('Offline note');
    const before = sent.length;
    await phone.add('After signing out');
    await phone.planner();
    await phone.see('After signing out');
    assert.equal(sent.length, before);
    assert.doesNotMatch(await phone.locator('main').innerText(), /account|sign in/i);
  });
  await check('deleting the account removes the stored plan and keeps the one here', async () => {
    await laptop.account();
    await laptop.button('Delete my account').click();
    await laptop.button('Delete account').click();
    await laptop.getByText(/works fully without an account/).waitFor();
    assert.deepEqual([stored(), people.length], [[], 0]);
    await laptop.button('Close').click();
    await laptop.see('Groceries');
  });
  for (const page of [phone, laptop, mail]) assert.deepEqual(page.problems, []);
} catch (error) {
  for (const [i, context] of (browser?.contexts() || []).entries()) for (const page of context.pages()) console.log(`--- page ${i}`, page.url(), (await page.locator('body').innerText().catch(() => '')).slice(0, 1500));
  throw error;
} finally {
  console.log(passed.map(name => `ok  ${name}`).join('\n'));
  await browser?.close();
  server.kill();
}
