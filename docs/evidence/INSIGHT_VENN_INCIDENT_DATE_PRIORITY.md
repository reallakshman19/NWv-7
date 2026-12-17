# Incident date gets the highest story-ID weight

Follow-up to [the linear-decay replay](./INSIGHT_VENN_LINEAR_DECAY_AND_BYPASSES.md). Same five manually tagged real pairs. In the pilot, exact source/version still identifies a **report copy**, not necessarily an incident. The full **source-bound incident date** is the highest story ID after that check: test six points, versus three for the facility/unit. Require the compatible site and event class to use the date as identity evidence. Different explicit incident dates or units veto a same-occurrence join. A confirmed date/site anchor does not decay with the gap between reports. The date on a publication, rescue update, protest or inquiry is not automatically the date of the underlying incident.

## Source audit

- The [14 December Ministry bulletin](https://www.pib.gov.in/PressReleasePage.aspx?PRID=2349197&lang=1&reg=3) and [16 December PMO review](https://www.pib.gov.in/PressReleasePage.aspx?PRID=2350573&lang=1&reg=1) both explicitly date the explosion at Chinakuri No. 3 to **13 December 2026**. They are two releases from the same authority, not independent votes.
- [DGMS historical register](https://dgms.gov.in/writereaddata/UploadFile/Coal_2015.pdf#page=121) explicitly dates the separate explosion at the Chinakuri No. 1 and No. 2 pits to **19 February 1958**. Distinct date and unit, so this is a true non-match.
- The [DT Next original](https://www.dtnext.in/news/national/bengal-mine-blast-protesters-throw-bricks-at-police-personnel-as-anger-mounts-over-rescue-delay) references Sunday in the occurrence clause. In its Monday 14 Dec local publishing context, the candidate is Sunday 13 Dec, but a relative reference is labeled as inferred, not an explicit date. The exact [ThePrint PTI version](https://theprint.in/india/bengal-mine-blast-protesters-throw-bricks-at-police-personnel-as-anger-mounts-over-rescue-delay/3125966/?amp=) omits Sunday. It stays undated. Never transfer date evidence across a headline or wire credit.
- The [Times of Oman rescue report](https://cdn-2.timesofoman.com/article/180407-at-least-50-workers-still-trapped-after-deadly-asansol-mine-blast-rescue-efforts-continue) uses Sunday. The [Reuters report](https://www.reuters.com/world/india/india-coal-mine-rescue-hampered-by-toxic-gas-18-dead-dozens-still-missing-2026-12-17/) also uses a relative day. Treat these as prospective candidates until a source-local date resolver verifies the anchor and timezone. Do not insert the Ministry's full date into either publisher's own statements.

## Revised scoring

| Pair | Previous adjusted points | With explicit incident-date priority | Date evidence | Decision |
|---|---:|---:|---|---|
| 1 | unavailable | unavailable | incomplete source dates | unresolved |
| 2 | 11 | 11 | incomplete source dates | unresolved |
| 3 | unavailable | unavailable | explicit conflict | different incident |
| 4 | 13.62 | 16.62 | explicit match | same parent |
| 5 | 7.38 | 7.38 | incomplete source dates | unresolved |

- PASS: matching explicit date plus site and event
- PASS: matching date but no site
- PASS: matching date but different site
- PASS: different stated incident date at same site
- PASS: a weekday resolved for browsing but not yet verified on the source
- PASS: missing incident date despite matching publication date

These are rule checks and manually tagged replays, not automatic extraction or measured production accuracy. Historical capture windows remain unchanged. No code, ranking, settings, source publications or live data changed.
