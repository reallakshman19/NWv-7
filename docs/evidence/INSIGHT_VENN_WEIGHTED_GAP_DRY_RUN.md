# Story-identifier Venn: specificity weights and report-gap decay

Dry-run extension of the [five real-source pairs](./INSIGHT_ANGLE_FIRST_FIVE_DRY_RUN.md). Uses their manually annotated IDs. This is a transparent scoring pilot, not automatic extraction or a production threshold.

## Rules

1. Keep the raw set intersection visible. Add weighted shared points per slot and the evidence behind them. Unknown values do not match; show unknowns and conflicts separately.
2. Generic or very broad terms (mine, rescue, families, country only) contribute 1. A named, locally useful actor or place contributes 2. Precise values like the actual facility unit or a fully scoped date can contribute up to 3. Named entities use canonical IDs; do not use capitalization or name presence alone because very broad proper nouns are weak. These are pilot points, not calibrated probabilities.
3. The gap is measured between report publication times, not between incident dates. Multiply contextual points by 1 for same day, .75 for 1–3 days, .50 for 4–14 days, and .25 after 14 days in this pilot. These example bands are not production defaults. When the report dates are absent, show the undiscounted points and mark the time-adjusted score unavailable, not 0 or “same day.” Report date and update-window slots appear in the diagram but add no matching points; the gap is scored once.
4. If the exact unit and full incident date both agree in this pilot, the six points for that pair don't decay. A trusted event ID is another possible non-decaying anchor for the planned engine, not exercised by these five. A unit alone is not a protected identity anchor. A conflicting known unit or full incident date still vetoes a same-occurrence join, independently of the score. Same wire credit and overlapping terms cannot make an absent date appear.

`Adjusted shared points = non-decaying identity points + contextual shared points × gap multiplier`.

## Replayed results

| Pair | Raw shared / 12 | Gap days | Points before → after | Occurrence |
|---|---:|---:|---:|---|
| 1 | 3 | unknown | 4 → not scored | unresolved |
| 2 | 9 | 0 | 11 → 11 | unresolved |
| 3 | 3 | unknown | 4 → not scored | different incident |
| 4 | 8 | 2 | 15 → 12.75 | same parent |
| 5 | 5 | 1 | 8 → 6 | unresolved |

For an isolated gap stress test, the same annotations were held fixed and only report gap was varied. This is a synthetic perturbation, not observed reporting dates.

| Hypothetical gap (days) | PTI case, no dated anchor | Ministry/PMO case, verified unit + date |
|---:|---:|---:|
| 0 | 11 | 15 |
| 2 | 8.25 | 12.75 |
| 10 | 5.5 | 10.5 |
| 28 | 2.75 | 8.25 |

Next checks: type aliases without counting aliases twice; prevent several nested geography pointers from outvoting a specific unit conflict; test many real elapsed-time positives and negatives in different news cycles before selecting weights or decay bands. No change to live grouping, ranking, source records or critic labels.
