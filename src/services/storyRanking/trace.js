// Every decision is one line: which module, which settings file and version,
// which rule, what it found, and what it changed.
export function trace(step, settings, rule, detail, points) {
  return { step, file: settings?.file || '', version: settings?.version ?? null, rule, detail, ...(points === undefined ? {} : { points }) };
}

/** One readable line per entry, for reports and the story details window. */
export function describeTrace(entries = []) {
  return entries.map(({ step, file, version, rule, detail, points }) =>
    `${step}: ${rule}${detail ? ` (${detail})` : ''}${points === undefined ? '' : ` ${points > 0 ? '+' : ''}${points}`}${file ? ` [${file} v${version}]` : ''}`);
}
