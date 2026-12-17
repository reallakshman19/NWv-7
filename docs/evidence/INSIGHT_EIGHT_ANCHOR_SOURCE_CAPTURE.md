# Asansol incident source capture: eight unresolved briefings

Repository diagnostic only. No code, setting, deployment or live data changed. Previous producer benchmark: [draft #315](https://github.com/reallakshman19/NWv-7/pull/315), tested code head `3b32b278994e30483fd04575a9a2ec8468c0db04`, automatic 5 → 4, one-card acceptance failed.

**Time separation:** ranked clock 2026-12-17 10:14:07.305 UTC; producer freeze 11:44:39.639 UTC; this research began after 12:35 UTC. Original byte captures below occurred strictly after both clocks. An earlier publication timestamp does not backdate an observation.

## Exact report sources

Positions are 1-based frozen candidate-pool ordinals, not displayed card ranks. Manifest SHA-256 `e24102d32af0fce049a7f25185b22d6e3e791f7ef84a7f1996ac8dd8f4a8d049`.

| Pool position | Exact source | What was obtained |
|---:|---|---|
| 5 | [The Hindu](https://thehindu.com/news/national/west-bengal/bengal-mine-blast-live-updates-asansol-chinakuri-coal-workers-trapped-death-toll-rescue-efforts-december-14-2026/article71813436.ece) | Original body not obtained; publisher blocked web lookup. Prior review noted facility-related corroboration, not an exact new capture. |
| 7 | [The Hindu](https://thehindu.com/news/national/west-bengal/west-bengal-coal-mine-explosion-asansol-blast-rescue-operations-rising-death-toll-live-updates-december-17-2026/article71825419.ece) | Original body not obtained; publisher blocked web lookup. No dated report-local receipt. |
| 15 | [The Hindu](https://thehindu.com/news/national/west-bengal/west-bengal-asansol-coal-mine-explosion-workers-trapped-rescue-operations-live-updates-december-15-2026/article71816419.ece) | Original body not obtained; publisher blocked web lookup. No dated report-local receipt. |
| 19 | [DT Next](https://dtnext.in/news/national/bengal-coal-mine-blast-53-workers-remain-trapped-toxic-gas-hamper-rescue-operations) | Canonical original captured (HTTP 200). Names unit 3 and refers to the recent occurrence by weekday. Also explicitly references the separate 1958 incident. Not a single-incident dated receipt. |
| 27 | [The Hindu](https://thehindu.com/news/national/west-bengal/west-bengal-mine-blast-mine-manager-arrested-fir-employees/article71825606.ece) | Original body not obtained; publisher blocked web lookup. No dated report-local receipt. |
| 28 | [NDTV](https://ndtv.com/india-news/bengal-coal-mine-blast-rescue-operations-live-updates-asansol-bengal-mine-blast-tragedy-deaths-chinakuri-coal-mine-eastern-coalfields-suvendu-adhikari-12470550) | Canonical NDTV endpoint returned HTTP 403. Archived lead names the facility, but exact full source and occurrence date not verified in this pass. |
| 32 | [DT Next](https://dtnext.in/news/national/bengal-mine-blast-protesters-throw-bricks-at-police-personnel-as-anger-mounts-over-rescue-delay) | Canonical original captured (HTTP 200). Names unit 3, distinguishes the public response from the earlier explosion, and refers to the explosion by weekday. Does not itself print the full current occurrence date. |
| 36 | [The Hindu](https://thehindu.com/news/national/west-bengal/suvendu-takes-stock-of-rescue-operation-at-bengal-coal-mine-directs-round-the-clock-efforts/article71811818.ece) | Original body not obtained; publisher blocked web lookup. Prior related coverage is not an exact publisher capture. |

Result: **2/8 exact publisher pages obtained**. They strengthen a later human review but neither supplies an exact full current incident date in its source-local clause. Both are credited to PTI, one reporting origin. Five originals could not be checked through the publisher access boundary; one endpoint returned 403. Third-party mirrors were not used as replacements. None of the new source captures was eligible at the frozen producer clock.

## Authority records, separate from report membership

- [Ministry of Coal release 2349197](https://www.pib.gov.in/PressReleasePage.aspx?PRID=2349197&lang=1&reg=3), published 14 Dec local: confirms the Chinakuri No. 3 explosion near Asansol on 13 Dec 2026. Raw HTML observed no later than 12:38:04 UTC on 17 Dec; byte SHA-256 `84cc00107b552d0c632cc21f649ac0e760e7c00518c02cf8069ca4d0b5c41746`.
- [PMO review, release 2350573](https://www.pib.gov.in/PressReleasePage.aspx?PRID=2350573&lang=1&reg=1), published 16 Dec local: relates the later government review to the same named site and 13 Dec occurrence. Same government publication origin, not a second independent vote. Raw HTML observed no later than 12:38:04 UTC on 17 Dec; byte SHA-256 `c0ec2a45c260af2398cc85be087c0272488f9a220f33b3d1343ea7643edbf08d`.
- [Coal India’s filing at NSE, page 2](https://nsearchives.nseindia.com/corporate/COALINDIA_14122026130306_Press_releasef.pdf#page=2), dated 14 Dec: operator-side confirmation of the same facility, unit and date. Indexed first-party filing inspected; direct file retrieval returned 503, so no raw-file digest claimed. Wording overlaps the government account; do not assume an independent observation.

An authority record defines the parent incident. It does not attach an unrelated or inaccessible publisher article to that incident without a report-local link. Retain response and review as separate occurrences, and never use the 1958 paragraph as proof of the current event.

## Current source byte receipts

| Position | Structured publication time (page metadata) | Capture UTC | SHA-256 |
|---:|---|---|---|
| 19 | 2026-12-14 09:26:50 +05:30 | 2026-12-17 12:42:31.153460 | `338da8cecb7716a246059e957d9decb38dcbb711cc86640c141f8fc3a50b4274` |
| 32 | 2026-12-14 16:44:15 +05:30 | 2026-12-17 12:42:35.772984 | `1882feb1cbd548ce70e589fde13ab848cbf9c8b4d57ff42f63d7f1e0863c9480` |

Both canonical paths and NewsArticle URLs matched their original publisher endpoints. These are observation receipts, not validated article-witness ledger records; no whole source text was copied into this report.

## Product implication

Bind an explicitly dated and versioned official occurrence to the report's own incident reference, including bounded weekday/date resolution only when the publication timezone and reference are explicit. Keep separately described events in the same article separate rather than blindly applying an authority date to the whole report. Test prospectively on subsequently observed sources; leave the frozen replay and live behavior unchanged.
