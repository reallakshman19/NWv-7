/** What a goal needs, and whether the plan gets there. Rates are percent a year. Money goes in at the end of each month. */
export function monthsUntil(today, until) {
  const [a, b] = [today, until].map(text => text.split('-').map(Number));
  return Math.max(0, (b[0] - a[0]) * 12 + b[1] - a[1] - (b[2] < a[2] ? 1 : 0));
}
/** What one rupee a month grows to when the amount rises by `stepUp` percent every year. */
function perRupee(months, rate, stepUp) {
  let total = 0;
  for (let month = 0; month < months; month += 1) total = total * (1 + rate / 1200) + (1 + stepUp / 100) ** Math.floor(month / 12);
  return total;
}
export function planGoal({ target = 0, until, saved = 0, monthly = 0, stepUp = 0, rate = 10, inflation = 0 }, today) {
  const months = monthsUntil(today, until);
  const needed = target * (1 + inflation / 100) ** (months / 12), kept = saved * (1 + rate / 1200) ** months, each = perRupee(months, rate, stepUp);
  const have = kept + monthly * each, enough = each > 0 ? Math.max(0, (needed - kept) / each) : needed > kept ? null : 0;
  return { months, needed, have, gap: have - needed, share: needed > 0 ? have / needed : 1, enough };
}
/** The value at the end of each year, for the chart. */
export function pathOfGoal(goal, today) {
  const months = monthsUntil(today, goal.until), year = Number(today.slice(0, 4)), rest = today.slice(4), out = [{ time: today, value: goal.saved ?? 0 }];
  let value = goal.saved ?? 0;
  for (let month = 0; month < months; month += 1) {
    value = value * (1 + goal.rate / 1200) + goal.monthly * (1 + goal.stepUp / 100) ** Math.floor(month / 12);
    if ((month + 1) % 12 === 0 || month === months - 1) out.push({ time: month === months - 1 ? goal.until : `${year + (month + 1) / 12}${rest === '-02-29' ? '-02-28' : rest}`, value });
  }
  return out.filter((point, index) => index === 0 || point.time > out[index - 1].time);
}
/** What the goal costs as prices rise, on the same days as the plan. */
export const pathOfNeed = (goal, today) => pathOfGoal(goal, today).map(({ time }) => ({ time, value: (goal.target ?? 0) * (1 + (goal.inflation ?? 0) / 100) ** (monthsUntil(today, time) / 12) }));
/** What a transfer really cost against the day's market rate. */
export function transferCost({ sent, fee = 0, received }, rate) {
  if (!(sent > 0) || !(received > 0) || !(rate > 0)) return null;
  const fair = (sent + fee) * rate;
  return { own: received / sent, all: received / (sent + fee), lost: fair - received, share: (fair - received) / fair };
}
