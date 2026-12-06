import React, { useRef, useState } from 'react';
import { parseSettingsBackup, SETTINGS_BACKUP_MAX_BYTES } from '../../utils/settingsBackup.js';

const label = path => path.split('.').map(part => {
  const words = part.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replaceAll('_', ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}).join(' / ');

const displayValue = value => value === undefined ? 'Not set' : typeof value === 'boolean'
  ? value ? 'On' : 'Off'
  : Array.isArray(value) ? value.length ? value.join(', ') : 'Empty list' : String(value);

export default function SettingsBackupPanel({ getBackupData, previewImport, applyImport }) {
  const request = useRef(0);
  const [preview, setPreview] = useState(null);
  const [message, setMessage] = useState(null);
  const [loading, setLoading] = useState(false);

  const handleExport = () => {
    const json = JSON.stringify(getBackupData(), null, 2);
    const blob = new Blob([json], { type: 'application/json' });
    if (blob.size > SETTINGS_BACKUP_MAX_BYTES) {
      setMessage({ error: true, text: 'These preferences exceed the 256 KB backup limit.' });
      return;
    }
    const href = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = href;
    link.download = 'newsnweather-settings-backup.json';
    document.body.append(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(href), 1000);
  };

  const handleImport = async event => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    const id = ++request.current;
    setPreview(null);
    setMessage(null);
    setLoading(true);
    try {
      if (file.size > SETTINGS_BACKUP_MAX_BYTES) throw Error('The backup file is larger than 256 KB.');
      const imported = parseSettingsBackup(await file.text());
      if (id === request.current) setPreview({ imported, changes: previewImport(imported) });
    } catch (error) {
      if (id === request.current) setMessage({ error: true, text: error.message || 'The backup could not be opened.' });
    } finally {
      if (id === request.current) setLoading(false);
    }
  };

  const handleApply = () => {
    const result = applyImport(preview.imported, preview.changes);
    if (result.status === 'stale') {
      setPreview({ ...preview, changes: result.changes });
      setMessage({ text: 'Your settings changed after the preview. Review the updated list before applying.' });
    } else if (result.status === 'failed') {
      setMessage({ error: true, text: 'The backup was not applied. Check available browser storage and try again.' });
    } else {
      setPreview(null);
      setMessage({ text: result.status === 'saved'
        ? `Restored ${result.count} preference${result.count === 1 ? '' : 's'} on this device.`
        : 'Nothing needed to change.' });
    }
  };

  return (
    <section aria-label="Settings backup">
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px' }}>
        <button type="button" className="btn btn--secondary" onClick={handleExport}>Export settings</button>
        <label style={{ display: 'grid', gap: '4px', maxWidth: '100%' }}>
          Preview backup file
          <input type="file" accept=".json,application/json" onChange={handleImport} style={{ maxWidth: '100%' }} />
        </label>
      </div>
      <p>Backs up supported display and feed preferences, not API keys, custom feed URLs, reading history, followed topics, Planner items or Market holdings.</p>
      {loading && <p role="status">Reading backup…</p>}
      {message && <p role={message.error ? 'alert' : 'status'}>{message.text}</p>}
      {preview && (
        <section aria-label="Restore preview">
          <h3>Restore preview</h3>
          <p>{preview.changes.length ? `${preview.changes.length} preference change${preview.changes.length === 1 ? '' : 's'}. Nothing has been saved yet.` : 'These preferences already match.'}</p>
          {preview.imported.ignored > 0 && <p>Unsupported or private fields were ignored{preview.imported.invalid ? ', including invalid preference values' : ''}.</p>}
          {preview.changes.length > 0 && (
            <ul style={{ paddingInlineStart: '1.4em', overflowWrap: 'anywhere' }}>
              {preview.changes.map(({ path, before, after }) => (
                <li key={path}><strong>{label(path)}</strong>: {displayValue(before)} → {displayValue(after)}</li>
              ))}
            </ul>
          )}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px' }}>
            {preview.changes.length > 0 && <button type="button" className="btn btn--primary" onClick={handleApply}>Apply changes</button>}
            <button type="button" className="btn btn--secondary" onClick={() => { setPreview(null); setMessage(null); }}>Cancel preview</button>
          </div>
        </section>
      )}
    </section>
  );
}
