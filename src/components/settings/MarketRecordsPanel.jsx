import React, { useState } from 'react';
import { MarketFileButton } from '../../market/components/MarketFileButton.jsx';
import { saveMarketFile } from '../../market/components/marketFileSave.js';
import { WorkspaceBackup } from '../../market/features/portfolio/WorkspaceBackup.jsx';
import { istDate } from '../../market-s/refresh/nseClock.js';
import { collectMarketLists, describeMarketLists, marketListsFile, parseMarketLists, restoreMarketLists } from './marketLists.js';
import './MarketRecordsPanel.css';

/** The one place for market files. The public Market pages have none. */
export default function MarketRecordsPanel() {
  const [today] = useState(() => istDate(Date.now()));
  const [pending, setPending] = useState(null);
  const [message, setMessage] = useState(null);

  const attempt = async action => {
    try { await action(); } catch (error) { setMessage({ error: true, text: error.message || 'That did not work.' }); }
  };
  const save = () => attempt(async () => {
    const { lists, damaged } = collectMarketLists();
    if (!Object.keys(lists).length) { setMessage({ text: 'There are no market lists in this browser yet.' }); return; }
    if (!await saveMarketFile(`market-lists-${today}.json`, 'application/json', marketListsFile(lists))) return;
    setMessage({ error: damaged.length > 0, text: `File ready: ${describeMarketLists(lists)}.${damaged.length ? ` Left out because it could not be read: ${damaged.join(', ')}.` : ''}` });
  });
  const open = ([file]) => attempt(async () => {
    setPending(null);
    setMessage(null);
    setPending(parseMarketLists(await file.text()));
  });
  const restore = () => attempt(async () => {
    restoreMarketLists(pending.lists);
    window.location.reload();
  });

  return <section className="market-records" aria-labelledby="market-records-title">
    <h2 id="market-records-title">Market records</h2>
    <p>Your market lists and accounts live only in this browser. Keep a file of each somewhere safe.</p>
    <h3>Lists</h3>
    <p>Stocks, funds, notes, gold and cash, chosen indices, pairs and coins, and the cash plan.</p>
    <div className="market-records-actions">
      <button type="button" className="btn" onClick={save}>Save lists file</button>
      <MarketFileButton label="Open lists file" className="btn" accept=".json,application/json" onFiles={open}>Open lists file</MarketFileButton>
    </div>
    {pending && <div className="market-records-preview" role="group" aria-label="Lists in this file">
      <p>In this file: {describeMarketLists(pending.lists)}. These replace the same lists in this browser. Other lists stay. The page then reloads.</p>
      <div className="market-records-actions">
        <button type="button" className="btn btn--primary" onClick={restore}>Replace my lists</button>
        <button type="button" className="btn" onClick={() => setPending(null)}>Cancel</button>
      </div>
    </div>}
    {message && <p role={message.error ? 'alert' : 'status'}>{message.text}</p>}
    <h3>Accounts, trades and report archives</h3>
    <WorkspaceBackup today={today} />
    <h3>Old Market page</h3>
    <p>Its CSV report tools stay here until Market_B replaces them.</p>
    <p><a href="#/market-old?view=reports">Open the old report tools</a></p>
  </section>;
}
