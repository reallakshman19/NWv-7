import React, { useState } from 'react';
import { freshId, saveDoc, useDocs } from '../client.js';
import { useMarketB } from '../context.js';

/** Puts one or many symbols on one of your lists. */
export function AddToList({ keys, label = 'Add to a list' }) {
  const lists = useDocs('list'), { notify } = useMarketB(), [value, setValue] = useState('');
  const add = event => {
    const id = event.target.value, list = lists.find(item => item.id === id); setValue('');
    if (!id) return;
    const next = id === '+new' ? [freshId('list'), { name: 'New list', keys: keys.slice(0, 500) }] : [id, { name: list.name, keys: [...new Set([...list.keys, ...keys])].slice(0, 500) }];
    saveDoc('list', ...next).then(() => notify(`Added to ${next[1].name}`), () => {});
  };
  return <select aria-label={label} value={value} disabled={!keys.length} onChange={add}><option value="">{label}</option>{lists.map(list => <option key={list.id} value={list.id}>{list.name}</option>)}<option value="+new">A new list</option></select>;
}
