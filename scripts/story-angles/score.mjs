// Compares what a detector found with the labels. One result: { angles: [{ kind, aspects, report(s), speaker, stance, text }] }.
const any = (a, b) => a.some(item => b.includes(item));

/** Tally for one detector over all groups. `results[i]` holds the angles of group i. */
export function scoreAngles(labels, results, { shown = 99 } = {}) {
  const sum = { aspects: [0, 0], views: [0, 0], foundAngles: [0, 0], foundViews: [0, 0], cards: [0, 0], cardsRight: [0, 0], viewCards: [0, 0], onWrongJoin: 0, leftOutRight: 0 };
  const failures = [];
  labels.forEach((label, at) => {
    const angles = results[at].angles.slice(0, shown);
    let real = false;
    const hit = new Set();
    for (const angle of angles) {
      const joined = angle.reports.filter(report => !label.wrong.has(report));
      const tally = angle.kind === 'view' ? sum.views : sum.aspects;
      // An angle from a wrongly joined report is wrong, and it is counted on its own as well.
      if (!joined.length) { tally[1] += 1; sum.onWrongJoin += 1; failures.push(`G${at} on a wrong join: ${describe(angle)}`); continue; }
      const asView = () => label.views.filter(view => any(view.reports, joined) && (angle.either || view.stances.includes(angle.stance)) && view.speaker.split(' ').some(word => (angle.either ? angle.text : angle.speaker).toLowerCase().includes(word)));
      const asAspect = () => label.angles.filter(row => any(row.reports, joined) && any(row.aspects, angle.aspects));
      // Insight's labels do not say which of the two they are, so either counts.
      const options = angle.either ? [...asView(), ...asAspect()] : angle.kind === 'view' ? asView() : asAspect();
      if (options.length) { tally[0] += 1; tally[1] += 1; real = true; options.forEach(row => hit.add(row)); continue; }
      // Insight today also lists the event itself among its angles. That is no angle, and no mistake either.
      if (angle.either && any(label.base || [], angle.aspects)) continue;
      if (label.maybe.some(row => any(row.reports, joined) && (angle.kind === 'view' ? row.aspects.includes('view') : any(row.aspects, angle.aspects)))) continue;
      tally[1] += 1;
      failures.push(`G${at} wrong: ${describe(angle)}`);
    }
    for (const row of label.angles) { sum.foundAngles[1] += 1; if (hit.has(row)) sum.foundAngles[0] += 1; else failures.push(`G${at} missed: ${row.aspects.join('/')} in ${row.reports.join(', ')}`); }
    for (const row of label.views) { sum.foundViews[1] += 1; if (hit.has(row)) sum.foundViews[0] += 1; else failures.push(`G${at} missed view: ${row.speaker} ${row.stances.join('/')} in ${row.reports.join(', ')}`); }
    if (label.angles.length + label.views.length) { sum.cards[1] += 1; if (real) sum.cards[0] += 1; }
    if (label.views.length) { sum.viewCards[1] += 1; if (label.views.some(row => hit.has(row))) sum.viewCards[0] += 1; }
    if (angles.length) { sum.cardsRight[1] += 1; if (real) sum.cardsRight[0] += 1; }
  });
  return { sum, failures };
}
const describe = angle => `${angle.kind === 'view' ? `view ${angle.speaker} (${angle.stance})` : angle.aspects.join('/')} in ${angle.reports.join(', ')}: ${angle.text.slice(0, 130)}`;
const rate = ([hit, all]) => (all ? `${(hit / all * 100).toFixed(1)}% (${hit} of ${all})` : 'none');
export const MEASURES = [['aspects', 'Aspects shown that are right'], ['foundAngles', 'Real aspects that were found'], ['views', 'Views shown that are right'], ['foundViews', 'Real views that were found'], ['cards', 'Events with a real second angle where one is shown'], ['cardsRight', 'Events that show an angle and have a real one'], ['viewCards', 'Events with a real view where one is shown']];
export const reportRows = scores => MEASURES.map(([id, label]) => [label, ...scores.map(({ sum }) => rate(sum[id]))]);
