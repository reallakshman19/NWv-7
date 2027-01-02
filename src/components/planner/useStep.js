import { useState } from 'react';

/** One press that waits for an answer, and says why when it did not work. */
export function useStep(action, onDone) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const run = async values => {
    if (busy) return;
    setBusy(true); setError('');
    const result = await action(values);
    setBusy(false);
    if (result.ok) onDone?.(); else setError(result.error);
  };
  return { busy, error, setError, run };
}
