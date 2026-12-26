import React, { useState } from 'react';
import { dropDoc, freshId, reloadAll, saveDoc, useData, useDocs } from '../client.js';
import { useMarketB } from '../context.js';
import { pageOf } from '../address.js';
import { ScanTable } from '../panels/Trading.jsx';
import { read } from '../rules.js';
import { Box } from '../ui/Box.jsx';
import { Problem, Quiet } from '../ui/Parts.jsx';
import { RuleEditor } from '../ui/RuleEditor.jsx';
import { ColumnEditor } from '../ui/ViewEditor.jsx';
import { AddToList } from './AddToList.jsx';
import { PastTest } from './PastTest.jsx';

const GROUP_NAMES = { all: 'All NSE shares', main: 'NSE main board', small: 'NSE small firms (SME)', top500: '500 most traded today', futures: 'Shares with futures', trusts: 'Gold bonds and trusts', holdings: 'What I own' };
const strip = ({ name, rule, universe, columns, labels, sort, down, screen }) => ({ name, rule, universe, columns, labels: labels ?? {}, sort, down, ...(screen ? { screen } : {}) });
const FRESH = {
  scan: { name: 'New scan', rule: 'CHANGE > 2', universe: 'all', columns: ['PRICE', 'CHANGE', 'VOLUME_X', 'RSI'], sort: 'CHANGE', down: true },
  screen: { name: 'New screen', rule: 'ROCE > 15 and PE < 25', universe: 'all', columns: ['PRICE', 'YEAR', 'PE', 'ROCE', 'PROFIT_3Y', 'SECTOR'], sort: 'ROCE', down: true, screen: true },
};
/** Ready-made and own rules on the left, the chosen one and its results on the right. Scans look at the day, screens at the company. */
export function Rules({ screens = false, note }) {
  const { groups, pick, go } = useMarketB(), word = screens ? 'screen' : 'scan';
  const { data, error } = useData('/scans', { on: 'scans doc' }), lists = useDocs('list');
  const [chosen, setChosen] = useState(null), [draft, setDraft] = useState(null), [columns, setColumns] = useState(false), [testing, setTesting] = useState(false);
  if (!data) return error ? <Problem error={error} /> : <Quiet>Getting {word}s</Quiet>;
  const scans = data.scans.filter(scan => Boolean(scan.screen) === screens), current = scans.find(scan => scan.id === chosen) ?? scans[0];
  const scan = draft?.id === current.id ? draft : current;
  const problem = read(scan.rule).error;
  // The table keeps the last rule that works while you are typing.
  const working = problem ? current : scan;
  const changed = draft?.id === current.id && JSON.stringify(strip(draft)) !== JSON.stringify(strip(current));
  const edit = patch => setDraft({ ...scan, ...patch });
  const open = (id, value) => saveDoc('scan', id, value).then(() => { reloadAll('/scans'); setDraft(null); setChosen(id); }, () => {});
  const keep = asNew => { const own = asNew || current.ready; return open(own ? freshId('scan') : current.id, { ...strip(scan), name: own ? `${scan.name}, mine` : scan.name }); };
  const count = id => data.counts.find(row => row.id === id);
  return <div className="mb-scans">
    <Box title={`My ${word}s`}>
      <ul className="mb-list">{scans.map(item => <li key={item.id}><button type="button" aria-current={item.id === current.id || undefined} onClick={() => { setChosen(item.id); setDraft(null); }}><span className="ms-clip">{item.name}</span><small>{count(item.id)?.error ? 'error' : count(item.id)?.found ?? '–'}</small></button></li>)}</ul>
      <div className="mb-tools"><button type="button" onClick={() => open(freshId('scan'), FRESH[word])}>+ New {word}</button></div>
      <p className="ms-note">{note}</p>
    </Box>
    <div className="ms-stack">
      <Box title={scan.name}>
        {!current.ready && <label className="mb-inline">Name <input type="text" value={scan.name} maxLength={60} onChange={event => edit({ name: event.target.value })} /></label>}
        <RuleEditor key={current.id} label={screens ? 'Screen rule' : 'Scan rule'} value={scan.rule} onChange={rule => edit({ rule })} />
        <div className="mb-tools">
          <label>In <select value={scan.universe} onChange={event => edit({ universe: event.target.value })}>{Object.entries(GROUP_NAMES).map(([id, text]) => <option key={id} value={id}>{text}</option>)}{lists.map(list => <option key={list.id} value={'list:' + list.id}>List: {list.name}</option>)}</select></label>
          <button type="button" disabled={Boolean(problem) || (!changed && !current.ready)} onClick={() => keep(false)}>{current.ready ? 'Keep my own copy' : 'Keep changes'}</button>
          {!current.ready && <button type="button" onClick={() => keep(true)}>Copy</button>}
          {!current.ready && <button type="button" onClick={() => dropDoc('scan', current.id).then(() => { reloadAll('/scans'); setChosen(null); setDraft(null); }, () => {})}>Delete</button>}
          <button type="button" disabled={changed} title={changed ? 'Keep your changes first' : undefined} onClick={() => go({ tab: 'alerts', sub: 'rules', item: 'scan:' + current.id })}>{screens ? 'Alert me when one enters' : 'Alert me on new hits'}</button>
          <button type="button" aria-expanded={testing} onClick={() => setTesting(!testing)}>Test on past prices</button>
        </div>
      </Box>
      {testing && <PastTest scan={working} onPick={key => (screens ? go(pageOf(key)) : pick('A', key))} />}
      <Box title="Results"><ScanTable key={working.id} scan={working} onPick={key => (screens ? go(pageOf(key)) : pick('A', key))} picked={screens ? undefined : groups.A} tools={result => <>
        <button type="button" onClick={() => setColumns(true)}>{screens ? 'Columns and my score' : 'Columns'}</button>
        <AddToList label="Send to a list" keys={result.rows.map(row => row.key)} />
      </>} /></Box>
    </div>
    {columns && <ColumnEditor columns={scan.columns.map(rule => ({ rule, label: scan.labels?.[rule] ?? '' }))} onClose={() => setColumns(false)}
      onChange={next => edit({ columns: next.map(column => column.rule), labels: Object.fromEntries(next.filter(column => column.label).map(column => [column.rule, column.label])) })} />}
  </div>;
}
