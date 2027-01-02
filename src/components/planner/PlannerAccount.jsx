import React, { useEffect, useId, useState, useSyncExternalStore } from 'react';
import PlannerSheet from './PlannerSheet.jsx';
import { Careful, Problem } from './PlannerSteps.jsx';
import { useStep } from './useStep.js';
import { keepPlannerAccount, plannerAccountStore } from '../../services/plannerAccount/accountRuntime.js';
import { accountMessage, needsPerson } from '../../services/plannerAccount/accountStore.js';

export const MIN_PASSWORD = 10;
const items = count => `${count} item${count === 1 ? '' : 's'}`;
const PRIVACY = 'Your plan is kept in the Netlify account of whoever runs this site. Other people with an account cannot open it, but the person who runs the site could.';

function EmailForm({ id, email, onEmail, fixed, password, onPassword, isNew, busy, error, submit, onSubmit, children }) {
  return <form className="nw-form" noValidate onSubmit={event => { event.preventDefault(); onSubmit(); }}>
    <label htmlFor={`${id}-email`}>Email<input id={`${id}-email`} type="email" inputMode="email" autoComplete="username" autoCapitalize="none" spellCheck={false}
      value={email} readOnly={fixed} onChange={event => onEmail(event.target.value)} /></label>
    {onPassword && <label htmlFor={`${id}-password`}>Password<input id={`${id}-password`} type="password" autoComplete={isNew ? 'new-password' : 'current-password'}
      value={password} onChange={event => onPassword(event.target.value)} /></label>}
    {children}
    <Problem text={error} />
    <div className="nw-sheet__actions"><button type="submit" className="nw-btn nw-btn--primary" disabled={busy}>{busy ? 'One moment…' : submit}</button></div>
  </form>;
}

function SignedOut({ store, known = '' }) {
  const id = useId();
  const [mode, setMode] = useState('in');
  const [email, setEmail] = useState(known);
  const [password, setPassword] = useState('');
  const [note, setNote] = useState('');
  const address = email.trim();
  const show = next => { setMode(next); setNote(''); };
  const steps = useStep(async kind => {
    if (kind === 'open') {
      const result = await store.canSignUp();
      if (result.ok && !result.open) return { ok: false, error: accountMessage('invited') };
      if (result.ok) show('new');
      return result;
    }
    if (!/^\S+@\S+$/.test(address)) return { ok: false, error: 'Enter your email address.' };
    if (kind === 'reset') {
      const result = await store.resetPassword(address);
      if (result.ok) setNote(`If ${address} has an account, a mail from no-reply@netlify.com is on its way. Open its link to choose a new password.`);
      return result;
    }
    if (kind === 'new') {
      if (password.length < MIN_PASSWORD) return { ok: false, error: `Use at least ${MIN_PASSWORD} characters.` };
      const result = await store.signUp(address, password);
      if (!result.ok) return result;
      if (!result.confirmed) { show('in'); setPassword(''); setNote(`Open the link in the mail from no-reply@netlify.com to ${address}. Then sign in here.`); return result; }
    }
    if (!password) return { ok: false, error: 'Enter your password.' };
    return store.signIn(address, password);
  });
  const go = next => { show(next); steps.setError(''); };
  const shared = { id, email, onEmail: setEmail, fixed: Boolean(known), busy: steps.busy, error: steps.error };
  return <>
    {!known && <p>Planner works fully without an account. With one, your plan is also saved online and is the same on all your devices.</p>}
    {note && <p role="status"><strong>{note}</strong></p>}
    {mode === 'reset' ? <EmailForm {...shared} submit="Send mail" onSubmit={() => steps.run('reset')} />
      : <EmailForm {...shared} password={password} onPassword={setPassword} isNew={mode === 'new'} submit={mode === 'new' ? 'Create account' : 'Sign in'} onSubmit={() => steps.run(mode)}>
        {mode === 'new' && <p className="nw-hint">At least {MIN_PASSWORD} characters. Don’t use one you have elsewhere.</p>}
      </EmailForm>}
    <div className="nw-sheet__actions">
      {mode !== 'in' && <button type="button" className="nw-btn" disabled={steps.busy} onClick={() => go('in')}>Back to sign in</button>}
      {mode === 'in' && !known && <button type="button" className="nw-btn" disabled={steps.busy} onClick={() => steps.run('open')}>Create an account</button>}
      {mode === 'in' && <button type="button" className="nw-btn" disabled={steps.busy} onClick={() => go('reset')}>Forgot password</button>}
    </div>
    {!known && <p className="nw-hint">{PRIVACY}</p>}
  </>;
}

function Choice({ store, choice, onCancel }) {
  const { busy, error, run } = useStep(store.choose);
  return <>
    <p>This device already has a plan with {items(choice.here)}. Your account has {choice.there ? items(choice.there) : 'none yet'}.</p>
    <p className="nw-hint">Nothing is deleted either way.</p>
    <Problem text={error} />
    <div className="nw-sheet__actions">
      <button type="button" className="nw-btn nw-btn--primary" disabled={busy} onClick={() => run({ add: true })}>Add this plan to my account</button>
      <button type="button" className="nw-btn" disabled={busy} onClick={() => run({ add: false })}>Keep it apart</button>
      <button type="button" className="nw-btn" disabled={busy} onClick={onCancel}>Cancel</button>
    </div>
    <p className="nw-hint">“Keep it apart” shows your account’s plan. This device’s own plan comes back when you sign out.</p>
  </>;
}

function Account({ store, state, onDownload }) {
  const { link, problem } = state;
  const check = useStep(async () => { await store.sync(); return { ok: true }; });
  const saved = store.isSaved();
  const at = link.syncedAt && new Date(link.syncedAt).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' });
  return <>
    <p>Signed in as <strong>{link.email}</strong></p>
    <p role="status" className="nw-hint">{problem ? accountMessage(problem) : saved ? `Saved in your account. Last checked ${at}.` : 'Your latest changes are on this device and will be sent when you are online.'}</p>
    {link.left > 0 && <p className="nw-hint">{items(link.left)} cannot be saved in the account and {link.left === 1 ? 'stays' : 'stay'} on this device only.</p>}
    {problem === 'signin' ? <SignedOut store={store} known={link.email} />
      : <button type="button" className="nw-btn" disabled={check.busy} onClick={() => check.run()}>{check.busy ? 'Saving…' : 'Save now'}</button>}
    <h3>Your data</h3>
    <button type="button" className="nw-btn" onClick={onDownload}>Download my plan</button>
    <p className="nw-hint">{PRIVACY}</p>
    <h3>Sign out</h3>
    <Careful label="Sign out" confirm="Sign out" onConfirm={() => store.signOut()}
      question={link.aside ? 'This device then keeps both plans together: its own, and the one from your account.' : 'The plan stays on this device and in your account. Later changes here are no longer sent.'} />
    <Careful label="Sign out and remove the plan from this device" confirm="Sign out and remove" onConfirm={() => store.signOut({ remove: true })}
      question={`For a device that others use. The plan stays in your account.${link.aside ? ' This device’s own plan comes back.' : ''}`} />
    <h3>Delete account</h3>
    <Careful label="Delete my account" confirm="Delete account" onConfirm={() => store.deleteAccount()}
      question="Your account and the plan in it are deleted for good. The plan stays on this device, and on other devices that are signed in." />
  </>;
}

// The only account screen. It opens when the person asks for it. Someone who is
// signed in also gets one line in Planner when saving has stopped and needs them.
export default function PlannerAccount({ open, onOpen, onClose, onDownload }) {
  const store = plannerAccountStore();
  const state = useSyncExternalStore(store.subscribe, store.get);
  const signedIn = Boolean(state.link);
  useEffect(() => { if (signedIn) keepPlannerAccount(); }, [signedIn]);
  const cancel = () => { store.cancelChoice(); onClose(); };
  if (!open) return signedIn && needsPerson(state.problem) ? <p className="nw-hint" role="status">{accountMessage(state.problem)} <button type="button" className="nw-btn" onClick={onOpen}>Account options</button></p> : null;
  return <PlannerSheet title={signedIn ? 'Your account' : state.choice ? 'You already have a plan here' : 'Use an account'} onClose={state.choice ? cancel : onClose}>
    {signedIn ? <Account store={store} state={state} onDownload={onDownload} /> : state.choice ? <Choice store={store} choice={state.choice} onCancel={cancel} /> : <SignedOut store={store} />}
  </PlannerSheet>;
}
