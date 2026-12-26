/** The day's move of an index, read from a fund that holds the same shares. Used when no provider's box can show the index itself. */
import React from 'react';
import { Link } from 'react-router-dom';
import { FOLLOWERS } from '../data/funds.js';
import { marketSPath } from '../registry.js';
import { useMarketItems } from '../refresh/marketSEngine.js';
import { useMarketS } from '../ui/context.js';
import { formatChange, formatDay } from '../ui/format.js';
import { INDEX_CHOICES } from '../ui/lists.js';
import { Change, SourceLine, Waiting } from '../ui/parts.jsx';
import { useOnline } from '../ui/widgetState.js';

const nameOf = id => INDEX_CHOICES[id] ?? 'SENSEX';

export function IndexFunds({ list }) {
  const { now } = useMarketS(), online = useOnline();
  const followed = list.filter(id => FOLLOWERS[id]), without = list.filter(id => !FOLLOWERS[id]).map(nameOf);
  const read = useMarketItems(followed.map(id => 'fund:' + FOLLOWERS[id]));
  const rows = followed.map(id => ({ id, state: read('fund:' + FOLLOWERS[id]) }));
  const newest = rows.map(({ state }) => state.value?.date).filter(Boolean).sort().at(-1);
  // Offline with nothing read before, the box and the line above it have said it all.
  if (!followed.length || (!newest && !online)) return null;
  return <>
    <h3>Close of {newest ? formatDay(newest, now) : 'the last day'}, from index funds</h3>
    {!newest && <Waiting state={rows[0].state} what="Index funds" />}
    {newest && <ul className="ms-rows ms-short">{rows.map(({ id, state: { value } }) => <li key={id}>
      <Link to={marketSPath({ tab: 'funds', sub: 'find', key: FOLLOWERS[id] })}>
        <span>{nameOf(id)} {value && value.date !== newest && <small>{formatDay(value.date, now)}</small>}</span>
        <small>{value ? `1 year ${formatChange(value.year)}` : 'no answer yet'}</small>
        <Change value={value?.day} digits={2} />
      </Link>
    </li>)}</ul>}
    <SourceLine states={rows.map(row => row.state)}>Each fund holds the same shares as its index, so it moves almost the same. Not live.{without.length > 0 && ` No fund here for ${without.join(' and ')}.`}</SourceLine>
  </>;
}
