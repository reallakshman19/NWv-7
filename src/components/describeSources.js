const MAX_NAMES = 3;

/** The button's hint and spoken name: how many separate sources, and who they are. */
export function describeSources(review, count) {
  if (!count) return review?.original ? 'Sources (0): original publisher not known' : 'Sources (0): no link to the report';
  const names = new Map();
  for (const report of [review.original, ...review.furtherReports]) {
    if (report?.origin && !names.has(report.origin)) names.set(report.origin, report.source);
  }
  const all = [...names.values()].slice(0, count);
  const more = count - Math.min(all.length, MAX_NAMES);
  return 'Sources (' + count + '): ' + all.slice(0, MAX_NAMES).join(', ') + (more > 0 ? ' +' + more : '');
}
