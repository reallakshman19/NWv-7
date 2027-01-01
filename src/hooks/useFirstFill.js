import { useEffect, useState } from 'react';

/**
 * False while a page's first sources are still answering, then true for good.
 * A list that is filled from several sources would otherwise jump under the
 * reader's finger each time one of them arrives. A slow source is waited for
 * only for waitMs, then the page shows what it has.
 */
export function useFirstFill(settled, waitMs = 1500) {
  const [open, setOpen] = useState(Boolean(settled));
  useEffect(() => {
    if (open) return undefined;
    const timer = setTimeout(() => setOpen(true), settled ? 0 : waitMs);
    return () => clearTimeout(timer);
  }, [open, settled, waitMs]);
  return open || Boolean(settled);
}

export default useFirstFill;
