/** Figures for a whole option chain. */
const total = (rows, pick) => rows.reduce((sum, row) => sum + (pick(row) ?? 0), 0);

/** The price at expiry where all option buyers together would receive least. */
export function maxPain(strikes) {
  let best = null, least = Infinity;
  for (const { strike: price } of strikes) {
    let paid = 0;
    for (const { strike, call, put } of strikes) paid += Math.max(0, price - strike) * (call.oi ?? 0) + Math.max(0, strike - price) * (put.oi ?? 0);
    if (paid < least) { least = paid; best = price; }
  }
  return least > 0 ? best : null;
}

export function chainFigures({ spot, strikes }) {
  const calls = total(strikes, row => row.call.oi), puts = total(strikes, row => row.put.oi);
  const most = side => strikes.reduce((best, row) => ((row[side].oi ?? 0) > (best?.[side].oi ?? 0) ? row : best), null)?.strike ?? null;
  const near = spot === null ? null : strikes.reduce((best, row) => (best === null || Math.abs(row.strike - spot) < Math.abs(best.strike - spot) ? row : best), null);
  return {
    spot, calls, puts, pcr: calls > 0 ? puts / calls : null, maxPain: maxPain(strikes), mostCalls: most('call'), mostPuts: most('put'),
    atm: near?.strike ?? null, atmIv: near ? mean(near.call.iv, near.put.iv) : null,
    straddle: near && near.call.ltp !== null && near.put.ltp !== null ? near.call.ltp + near.put.ltp : null,
    callChange: total(strikes, row => (row.call.oiPrev === null ? 0 : row.call.oi - row.call.oiPrev)), putChange: total(strikes, row => (row.put.oiPrev === null ? 0 : row.put.oi - row.put.oiPrev)),
  };
}
const mean = (a, b) => (a > 0 && b > 0 ? (a + b) / 2 : a || b || null);

/** What price and open interest say together about a future. */
export function futureReading(change, oiChange) {
  if (!change || !oiChange) return null;
  if (oiChange > 0) return change > 0 ? 'New buying' : 'New selling';
  return change > 0 ? 'Sellers leaving' : 'Buyers leaving';
}
