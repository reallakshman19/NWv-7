import React, { useEffect, useMemo, useRef, useState } from 'react';
import ActionToast from './ActionToast.jsx';
import PlannerItemForm from './PlannerItemForm.jsx';
import { InviteSheet, JoinSheet, ManageSheet, SharedItemSheet, StartSheet } from './SharedPlanSheets.jsx';
import { PlannerBoard, PlannerDayAgenda, PlannerGroups, PlannerWeekNav, PlannerWeekStrip } from './PlannerWeek.jsx';
import { useSharedPlan } from './useSharedPlan.js';
import { getPlannerWeek, plannerDayInText } from '../../services/plannerWeek.js';
import { planLinkInAddress } from '../../services/sharedPlan/sharedPlanCode.js';
import { SHARED_TEXT_LIMITS, countSharedItems, sharedPlanGroups } from '../../services/sharedPlan/sharedPlanDoc.js';
import { sharedPlanMessage } from '../../services/sharedPlan/sharedPlanStore.js';

const UNDO_MS = 8000;
const NONE = [];
const clockTime = at => new Date(at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
const cut = (value, key) => String(value || '').slice(0, SHARED_TEXT_LIMITS[key]);

function Status({ state, onCheck }) {
  const waiting = state.pending ? ' Your changes are kept here and sent when you are back.' : '';
  return <div className="nw-shared-status">
    {state.problem ? <p role="status">{state.problem === 'offline' || state.problem === 'busy' ? `Not connected. This is the copy from ${clockTime(state.syncedAt)}.${waiting}` : sharedPlanMessage(state.problem)}</p>
      : <p>{state.pending ? 'Sending your changes…' : `Up to date at ${clockTime(state.syncedAt)}`}</p>}
    <button type="button" className="nw-icon-btn" onClick={onCheck} aria-label="Check for changes" title="Check for changes">↻</button>
  </div>;
}

// The Shared tab of Planner: one plan that several people open with the same
// link. The personal plan is stored separately and is never sent.
export default function SharedPlan({ active, isDesktop, canDrag, draft, onDraftDone, onOpen, onInfo, itemCard, onExportCalendar }) {
  const ItemCard = itemCard;
  const { store, state } = useSharedPlan(active);
  const [sheet, setSheet] = useState(null);
  const [weekStart, setWeekStart] = useState(undefined);
  const [pickedDay, setPickedDay] = useState('');
  const [dragged, setDragged] = useState(null);
  const [toast, setToast] = useState(null);
  const plan = state?.plan || null;
  const usable = Boolean(plan) && !state.ended;
  const groups = useMemo(() => (plan ? sharedPlanGroups(plan) : NONE), [plan]);
  const week = useMemo(() => getPlannerWeek(groups, { weekStart }), [groups, weekStart]);
  const count = plan ? countSharedItems(plan) : 0;

  useEffect(() => { onInfo({ count, usable }); }, [count, onInfo, usable]);

  // Opening an invitation link shows the join step. The code leaves the address bar at once.
  const openRef = useRef(onOpen);
  useEffect(() => { openRef.current = onOpen; });
  useEffect(() => {
    const read = () => {
      const code = planLinkInAddress(window.location.hash);
      if (code === null) return;
      window.history.replaceState(window.history.state, '', `${window.location.pathname}${window.location.search}#/my-planner`);
      openRef.current();
      setSheet({ kind: 'join', code });
    };
    queueMicrotask(read);
    window.addEventListener('hashchange', read);
    return () => window.removeEventListener('hashchange', read);
  }, []);
  useEffect(() => {
    if (!toast) return undefined;
    const timer = setTimeout(() => setToast(null), UNDO_MS);
    return () => clearTimeout(timer);
  }, [toast]);

  const close = () => setSheet(null);
  const report = (result, message, undo) => { setToast(result.ok ? { message, undo, canUndo: Boolean(undo) } : { message: result.error, error: true }); return result; };
  const change = (id, changes, message, undo) => report(store.change(id, changes), message, undo && (() => store.change(id, undo)));
  const toggleDone = item => change(item.id, { done: !item.done }, item.done ? 'Marked as not done' : 'Marked as done', { done: item.done });
  const remove = item => { close(); return change(item.id, { removed: true }, 'Removed for everyone', { removed: false }); };
  const move = (item, day) => { close(); return change(item.id, { date: day }, `Moved to ${plannerDayInText(day)}`, { date: item.dateKey === 'undated' ? '' : item.dateKey }); };
  const saveForm = item => (_, fields) => {
    const values = { title: fields.title, date: fields.date, time: fields.plannerTime, place: fields.plannerPlace, note: fields.note, link: fields.link };
    if (item) return store.change(item.id, values);
    const result = store.add(values);
    if (result.ok) report(result, `Added to the shared plan${fields.date ? ` for ${plannerDayInText(fields.date)}` : ''}`, () => store.change(result.id, { removed: true }));
    return result;
  };

  const sharedItem = sheet?.id && groups.flatMap(group => group.items).find(item => item.id === sheet.id);
  const draftItem = draft && { title: cut(draft.title, 'title'), raw: { type: 'manual', plannerTime: /^\d\d:\d\d$/.test(draft.time) ? draft.time : '', plannerPlace: cut(draft.place, 'place'), note: cut(draft.note, 'note'), link: cut(draft.link, 'link') } };
  const sheets = <>
    {sheet?.kind === 'start' && <StartSheet onStart={store.start} onClose={close} me={state?.me} />}
    {sheet?.kind === 'join' && <JoinSheet code={sheet.code || (plan ? '' : state?.code)} replaces={usable ? plan.name[0] : ''} onJoin={store.join} onClose={close} me={state?.me} />}
    {sheet?.kind === 'invite' && usable && <InviteSheet code={state.code} name={plan.name[0]} onClose={close} />}
    {sheet?.kind === 'manage' && usable && <ManageSheet state={state} onClose={close}
      onRename={(name, me) => { const mine = store.setMe(me); return mine.ok ? store.rename(name) : mine; }}
      onRestore={id => store.change(id, { removed: false })}
      onChangeLink={async () => { const result = await store.changeLink(); if (result.ok) setSheet({ kind: 'invite' }); return result; }}
      onLeave={async () => { const result = store.leave(); if (result.ok) close(); return result; }}
      onCloseForAll={async () => { const result = await store.closeForAll(); if (result.ok) close(); return result; }} />}
    {sheet?.kind === 'item' && sharedItem && <SharedItemSheet item={sharedItem} onClose={close} onRemove={() => remove(sharedItem)} onMove={day => move(sharedItem, day)}
      onDone={() => { close(); toggleDone(sharedItem); }} onEdit={() => setSheet({ kind: 'form', id: sharedItem.id })} onCalendar={() => onExportCalendar(sharedItem)} />}
    {sheet?.kind === 'form' && usable && (!sheet.id || sharedItem) && <PlannerItemForm item={sharedItem || undefined} date={sharedItem ? sharedItem.dateKey : sheet.date}
      heading={sharedItem ? 'Edit shared item' : 'Add to the shared plan'} onSave={saveForm(sharedItem)} onClose={close} />}
    {draftItem && usable && <PlannerItemForm item={draftItem} date={draft.date} heading="Copy to the shared plan" saveLabel="Add to shared plan"
      hint="Everyone with the link will see these details. Your own item stays as it is." onSave={saveForm(null)} onClose={onDraftDone} />}
    <ActionToast toast={toast} onUndo={() => { toast.undo(); setToast(null); }} onClose={() => setToast(null)} />
  </>;
  if (!active) return null;

  if (!usable) return <section aria-label="Shared plan">
    <div className="nw-empty">
      {state?.ended ? <>
        <p><strong>{plan.name[0]}</strong></p>
        <p role="status">{state.ended === 'closed' ? sharedPlanMessage('closed') : 'This shared plan is no longer in the storage.'}</p>
        <p>This device still has a copy with {count} item{count === 1 ? '' : 's'}.</p>
      </> : <p>Plan together with your family or friends. Everyone with the link sees the same items and can change them. Your own plan stays private on this device.</p>}
      <div className="nw-sheet__actions">
        <button type="button" className="nw-btn nw-btn--primary" onClick={() => setSheet({ kind: 'join' })}>{state?.ended ? 'Enter the new link' : 'I have a link or code'}</button>
        {state?.ended
          ? <button type="button" className="nw-btn" onClick={async () => { const result = await store.start({ me: state.me, plan }); if (result.ok) setSheet({ kind: 'invite' }); else report(result); }}>Start a new plan with these items</button>
          : <button type="button" className="nw-btn" onClick={() => setSheet({ kind: 'start' })}>Start a shared plan</button>}
        {state?.ended && <button type="button" className="nw-btn nw-btn--danger" onClick={() => report(store.leave(), 'Removed from this device')}>Remove from this device</button>}
      </div>
    </div>
    {sheets}
  </section>;

  const selectedDay = week.days.find(day => day.dateKey === pickedDay) || week.days.find(day => day.dateKey === week.firstDay);
  const goToDay = day => { if (day < week.weekStart || day > week.weekEnd) setWeekStart(day); setPickedDay(day); };
  const add = date => setSheet({ kind: 'form', date });
  const renderItem = item => <ItemCard key={item.id} item={item} dateKey={item.dateKey} onRemove={() => remove(item)} onDone={() => toggleDone(item)}
    onInspect={() => setSheet({ kind: 'item', id: item.id })} onExportCalendar={onExportCalendar} draggable={canDrag}
    onDragStart={event => { event.dataTransfer.effectAllowed = 'move'; event.dataTransfer.setData('text/plain', item.title); setDragged(item); }} onDragEnd={() => setDragged(null)} />;
  return <section aria-label="Shared plan">
    <header className="nw-shared-header">
      <h2>{plan.name[0]}</h2>
      <Status state={state} onCheck={store.sync} />
    </header>
    <div className="nw-toolbar">
      <button type="button" className="nw-btn nw-btn--primary" onClick={() => add(selectedDay.dateKey)}>+ Add item</button>
      <button type="button" className="nw-btn" onClick={() => setSheet({ kind: 'invite' })}>Invite</button>
      <button type="button" className="nw-btn" onClick={() => setSheet({ kind: 'manage' })}>Options</button>
    </div>
    <PlannerWeekNav week={week} onWeekStart={setWeekStart} />
    {isDesktop
      ? <PlannerBoard week={week} renderItem={renderItem} onAdd={add} dragging={Boolean(dragged)} onDropDay={day => { if (dragged.dateKey !== day) move(dragged, day); setDragged(null); }} />
      : <><PlannerWeekStrip week={week} selectedDay={selectedDay.dateKey} onSelect={setPickedDay} />
        <PlannerDayAgenda day={selectedDay} week={week} renderItem={renderItem} onAdd={add} onSelect={goToDay} isEmpty={false} /></>}
    <PlannerGroups title="Later" groups={week.later} renderItem={renderItem} today={week.today} />
    <PlannerGroups title="No date" groups={week.undated} renderItem={renderItem} today={week.today} />
    {week.history.length > 0 && <details className="nw-shared-past"><summary>Past items</summary>
      <PlannerGroups title="History" groups={week.history} renderItem={renderItem} today={week.today} /></details>}
    {sheets}
  </section>;
}
