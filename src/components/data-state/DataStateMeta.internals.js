import { stableStringify } from '../../data/dataEnvelope.js';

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
  const unique = new Map();
  for (const message of [
    ...asArray(envelope?.validation?.warnings),
    ...asArray(envelope?.slo?.warnings),
  ]) {
    if (message == null || message === '' || message?.severity === 'info') continue;
    unique.set(stableStringify(message), message);
  }
  return [...unique.values()];
}

export const __dataStateMetaInternalsForTest = {
  asArray,
  formatTimestamp,
  getWarningCount,
};
