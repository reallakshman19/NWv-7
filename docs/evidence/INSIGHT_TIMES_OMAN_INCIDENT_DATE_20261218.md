# Insight: Times of Oman lead and recovery-date control

Two visible leads from the pinned 04:32 Muscat edition were fetched directly
from the public publisher after the cutoff. The live Pages manifest still
matched the pinned edition. No ranked attachment, rollout, or Main change.
Neither capture is original historical article bytes.

| Visible slot | Result |
| --- | --- |
| 2 · 180407 | The opening report dates the explosion to Sunday, and the next paragraph ties the rescue to Chinakuri No. 3 in Asansol. The publisher display clock resolves Sunday to 13 December 2026, matching the independent source intake authority. |
| 5 · 180483 | The opening Thursday is the change in recovery status, and the first Sunday in the article describes a recovered worker. Neither supplies an incident date. A separate later clause explicitly dates the explosion itself to Sunday at Chinakuri No. 3. It resolves to the same 13 December occurrence. |

The two displayed publisher minutes (11:57 and 08:50 UTC, interpreting the
page clock as Oman local time) matched the archived feed timestamps
11:57:30 and 08:50:40 within those exact minute buckets. This is a
publisher-specific display clock, not a structured publication/modification
pair or a revision stamp. For 180483, the public apex article declared a
mobile canonical route for the same ID; the mobile host was not fetched as
an alternative or given any separate authority.

## Falsifiers

- Remove 180483's separate blast clause while keeping the Sunday recovery
  and Thursday status paragraphs: **zero incident-date candidates**.
- Change the named mine unit in the blast clause: the independent authority
  check **rejects** it rather than transferring the date to another unit.
- Ten contract tests passed for publication-minute consistency, exact
  article identity, paragraph adjacency, separate recovery/status roles,
  conflicting incidents, denial, hypothetical text, and as-of clocks.

The scoped diagnostic uses the two fresh source records only prospectively.
Both point to the existing occurrence authority without casting any new
independent source vote. The exact-version automatic grouping gate remains
unchanged; this experiment cannot change rankings. Six visible Asansol
cards remain in the matching live manifest.

Sources: [slot 2 publisher article](https://timesofoman.com/article/180407-at-least-50-workers-still-trapped-after-deadly-asansol-mine-blast-rescue-efforts-continue),
[slot 5 publisher article](https://timesofoman.com/article/180483-india-15-more-bodies-located-inside-asansol-mine-toll-climbs-to-33-as-rescue-ops-continue),
[Ministry of Coal occurrence reference](https://www.pib.gov.in/PressReleasePage.aspx?PRID=2349197&lang=1&reg=3).
[Machine-readable receipt](./INSIGHT_TIMES_OMAN_INCIDENT_DATE_20261218.json)
retains the fetched-byte and scoped-paragraph hashes, display minute,
archived timestamp, and prospective observation times.
