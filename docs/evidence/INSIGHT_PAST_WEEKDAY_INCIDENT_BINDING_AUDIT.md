# Insight: does the inferred weekday belong to this incident?

Source review and a deterministic rule check on manually annotated source cases, not an automated extraction test or a new feature. No changes to main, production data, cards, or ranking. Parser draft: [#316](https://github.com/reallakshman19/NWv-7/pull/316), exact head `86340ca62688cb69bee8efd5237f94e8f444d8a2`.

## Finding

In the [DT Next / PTI family-protest report](https://www.dtnext.in/news/national/bengal-mine-blast-protesters-throw-bricks-at-police-personnel-as-anger-mounts-over-rescue-delay) (frozen candidate pool item 32), the lead names Chinakuri No. 3. The later account ties the trapped workers inside that mine to the preceding Sunday explosion. Monday is the public response, not the incident date. The article's structured publication clock is December 14, 2026 at +05:30. The draft parser returned December 13. The [Ministry of Coal bulletin](https://www.pib.gov.in/PressReleasePage.aspx?PRID=2349197&lang=1&reg=3) explicitly places the explosion at the same unit on that date. The [PMO review](https://www.pib.gov.in/PressReleasePage.aspx?PRID=2350573&lang=1&reg=1) corroborates that chronology but is not counted as a second independent origin. The publisher date is *inferred, corroborated by the primary authority*, not explicitly printed in the publisher's incident clause.

The [second DT Next original](https://www.dtnext.in/news/national/bengal-coal-mine-blast-53-workers-remain-trapped-toxic-gas-hamper-rescue-operations) (item 19) includes a modern incident and a retrospective incident. Its loose reference to the same mine is not reliable unit-level evidence about 1958; use the [DGMS historical register, p. 121](https://dgms.gov.in/writereaddata/UploadFile/Coal_2015.pdf#page=121) for the separate Chinakuri 1 and 2 occurrence. Do not stamp the whole article with a single incident identifier. The [exact ThePrint version](https://theprint.in/india/bengal-mine-blast-protesters-throw-bricks-at-police-personnel-as-anger-mounts-over-rescue-delay/3125966/?amp=) has no verified source-local weekday in the capture ledger; do not inherit it from a PTI byline or near-copy.

## Six checks

| Case | Result |
|---|---|
| DT Next #32: current blast, later observation | corroborated-inference |
| DT Next #32: frozen edition | unavailable-at-cutoff |
| DT Next #32: Monday protest | separate-event |
| DT Next #19: historical occurrence (DGMS comparator) | separate-event |
| DT Next #19: current blast in mixed article | unresolved |
| ThePrint #3125966: cross-version transfer barred | unresolved |

6/6 expected rule outcomes on these hand-labeled controls. This is not a precision, recall, or live grouping figure. It contains one positive; do not tune an automatic threshold to it. The new article and official capture observations are after the older frozen edition cutoff (11:44:39.639 UTC); zero newly reviewed receipts were admitted to that edition. See [source custody](https://github.com/reallakshman19/NWv-7/blob/52f04966921d8fe08d0a6b2b3d5f5d4894409fe3/docs/evidence/INSIGHT_EIGHT_ANCHOR_SOURCE_CAPTURE.md).

## Venn implication

Give full occurrence-date weight only when the exact article version has a bounded occurrence mention linked to a named unit, the relative date is inferred against the source's local publication clock, and an eligible authoritative record agrees on unit, incident kind and date. A verified conflict vetoes the join. When the relation is inferred, retain the distinction and both links; do not make the date alone a bypass or a report-copy proof. Under this rubric item 32 qualifies **on manual review at the later observation clock only**. The draft still emits an unbound parser candidate; no machine date points were awarded in this audit.

## Exact draft parser falsifiers

Separately invoked the exact #316 weekday function and calendar dependency using a Monday local publication timestamp. The genuine affirmative control resolves correctly. **Three negative probes incorrectly resolve to December 13**: a denied explosion, a conditional explosion, and a weekday describing crew arrival rather than the explosion. These are fabricated minimal probes, not publisher observations. Do not award automatic full date weight. Require an affirmative occurrence and attach the day to that occurrence rather than a neighboring clause. Review the older absolute-date path against the same negatives before any automatic scoring.
