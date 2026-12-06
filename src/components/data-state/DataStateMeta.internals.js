export function asArray(value) {
  return Array.isArray(value) ? value : [];
}

export function formatTimestamp(value) {
  if (!value) return null;

  const numeric = Number(value);
  const date = Number.isFinite(numeric)
    ? new Date(numeric)
    : new Date(value);

  if (Number.isNaN(date.getTime())) return null;

  return date.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function getWarningCount(envelope) {
  return getWarningMessages(envelope).length;
}

export function getWarningMessages(envelope) {
  const entries = [
    ...asArray(envelope?.validation?.warnings),
    ...asArray(envelope?.slo?.warnings),
  ];
  const seen = new Set();
  return entries.filter(entry => {
    if (!entry || entry.severity === 'info') return false;
    const key = typeof entry === 'object'
      ? JSON.stringify(Object.keys(entry).sort().map(k => [k, entry[k]]))
      : String(entry);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export const __dataStateMetaInternalsForTest = {
  asArray,
  formatTimestamp,
  getWarningCount,
};
