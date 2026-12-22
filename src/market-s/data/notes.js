/** Reads "Target 1,500" from a stock note. */
export function targetIn(text) {
  const match = /\btarget\b[^\d\n]{0,12}([\d,]+(?:\.\d+)?)/i.exec(text ?? '');
  const value = match ? Number(match[1].replace(/,/g, '')) : NaN;
  return value > 0 ? value : null;
}
