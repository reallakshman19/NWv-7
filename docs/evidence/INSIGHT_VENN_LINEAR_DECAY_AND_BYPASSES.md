# Insight weighted Venn: linear decay and typed bypasses

Replays the [original five manually annotated pairs](./INSIGHT_ANGLE_FIRST_FIVE_DRY_RUN.md) with a revised clock. Uses the same specificity weights as the [weighted pilot](./INSIGHT_VENN_WEIGHTED_GAP_DRY_RUN.md). No automatic extraction, production threshold, deployment or rank change.

## Linear publication-gap factor

Day 1 is the same report day; a two-day report gap is Day 3. Use consistent calendar-date normalization. For known report dates, multiply contextual points by `max(0, (14 - day) / 13)`. Show missing dates as unadjusted rather than inventing a gap. Exact scoped incident evidence does not decay. The two publication dates never supply the incident date. The Venn still displays all 12 possible ID slots and the raw intersection.

| Day | Context weight |
|---:|---:|
| 1 | 100% |
| 2 | 92.31% |
| 3 | 84.62% |
| 7 | 53.85% |
| 8 | 46.15% |
| 13 | 7.69% |
| 14 | 0% |
| 15 | 0% |

| Pair | Raw shared | Day | Adjusted points | Strict decision |
|---|---:|---:|---:|---|
| 1 | 3/12 | unknown | not scored | unresolved |
| 2 | 9/12 | 1 | 11 | unresolved |
| 3 | 3/12 | unknown | not scored | different incident |
| 4 | 8/12 | 3 | 13.62 | same parent |
| 5 | 5/12 | 2 | 7.38 | unresolved |

## Separate typed OR routes, no double-counted bonus

- **Report identity:** an exact, verified publisher item **including version digest**, OR a verified wire item **including issuer and revision**. Skip similarity for identifying that copy. Never use publisher, byline, agency credit, or matching headline by itself. Retain distinct versions and all distinct incident mentions inside a document.
- **Occurrence identity:** a verified, issuer-scoped occurrence ID OR exact compatible, source-witnessed facility/unit, full occurrence date and event class. Can retrieve this event even with zero contextual weight. A known, correctly scoped conflict vetoes this route: never use it to move claims across different occurrences.
- **Alias matching:** canonical aliases for the same identifier are alternatives, not extra votes. Record which alias/ID resolved the match; the cross-version or alternate spelling earns no duplicate points.
- **Reader explanation:** show the ordinary weighted Venn plus a separate reason (“same report version” or “same verified incident”). Do not convert bypass into a score bonus. A matching document may still contain two incompatible incidents.

## Rule checks

These are deterministic synthetic contract checks (separate from the five real-source replay rows), not measured automatic accuracy.

- PASS: Exact publisher record and version
- PASS: Same publisher record, changed bytes
- PASS: Exact verified wire item and revision
- PASS: Same outlet or wire credit only
- PASS: Same event ID, different issuing authority
- PASS: Same verified occurrence ID
- PASS: Same article containing different dated occurrences
- PASS: Same verified site, date and event class

Next benchmark: validate against automatically extracted, held-out near matches, exact reprints, competing incidents from the same agency, and long follow-ups with known incident IDs. Keep publisher ranking and production grouping unchanged.
