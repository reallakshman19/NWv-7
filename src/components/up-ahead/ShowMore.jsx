import React, { useEffect, useRef, useState } from 'react';

// A long list opens with its first page. `atLeast` rows are never folded away.
export function useShowMore(total, pageSize = Infinity, { atLeast = 0, cards = ':scope > *' } = {}) {
  const [added, setAdded] = useState(0);
  const list = useRef(null);
  const firstNew = useRef(null);
  const first = Math.max(pageSize, atLeast);
  const shown = added ? first + added : first;
  // The button can disappear after its last use, so keyboard users continue at the first added card.
  useEffect(() => {
    if (firstNew.current === null) return;
    list.current?.querySelectorAll(cards)[firstNew.current]?.querySelector('a[href], button')?.focus({ preventScroll: true });
    firstNew.current = null;
  }, [added, cards]);
  const buttons = <>
    {total > shown && <button type="button" className="nw-btn nw-btn--block ua-more"
      onClick={() => { firstNew.current = shown; setAdded(added + pageSize); }}>Show more ({total - shown})</button>}
    {added > 0 && total > first && <button type="button" className="nw-btn nw-btn--block ua-more" onClick={() => setAdded(0)}>Show fewer</button>}
  </>;
  return { list, shown, buttons };
}
