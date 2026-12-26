import React, { useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { marketSEngine } from '../refresh/marketSEngine.js';
import { formatWhen } from './format.js';
import { isOk, sourceRows } from './statusText.js';
import { setWidgetsAllowed, useWidgetResults, useWidgetsAllowed } from './widgetState.js';

export function StatusDialog({ snapshot, now, session, onClose }) {
  const dialog = useRef(null);
  const widgets = useWidgetResults();
  const allowed = useWidgetsAllowed();
  useEffect(() => {
    const node = dialog.current;
    if (!node.open) node.showModal();
  }, []);
  return <dialog ref={dialog} className="ms-status" aria-label="Status" onClose={onClose}
    onClick={event => { if (event.target === dialog.current) dialog.current.close(); }}>
    <header><h2>Status</h2><button type="button" onClick={() => dialog.current.close()}>Close</button></header>
    {!session.calendarKnown && <p className="ms-note">NSE holidays for this year are not in the app yet, so the open and closed times can be wrong on a holiday.</p>}
    <div className="ms-scroll"><table className="ms-table">
      <thead><tr><th>Source</th><th className="ms-wide-only">Used for</th><th>Last answer</th><th>State</th><th className="ms-wide-only">If it stops</th></tr></thead>
      <tbody>{sourceRows(snapshot, widgets).map(row => <tr key={row.id}>
        <td>{row.label}</td><td className="ms-wide-only">{row.use}</td><td>{formatWhen(row.okAt, now)}</td>
        <td>{isOk(row) ? row.okText ?? 'OK' : <><span className="ms-warn">{row.error ?? 'did not answer'}</span> <small className="ms-narrow-only">Instead: {row.instead}</small></>}</td>
        <td className="ms-wide-only">{row.instead}</td>
      </tr>)}</tbody>
    </table></div>
    <p className="ms-note">All times are India time. “Loaded” means the box opened, but its provider does not confirm that it drew. A figure that no source can renew stays, with its time.</p>
    <footer>
      <label className="ms-switch"><input type="checkbox" checked={allowed} onChange={event => setWidgetsAllowed(event.target.checked)} /> Provider widgets</label>
      <button type="button" onClick={() => marketSEngine.clear()}>Clear cached prices</button>
      <Link to="/settings?section=market-records">Old records: Settings, Market records</Link>
    </footer>
  </dialog>;
}
