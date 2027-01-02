import GoTrue from 'gotrue-js';

// Signing in, through Netlify's own library. Passwords go straight to Netlify
// Identity and are never stored here. This file only adds what an app that
// also works offline needs around it.
const SESSION_KEY = 'gotrue.user';
const LOCK = 'newsapp.planner.account';
export const failure = (reason, extra) => Object.assign(new Error(reason), { reason, ...extra });

function reasonOf(error) {
  if (!error?.status) return 'offline';
  const text = String(error.message || '');
  if (error.status === 429) return 'often';
  if (error.status >= 500) return 'busy';
  if (/not confirmed/i.test(text)) return 'unconfirmed';
  if (/already been registered/i.test(text)) return 'taken';
  if (/signups not allowed/i.test(text)) return 'invited';
  if (/invalid_grant/i.test(text)) return 'password';
  return 'busy';
}
const explained = async work => { try { return await work(); } catch (error) { throw failure(reasonOf(error)); } };

export function createAccountAuth({ url, storage = window.localStorage, locks = globalThis.navigator?.locks }) {
  const client = new GoTrue({ APIUrl: `${url}/.netlify/identity` });
  // The app is on another address than the accounts. Identity answers other
  // addresses only for plain headers, so the library's own name is left out.
  client.api.defaultHeaders = {};
  // Two open windows must not use the same renewal code at once: it works a single time.
  const alone = work => (locks ? locks.request(LOCK, work) : work());
  const person = user => ({ id: user.id, email: user.email });

  function current() {
    const user = client.currentUser();
    if (!user) return null;
    try {
      const kept = JSON.parse(storage.getItem(SESSION_KEY))?.token;
      if (kept && kept.refresh_token !== user.token?.refresh_token) user.token = kept;
    } catch { /* The library reports a session it cannot read. */ }
    return user;
  }

  return {
    /** Whether people may open an account themselves, as set in Netlify. */
    canSignUp: () => explained(async () => !(await client.settings()).disable_signup),
    signUp: (email, password) => explained(async () => { const made = await client.signup(email, password); return { confirmed: Boolean(made.confirmed_at) }; }),
    signIn: (email, password) => explained(async () => person(await client.login(email, password, true))),
    resetPassword: email => explained(() => client.requestPasswordRecovery(email)),
    /** A pass that is still valid, renewed when needed. `renew` asks for a new one in any case. */
    pass: renew => alone(async () => {
      const user = current();
      if (!user) throw failure('signin');
      const session = storage.getItem(SESSION_KEY);
      try { return await user.jwt(renew); } catch (error) {
        if (error?.status >= 400 && error.status < 500 && ![408, 429].includes(error.status)) throw failure('signin');
        // The library also signs out when there was only no connection. Put the session back.
        if (session) storage.setItem(SESSION_KEY, session);
        throw failure(reasonOf(error));
      }
    }),
    // On this device only. Identity's own sign-out would end the sessions of all devices.
    signOut() { client.currentUser()?.clearSession(); storage.removeItem(SESSION_KEY); },
  };
}
