import React, { useId, useState } from 'react';
import DayPicker from './DayPicker.jsx';
import PlannerSheet from './PlannerSheet.jsx';
import { plannerDayName } from '../../services/plannerWeek.js';
import { planLink, readPlanCode, showPlanCode } from '../../services/sharedPlan/sharedPlanCode.js';
import { removedSharedItems } from '../../services/sharedPlan/sharedPlanDoc.js';

function useStep(action, onDone) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const run = async values => {
    if (busy) return;
    setBusy(true); setError('');
    const result = await action(values);
    setBusy(false);
    if (result.ok) onDone?.(); else setError(result.error);
  };
  return { busy, error, setError, run };
}
const Problem = ({ text }) => (text ? <p className="nw-form__error" role="alert">{text}</p> : null);

export function StartSheet({ onStart, onClose, me: savedMe = '' }) {
  const id = useId();
  const [name, setName] = useState('Family plan');
  const [me, setMe] = useState(savedMe);
  const { busy, error, run } = useStep(onStart, onClose);
  return <PlannerSheet title="Start a shared plan" onClose={onClose}>
    <form className="nw-form" noValidate onSubmit={event => { event.preventDefault(); run({ name: name.trim() || 'Shared plan', me: me.trim() }); }}>
      <label htmlFor={`${id}-name`}>Plan name<input id={`${id}-name`} value={name} maxLength={60} onChange={event => setName(event.target.value)} /></label>
      <label htmlFor={`${id}-me`}>Your name (optional)<input id={`${id}-me`} value={me} maxLength={40} autoComplete="given-name" onChange={event => setMe(event.target.value)} /></label>
      <p className="nw-hint">Your name is shown on the items you add, to people who have the link.</p>
      <Problem text={error} />
      <div className="nw-sheet__actions">
        <button type="submit" className="nw-btn nw-btn--primary" disabled={busy}>{busy ? 'Starting…' : 'Start plan'}</button>
        <button type="button" className="nw-btn" onClick={onClose}>Cancel</button>
      </div>
    </form>
  </PlannerSheet>;
}

export function JoinSheet({ code: given = '', replaces, onJoin, onClose, me: savedMe = '' }) {
  const id = useId();
  const [code, setCode] = useState(given);
  const [me, setMe] = useState(savedMe);
  const { busy, error, setError, run } = useStep(onJoin, onClose);
  const submit = event => {
    event.preventDefault();
    if (!readPlanCode(code)) { setError('This is not a complete link or code. Copy it again and paste all of it.'); return; }
    run({ code, me: me.trim() });
  };
  return <PlannerSheet title="Join a shared plan" onClose={onClose}>
    <form className="nw-form" noValidate onSubmit={submit}>
      <label htmlFor={`${id}-code`}>Link or code<input id={`${id}-code`} value={code} autoComplete="off" autoCapitalize="characters" spellCheck={false} onChange={event => setCode(event.target.value)} /></label>
      <label htmlFor={`${id}-me`}>Your name (optional)<input id={`${id}-me`} value={me} maxLength={40} autoComplete="given-name" onChange={event => setMe(event.target.value)} /></label>
      <p className="nw-hint">{replaces ? `This replaces “${replaces}” on this device. The other people keep it.` : 'Your own plan stays separate and private.'}</p>
      <Problem text={error} />
      <div className="nw-sheet__actions">
        <button type="submit" className="nw-btn nw-btn--primary" disabled={busy}>{busy ? 'Opening…' : 'Join plan'}</button>
        <button type="button" className="nw-btn" onClick={onClose}>Cancel</button>
      </div>
    </form>
  </PlannerSheet>;
}

export function InviteSheet({ code, name, onClose }) {
  const [copied, setCopied] = useState(false);
  const url = planLink(code);
  const copy = async () => { try { await navigator.clipboard.writeText(url); setCopied(true); } catch { setCopied(false); } };
  return <PlannerSheet title="Invite people" onClose={onClose}>
    <p className="nw-hint"><strong>Anyone who has this link can read and change the plan.</strong> Send it only to people you trust.</p>
    <div className="nw-link">
      <label>Link<input readOnly value={url} onFocus={event => event.target.select()} /></label>
      <label>Or read out this code<input readOnly value={showPlanCode(code)} onFocus={event => event.target.select()} /></label>
    </div>
    <div className="nw-sheet__actions">
      <button type="button" className="nw-btn nw-btn--primary" onClick={copy}>{copied ? 'Copied' : 'Copy link'}</button>
      {typeof navigator !== 'undefined' && navigator.share && <button type="button" className="nw-btn" onClick={() => navigator.share({ title: name, url }).catch(() => {})}>Send link…</button>}
    </div>
  </PlannerSheet>;
}

// A step that cannot be taken back asks once more, in place.
function Careful({ label, question, confirm, onConfirm }) {
  const [asking, setAsking] = useState(false);
  const { busy, error, run } = useStep(onConfirm);
  if (!asking) return <button type="button" className="nw-btn nw-btn--block" onClick={() => setAsking(true)}>{label}</button>;
  return <div className="nw-careful" role="group" aria-label={label}>
    <p>{question}</p>
    <Problem text={error} />
    <div className="nw-sheet__actions">
      <button type="button" className="nw-btn nw-btn--danger" disabled={busy} onClick={() => run()}>{busy ? 'Working…' : confirm}</button>
      <button type="button" className="nw-btn" disabled={busy} onClick={() => setAsking(false)}>Cancel</button>
    </div>
  </div>;
}

export function ManageSheet({ state, onRename, onRestore, onChangeLink, onLeave, onCloseForAll, onClose }) {
  const id = useId();
  const [name, setName] = useState(state.plan.name[0]);
  const [me, setMe] = useState(state.me || '');
  const [saved, setSaved] = useState('');
  const removed = removedSharedItems(state.plan);
  return <PlannerSheet title="Shared plan options" onClose={onClose}>
    <form className="nw-form" noValidate onSubmit={event => { event.preventDefault(); const result = onRename(name.trim() || state.plan.name[0], me.trim()); setSaved(result.ok ? 'Saved' : result.error); }}>
      <div className="nw-form__row">
        <label htmlFor={`${id}-name`}>Plan name<input id={`${id}-name`} value={name} maxLength={60} onChange={event => setName(event.target.value)} /></label>
        <label htmlFor={`${id}-me`}>Your name<input id={`${id}-me`} value={me} maxLength={40} onChange={event => setMe(event.target.value)} /></label>
      </div>
      <button type="submit" className="nw-btn">Save names</button> <span role="status" className="nw-hint">{saved}</span>
    </form>
    <h3>Removed in the last 30 days ({removed.length})</h3>
    {removed.length ? <ul className="nw-import-list nw-removed-list">
      {removed.map(item => <li key={item.id}><span><strong>{item.title}</strong> {plannerDayName(item.dateKey)}</span>
        <button type="button" className="nw-btn" onClick={() => onRestore(item.id)} aria-label={`Put back ${item.title}`}>Put back</button></li>)}
    </ul> : <p className="nw-hint">Nothing removed. Items anyone removes can be put back from here.</p>}
    <h3>Who can open it</h3>
    <Careful label="Change the link" confirm="Change link" onConfirm={onChangeLink}
      question="The old link and code stop working for everyone. You then send the new link to the people who should stay." />
    <Careful label="Leave on this device" confirm="Leave" onConfirm={onLeave}
      question={`The plan disappears from this device only.${state.pending ? ' Your latest changes have not been sent yet and will be lost.' : ''} Keep the link if you want to come back.`} />
    <Careful label="Close for everyone" confirm="Close plan" onConfirm={onCloseForAll}
      question="The plan is deleted from the storage and cannot be opened again. This cannot be undone." />
  </PlannerSheet>;
}

export function SharedItemSheet({ item, onDone, onEdit, onCalendar, onRemove, onMove, onClose }) {
  return <PlannerSheet title={item.title} onClose={onClose}>
    <p className="nw-hint">{[plannerDayName(item.dateKey), item.time, item.place, item.by && `Added by ${item.by}`].filter(Boolean).join(' · ')}</p>
    {item.note && <p className="nw-plan-item__note">{item.note}</p>}
    {item.link && <p><a className="planner-inspector__link" href={item.link} target="_blank" rel="noopener noreferrer">Open link</a></p>}
    <div className="nw-sheet__actions">
      <button type="button" className="nw-btn" onClick={onDone}>{item.done ? 'Mark as not done' : 'Mark as done'}</button>
      <button type="button" className="nw-btn" onClick={onEdit}>Edit</button>
      {item.dateKey !== 'undated' && <button type="button" className="nw-btn" onClick={onCalendar}>Export calendar</button>}
      <button type="button" className="nw-btn nw-btn--danger" onClick={onRemove}>Remove for everyone</button>
    </div>
    <h3>Move to another day</h3>
    <DayPicker label="Move to another day" current={item.dateKey} onPick={onMove} />
  </PlannerSheet>;
}
