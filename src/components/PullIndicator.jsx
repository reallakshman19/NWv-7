import React from 'react';

/** The strip that opens at the top of a page while it is pulled down. usePullToRefresh gives both values. */
export default function PullIndicator({ distance = 0, refreshing = false, threshold = 60 }) {
  const open = refreshing || distance > 0;
  return (
    <div className="app-pull" role="status" data-pulling={distance > 0 || undefined} style={{ height: refreshing ? 36 : distance }}>
      {open && <>
        {!refreshing && <span aria-hidden="true" style={{ transform: `rotate(${distance * 2}deg)` }}>↻</span>}
        <span>{refreshing ? 'Refreshing…' : distance >= threshold ? 'Release to refresh' : 'Pull to refresh'}</span>
      </>}
    </div>
  );
}
