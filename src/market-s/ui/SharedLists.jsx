import React, { useState } from 'react';
import { MAX_WATCHLIST_LIMIT } from '../../market/features/equity/equityModel.js';
import { useWatchlist } from '../../market/features/equity/watchlistStore.js';
import { MAX_SAVED_FUNDS } from '../../market/contracts/instrumentIdentity.js';
import { fundStore, useFundStore } from '../../market/features/funds/fundStore.js';
import { stockName } from '../data/nseNames.js';
import { shortFundName } from '../data/funds.js';
import { useMarketItems } from '../refresh/marketSEngine.js';

/** One shared list. Everything in it is named before anything is added, and nothing already there changes. */
function SharedList({ list, names, own, most, add, what }) {
  const [message, setMessage] = useState('');
  const missing = list.items.filter(item => !own.includes(item)), room = Math.max(0, most - own.length), take = missing.slice(0, room);
  const put = async () => {
    const added = await add(take);
    setMessage(added < missing.length ? `Added ${added}. Your list holds ${most} ${what}, so ${missing.length - added} did not fit.` : `Added ${added}.`);
  };
  return <li><p><strong>{list.name}</strong><br /><small>{list.items.map(names).join(', ')}</small></p>
    {missing.length ? <button type="button" disabled={!room} onClick={put}>{room ? `Add ${take.length === list.items.length ? 'all' : take.length} to mine` : 'Your list is full'}</button> : <small>All in your list</small>}
    {message && <p role="status" className="ms-note">{message}</p>}</li>;
}

function Box({ lists, ...rest }) {
  if (!lists?.length) return null;
  return <section className="ms-box ms-shared"><h2>Shared lists</h2><p className="ms-note">Picked by the person who runs this site. Not advice.</p>
    <ul className="ms-sharedlists">{lists.map(list => <SharedList key={list.name} list={list} {...rest} />)}</ul></section>;
}

export function SharedStocks() {
  const { keys, mergeKeys } = useWatchlist(), shared = useMarketItems(['shared'])('shared').value;
  return <Box lists={shared?.stocks} what="stocks" own={keys.map(key => key.replace(/^NSE:/, ''))} most={MAX_WATCHLIST_LIMIT} names={symbol => stockName(symbol) ?? symbol} add={async symbols => (await mergeKeys(symbols)).addedCount ?? 0} />;
}

export function SharedFunds() {
  const { savedCodes } = useFundStore().state, lists = useMarketItems(['shared'])('shared').value?.funds;
  const read = useMarketItems([...new Set((lists ?? []).flatMap(list => list.items))].slice(0, 40).map(code => 'fund:' + code));
  return <Box lists={lists} what="funds" own={savedCodes} most={MAX_SAVED_FUNDS} names={code => { const fund = read('fund:' + code).value; return fund ? shortFundName(fund.name) : `Fund ${code}`; }} add={codes => codes.filter(code => fundStore.saveFund(code).ok).length} />;
}
