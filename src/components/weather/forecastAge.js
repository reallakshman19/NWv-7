/** How old the forecast on screen is, for the line that says so while a newer one is on its way. */
export function forecastAge(cityData, updating = false, { short = false, now = Date.now() } = {}) {
  const made = Number(cityData?.fetchedAt);
  if (!cityData?.current || !Number.isFinite(made) || made <= 0) return '';
  // A live forecast is this minute's. Its age only matters once something newer is being fetched.
  if (!updating && cityData.sourceMode === 'live' && !cityData.isStale) return '';
  const minutes = Math.max(0, Math.round((now - made) / 60000));
  const age = minutes < 60 ? `${minutes} min old` : `${Math.floor(minutes / 60)}h ${minutes % 60}m old`;
  return `${short ? '' : 'Forecast '}${age}${updating ? ', updating…' : ''}`;
}
