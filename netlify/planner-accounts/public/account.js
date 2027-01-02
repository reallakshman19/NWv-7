// The page behind the links in Netlify's sign-in mails: accept an invitation,
// confirm an address, or choose a new password. People sign in from the app.
const STEPS = {
  invite_token: { intro: 'Choose a password to open your account.', button: 'Open my account', password: true, done: 'Your account is ready. Go back to Planner in the app and sign in with your email and this password.' },
  recovery_token: { intro: 'Choose a new password.', button: 'Save password', password: true, done: 'Your new password is saved, and other devices were signed out. Go back to Planner in the app and sign in.' },
  confirmation_token: { intro: 'Confirm that this is your email address.', button: 'Confirm my address', done: 'Your address is confirmed. Go back to Planner in the app and sign in.' },
};
export const MIN_PASSWORD = 10;

export function readStep(hash) {
  const given = new URLSearchParams(String(hash || '').replace(/^#\/?/, ''));
  const kind = Object.keys(STEPS).find(name => given.get(name));
  return kind ? { kind, token: given.get(kind), ...STEPS[kind] } : null;
}

// A mail link works once. Nothing is sent until the person presses the button,
// so a mail scanner that opens the page cannot use it up.
export function createStep({ kind, token }, auth) {
  let user = null;
  return async password => {
    if (kind === 'invite_token') user = await auth.acceptInvite(token, password);
    else {
      user ||= await (kind === 'recovery_token' ? auth.recover(token) : auth.confirm(token));
      if (kind === 'recovery_token') await user.update({ password });
    }
    // Ends every session of this account, so after a reset a lost phone is out too.
    await user.logout();
  };
}

export function start({ document, location, history, GoTrue }) {
  const step = readStep(location.hash);
  if (!step) return;
  // The code leaves the address bar and the history at once.
  history.replaceState(null, '', location.pathname);
  const find = id => document.getElementById(id);
  const message = find('message'), form = find('form'), password = find('password'), send = find('send');
  const run = createStep(step, new GoTrue({ APIUrl: `${location.origin}/.netlify/identity` }));
  message.textContent = step.intro;
  send.textContent = step.button;
  find('passwords').hidden = !step.password;
  form.hidden = false;
  find('show').addEventListener('change', event => { password.type = event.target.checked ? 'text' : 'password'; });
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (step.password && password.value.length < MIN_PASSWORD) { message.textContent = `Use at least ${MIN_PASSWORD} characters.`; password.focus(); return; }
    send.disabled = true;
    try {
      await run(password.value);
      form.remove();
      message.textContent = step.done;
    } catch (error) {
      send.disabled = false;
      message.textContent = [401, 404, 422].includes(error?.status) ? 'This link has expired or was already used. Ask for a new mail.' : 'That did not work. Check your connection and try again.';
    }
  });
}

// The library's browser file puts its class under `default`.
if (typeof window !== 'undefined' && window.GoTrue) start({ document, location, history, GoTrue: window.GoTrue.default || window.GoTrue });
