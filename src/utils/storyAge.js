export function storyAge(at, now = Date.now()) {
  const minutes = Math.max(0, Math.round((now - Number(at)) / 60_000));
  if (!Number(at)) return '';
  if (minutes < 60) return minutes < 2 ? 'Just now' : `${minutes}m ago`;
  return minutes < 48 * 60 ? `${Math.round(minutes / 60)}h ago` : `${Math.round(minutes / 1440)}d ago`;
}
