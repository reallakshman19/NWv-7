// Remembers the answers of a pure text function. Lists compare every pair of
// items, so the same title or link is otherwise worked out thousands of times.
// The oldest half is dropped at the limit, which keeps memory bounded.
export function rememberText(work, limit = 4000) {
  const known = new Map();
  return value => {
    if (typeof value !== 'string') return work(value);
    const found = known.get(value);
    if (found !== undefined) return found;
    if (known.size >= limit) for (const key of [...known.keys()].slice(0, limit / 2)) known.delete(key);
    const result = work(value);
    known.set(value, result);
    return result;
  };
}
