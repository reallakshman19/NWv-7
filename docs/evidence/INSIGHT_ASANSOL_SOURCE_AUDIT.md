# Asansol source audit and two-edition replay

**Documentary result, not a production result.** The [Ministry of Coal bulletin](https://www.pib.gov.in/PressReleasePage.aspx?PRID=2349197&lang=2&reg=48) and [PMO review](https://www.pib.gov.in/PressReleseDetailm.aspx?PRID=2350573&lang=2&reg=48) identify the parent as the December 13, 2026 explosion at **Chinakuri No. 3 Colliery, Kulti near Asansol**. The [Indian Express liveblog](https://indianexpress.com/article/india/bengal-coal-mine-explosion-live-updates-death-toll-workes-trapped-in-paschim-bardhaman-news-suvendu-adhikari-11004644/lite/) carries the mine operator's incident statement. Rescue and recovery, family responses, union calls, arrests and relief announcements remain distinct reports under that parent; the date on any such report is not the parent's occurrence date.

The [25-anchor ledger](INSIGHT_ASANSOL_SOURCE_AUDIT.json) pins the exact candidate, old issue group, anchor URL and detail hash. It records 11 independently reviewed original or retained-source identifications, four identifications from attributed reproductions or syndication, and ten event links corroborated by the original anchor and a separately checked record. A syndication copy is not another independent witness. All 25 refer to the same parent (not 25 equivalent reports); none was accepted solely by headline similarity. The last ambiguous Business Line rescue anchor was closed by its [same-headline publisher-attributed syndication preview](https://www.tradingview.com/news/moodys%3A8a883dbcb383e%3A0-explosion-at-bengal-coal-mine-rescue-teams-still-to-clear-1-8-km-to-reach-over-50-trapped-workers/), which names No. 3 and ECL.

The [historical regulator table](https://www.dgms.gov.in/writereaddata/UploadFile/sanket0404_2024.pdf#page=308) separately identifies the 1958 event at pits 1 and 2. A [Reuters report](https://www.reuters.com/world/asia-pacific/how-india-is-racing-reach-workers-trapped-coal-mine-2026-12-16/) mentioning both must not be a bridge. A [PTI protest report](https://theprint.in/india/bengal-mine-blast-anguish-turns-to-anger-as-families-protest-alleged-safety-lapses-at-colliery/3125912/) attributes a separate earlier No. 1 allegation to a speaker; that allegation is not an occurrence fact for No. 3. These are separately adjudicated scope controls and were not inserted into either archived publication.

| Pinned edition | Exact reviewed anchors present | Briefings retained | Visible incident cards (before → with manual evidence) | Full-pool issue groups |
|---|---:|---:|---:|---:|
| 46d2647 | 25/25 | 101/101 | 6 → 1 | 71 → 65 |
| 5c2ee8d | 22/22 | 96/96 | 6 → 1 | 69 → 63 |

The **same** offline source ledger was applied to both editions by exact anchor URL and all-rank-anchor checks, not by article text or inferred aliases. The real partition guard projected one card in each edition after manual incident labels were supplied. All briefing IDs, order, ranks, alternate details, source links and unrelated group IDs were preserved. Production publisher replays without the review labels still emit six cards. These fixtures are never loaded by the application or producer. No rollout, ranking or data was changed.

Reproduce offline using the archived publication directory, not a mutable live URL:

```sh
node scripts/news-intelligence/replay-insight-source-audit.mjs \
  docs/evidence/INSIGHT_ASANSOL_SOURCE_AUDIT.json /path/to/archive/insight_story_first \
  46d26475996149834b995255a278e942205b5023
```

Work remaining: pull richer, lawfully accessible and exactly attributed incident spans into the source ingestion layer, then derive equivalent links without loading the hand-label fixture. The short archived lead census had one extracted explicit unit and no extracted full bound date. This benchmark is a regression oracle for that step, not a recommendation to enable the feature.
