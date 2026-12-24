import React, { useMemo, useState } from 'react';
import { GridLayout, useContainerWidth } from 'react-grid-layout';
import 'react-grid-layout/css/styles.css';
import { dropDoc, freshId, reloadAll, saveDoc, useData, useDocs } from '../client.js';
import { GROUPS, useMarketB } from '../context.js';
import { PanelBody } from '../panels/Panel.jsx';
import { PANELS, READY_LAYOUTS } from '../panels/registry.js';
import { addressOf } from '../registry.js';
import { Dialog, Quiet } from '../ui/Parts.jsx';

const GRID = { cols: 24, rowHeight: 24, margin: [10, 10], containerPadding: [0, 0] };
const strip = ({ name, panels }) => ({ name, panels });

function PanelSettings({ panel, onChange, onClose }) {
  const lists = useDocs('list'), scans = useData('/scans').data?.scans ?? [], needs = PANELS[panel.type]?.needs ?? [];
  return <Dialog title={PANELS[panel.type]?.label ?? 'Panel'} onClose={onClose}>
    <div className="mb-form">
      <label>Title <input type="text" value={panel.title ?? ''} maxLength={40} placeholder={PANELS[panel.type]?.label} onChange={event => onChange({ title: event.target.value })} /></label>
      {needs.includes('list') && <label>List <select value={panel.list ?? lists[0]?.id ?? ''} onChange={event => onChange({ list: event.target.value })}>{lists.map(list => <option key={list.id} value={list.id}>{list.name}</option>)}</select></label>}
      {needs.includes('scan') && <label>Scan <select value={panel.scan ?? scans[0]?.id ?? ''} onChange={event => onChange({ scan: event.target.value })}>{scans.map(scan => <option key={scan.id} value={scan.id}>{scan.name}</option>)}</select></label>}
      {needs.includes('scope') && <label>Stories <select value={panel.all ? 'all' : 'one'} onChange={event => onChange({ all: event.target.value === 'all' })}><option value="one">About the linked symbol</option><option value="all">All</option></select></label>}
      {needs.includes('group') && <label>Linked group <select value={panel.group ?? 'A'} onChange={event => onChange({ group: event.target.value })}>{GROUPS.map(name => <option key={name}>{name}</option>)}</select></label>}
      <p className="ms-note">Panels in the same group follow the same symbol.</p>
    </div>
  </Dialog>;
}
function PanelFrame({ panel, editing, onChange, onSettings, onCopy, onRemove, layoutId }) {
  const needs = PANELS[panel.type]?.needs ?? [];
  const window_ = () => window.open('#' + addressOf({ tab: 'desk', item: layoutId, panel: panel.id }), '_blank', 'popup,width=900,height=700');
  return <section className="ms-box mb-panel" aria-label={panel.title || PANELS[panel.type]?.label}>
    <header className={editing ? 'mb-handle' : undefined}>
      <h2>{panel.title || (PANELS[panel.type]?.label ?? panel.type)}</h2>
      {needs.includes('group') && <span className="mb-group" title={`Linked group ${panel.group ?? 'A'}`}>{panel.group ?? 'A'}</span>}
      {editing && <span className="mb-tools" onMouseDown={event => event.stopPropagation()} onTouchStart={event => event.stopPropagation()}>
        <button type="button" onClick={onSettings}>Settings</button><button type="button" onClick={onCopy}>Copy</button><button type="button" onClick={window_}>Own window</button><button type="button" onClick={onRemove}>Remove</button>
      </span>}
    </header>
    <div className="mb-panel-body"><PanelBody panel={panel} onChange={onChange} /></div>
  </section>;
}

function Grid({ panels, editing, onArrange, render }) {
  const { width, containerRef, mounted } = useContainerWidth();
  return <div ref={containerRef} className="mb-grid" data-editing={editing || undefined}>
    {mounted && <GridLayout width={width} layout={panels.map(({ id: i, x, y, w, h }) => ({ i, x, y, w, h, minW: 4, minH: 4 }))} gridConfig={GRID} dragConfig={{ enabled: editing, handle: '.mb-handle' }} resizeConfig={{ enabled: editing }} onDragStop={onArrange} onResizeStop={onArrange}>
      {panels.map(panel => <div key={panel.id}>{render(panel)}</div>)}
    </GridLayout>}
    {!panels.length && <Quiet>This layout is empty. Choose Customize, then add a panel.</Quiet>}
  </div>;
}

/** The page you arrange yourself. */
export default function Desk({ item, panel: single }) {
  const { go } = useMarketB();
  const kept = useDocs('layout'), keptState = useData('/docs/layout');
  const layouts = useMemo(() => [...READY_LAYOUTS.map(layout => kept.find(own => own.id === layout.id) ?? layout), ...kept.filter(own => !READY_LAYOUTS.some(layout => layout.id === own.id))], [kept]);
  const last = kept.find(layout => layout.id === 'last-used')?.name;
  const id = item ?? last ?? 'morning';
  const current = layouts.find(layout => layout.id === id && layout.panels) ?? layouts[0];
  const [editing, setEditing] = useState(false);
  const [settingsOf, setSettingsOf] = useState(null);
  const [undo, setUndo] = useState([]);
  const [naming, setNaming] = useState(null);
  if (!keptState.data && !keptState.error) return <Quiet>Opening your desk</Quiet>;

  const save = (next, { quiet } = {}) => { if (!quiet) setUndo([...undo.slice(-19), strip(current)]); return saveDoc('layout', current.id, strip(next)).then(() => reloadAll('/docs/layout'), () => {}); };
  const change = (panelId, patch, options) => save({ ...current, panels: current.panels.map(panel => (panel.id === panelId ? { ...panel, ...patch } : panel)) }, options);
  if (single) {
    const panel = current.panels.find(entry => entry.id === single);
    return panel ? <div className="mb-single"><PanelFrame panel={panel} layoutId={current.id} onChange={patch => change(panel.id, patch, { quiet: true })} /></div> : <Quiet>That panel is no longer in this layout.</Quiet>;
  }
  const bottom = Math.max(0, ...current.panels.map(panel => panel.y + panel.h));
  const add = type => { const { w, h } = PANELS[type]; save({ ...current, panels: [...current.panels, { id: freshId(type), type, x: 0, y: bottom, w, h, group: 'A' }] }); };
  const arrange = placed => {
    const where = new Map(placed.map(entry => [entry.i, entry]));
    const moved = current.panels.map(panel => { const { x, y, w, h } = where.get(panel.id) ?? panel; return { ...panel, x, y, w, h }; });
    if (moved.some((panel, index) => ['x', 'y', 'w', 'h'].some(side => panel[side] !== current.panels[index][side]))) save({ ...current, panels: moved });
  };
  const open = next => { setUndo([]); go({ tab: 'desk', item: next }); saveDoc('layout', 'last-used', { name: next }).catch(() => {}); };
  const ready = READY_LAYOUTS.find(layout => layout.id === current.id);
  const create = event => {
    event.preventDefault();
    const name = naming.trim(); if (!name) return;
    const next = freshId('layout');
    saveDoc('layout', next, { name, panels: current.panels }).then(() => { reloadAll('/docs/layout'); setNaming(null); open(next); }, () => {});
  };
  return <>
    <div className="mb-tools mb-bar">
      <label>Layout <select value={current.id} onChange={event => open(event.target.value)}>{layouts.filter(layout => layout.panels).map(layout => <option key={layout.id} value={layout.id}>{layout.name}</option>)}</select></label>
      <button type="button" aria-pressed={editing} onClick={() => setEditing(!editing)}>{editing ? 'Done' : 'Customize'}</button>
      {editing && <>
        <select aria-label="Add a panel" value="" onChange={event => add(event.target.value)}><option value="">+ Add a panel</option>{Object.entries(PANELS).map(([type, { label }]) => <option key={type} value={type}>{label}</option>)}</select>
        <button type="button" disabled={!undo.length} onClick={() => { const before = undo.at(-1); setUndo(undo.slice(0, -1)); save({ ...current, ...before }, { quiet: true }); }}>Undo</button>
        <button type="button" onClick={() => setNaming('')}>Keep as a new layout</button>
        {ready && kept.some(layout => layout.id === current.id) && <button type="button" onClick={() => save(ready)}>Back to the ready-made one</button>}
        {!ready && <button type="button" onClick={() => { dropDoc('layout', current.id).then(() => { reloadAll('/docs/layout'); open('morning'); }, () => {}); }}>Delete this layout</button>}
        <span className="ms-source">Drag a panel by its heading. Pull a corner to resize.</span>
      </>}
    </div>
    {naming !== null && <Dialog title="Keep as a new layout" onClose={() => setNaming(null)}><form className="mb-form" onSubmit={create}><label>Name <input type="text" autoFocus value={naming} maxLength={40} onChange={event => setNaming(event.target.value)} /></label><button type="submit" disabled={!naming.trim()}>Keep it</button></form></Dialog>}
    <Grid panels={current.panels} editing={editing} onArrange={arrange} render={panel => <PanelFrame panel={panel} editing={editing} layoutId={current.id} onChange={patch => change(panel.id, patch, { quiet: true })} onSettings={() => setSettingsOf(panel.id)}
      onCopy={() => save({ ...current, panels: [...current.panels, { ...panel, id: freshId(panel.type), y: bottom }] })} onRemove={() => save({ ...current, panels: current.panels.filter(entry => entry.id !== panel.id) })} />} />
    {settingsOf && current.panels.some(panel => panel.id === settingsOf) && <PanelSettings panel={current.panels.find(panel => panel.id === settingsOf)} onChange={patch => change(settingsOf, patch, { quiet: true })} onClose={() => setSettingsOf(null)} />}
  </>;
}
