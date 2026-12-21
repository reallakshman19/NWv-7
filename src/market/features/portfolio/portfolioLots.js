const UNIT_TOLERANCE = 1e-8;

// Relieve the oldest acquisition costs first. A rejected sale leaves its lots intact.
export function relieveFifoBasis(lots, quantity) {
  let remaining = quantity;
  let basis = 0;

  for (const [index, lot] of lots.entries()) {
    const units = Math.min(remaining, lot.units);
    const relieved = units === lot.units ? lot.basis : lot.basis * units / lot.units;
    basis += relieved;
    remaining -= units;
    if (remaining > UNIT_TOLERANCE) continue;

    const retained = lots.slice(index + 1);
    if (lot.units - units > UNIT_TOLERANCE) {
      retained.unshift({ ...lot, units: lot.units - units, basis: lot.basis - relieved });
    }
    return { basis, lots: retained };
  }
  return null;
}
