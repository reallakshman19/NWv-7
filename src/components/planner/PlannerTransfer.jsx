import React, { useRef, useState } from 'react';
import PlannerSheet from './PlannerSheet.jsx';
import { plannerDayName } from '../../services/plannerWeek.js';

export function PlannerTransferSheet({ itemCount = 0, onExportFile, onCreateLink, onImportFile, onClose, hint = 'Your plan is stored only in this browser. Use a file or a link to copy it to another phone or computer.', children }) {
  const fileRef = useRef(null);
  const [link, setLink] = useState(null);
  const canShare = typeof navigator !== 'undefined' && Boolean(navigator.share);
  return (
    <PlannerSheet title="Transfer your plan" onClose={onClose}>
      <p className="nw-hint">{hint}</p>
      <h3>Send this plan ({itemCount} item{itemCount === 1 ? '' : 's'})</h3>
      <div className="nw-sheet__actions">
        <button type="button" className="nw-btn nw-btn--primary" disabled={!itemCount} onClick={onExportFile}>Save plan file</button>
        <button type="button" className="nw-btn" disabled={!itemCount} onClick={async () => setLink(await onCreateLink())}>Create share link</button>
      </div>
      <p className="nw-hint">The file holds everything. A link suits small plans. <strong>Anyone who has the link can read the plan in it.</strong></p>
      <div role="status" aria-live="polite">
        {link?.ok && <div className="nw-link">
          <label>Share link<input readOnly value={link.url} onFocus={event => event.target.select()} /></label>
          <p className="nw-hint">{link.copied ? 'Copied. Paste it on your other device.' : 'Select the link and copy it.'}</p>
          {canShare && <button type="button" className="nw-btn" onClick={() => navigator.share({ title: 'My plan', url: link.url }).catch(() => {})}>Send link…</button>}
        </div>}
        {link && !link.ok && <p className="nw-form__error">{link.error}</p>}
      </div>
      <h3>Bring in a plan</h3>
      <div className="nw-sheet__actions">
        <button type="button" className="nw-btn" onClick={() => fileRef.current.click()}>Open plan file…</button>
        <input ref={fileRef} type="file" accept="application/json,.json" className="nw-visually-hidden" tabIndex={-1} aria-label="Plan file"
          onChange={event => { const file = event.target.files[0]; event.target.value = ''; if (file) onImportFile(file); }} />
      </div>
      <p className="nw-hint">You will see what changes before anything is saved.</p>
      {children}
    </PlannerSheet>
  );
}

function ImportList({ title, rows, note }) {
  if (!rows.length) return null;
  return <section>
    <h3>{title} ({rows.length})</h3>
    <ul className="nw-import-list">
      {rows.slice(0, 8).map((row, i) => <li key={i}><strong>{row.item.title}</strong><span>{note(row)}</span></li>)}
      {rows.length > 8 && <li>and {rows.length - 8} more</li>}
    </ul>
  </section>;
}

export function PlannerImportPreview({ preview, onApply, onCancel }) {
  if (preview.error) return <PlannerSheet title="Plan not opened" onClose={onCancel}>
    <p role="alert">{preview.error}</p>
    <p className="nw-hint">Your current plan has not changed.</p>
    <div className="nw-sheet__actions"><button type="button" className="nw-btn" onClick={onCancel}>Close</button></div>
  </PlannerSheet>;
  const count = preview.added.length + preview.updated.length;
  const hasDismissed = preview.dismissed.length > 0;
  return (
    <PlannerSheet title="Import this plan?" onClose={onCancel}>
      {preview.exportedAt && !Number.isNaN(Date.parse(preview.exportedAt)) && <p className="nw-hint">Saved {new Date(preview.exportedAt).toLocaleString()}</p>}
      {count === 0 && <p>Every item in this plan is already here.</p>}
      <ImportList title="To add" rows={preview.added} note={row => plannerDayName(row.date)} />
      <ImportList title="To update with a newer version" rows={preview.updated} note={row => (row.previous.date === row.date ? plannerDayName(row.date)
        : `${plannerDayName(row.previous.date)} → ${plannerDayName(row.date)}`)} />
      {preview.same > 0 && <p className="nw-hint">{preview.same} already here or older than yours. These stay as they are.</p>}
      {preview.invalid > 0 && <p className="nw-hint">{preview.invalid} could not be read and will be skipped.</p>}
      <p className="nw-hint">Nothing in your current plan is deleted.</p>
      <div className="nw-sheet__actions">
        {(count > 0 || hasDismissed) && <button type="button" className="nw-btn nw-btn--primary" onClick={onApply}>
          {count ? `Import ${count} item${count === 1 ? '' : 's'}` : 'Import hidden ideas only'}</button>}
        <button type="button" className="nw-btn" onClick={onCancel}>{count ? 'Cancel' : 'Close'}</button>
      </div>
    </PlannerSheet>
  );
}
