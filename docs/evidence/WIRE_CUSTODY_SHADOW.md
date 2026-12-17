# Publisher and wire attribution in a private shadow

This batch adds two read-only evidence paths. Neither feeds grouping, display, or ranking. They do not change the publication workflow or Main. A press agency can publish many different reports about one incident, at different times, and about different incidents. A matching title or agency name is not a wire story ID. A publisher-local RSS GUID only identifies that publisher's item.

- The offline RSS/Atom receipt reuses the acquisition URL normalizer and date reader. It demands an exact retained report URL, a recorded publisher feed, the same item headline and publication time (up to one minute), and an eligible observation clock. It handles item-level DC creator, RSS author and Atom author. Generic prose, channel defaults, personal contacts and unknown organizations do not establish wire credit. For the bounded supported subset of [NewsML URNs](https://datatracker.ietf.org/doc/rfc3085/), both the declared credit and an explicitly reviewed issuer-to-agency mapping are required. Preserve the complete revision URN as a claim; never collapse its revisions or trust it as incident identity.
- The existing public article collector now optionally writes separate attribution receipts after exact structured article identity and publication clock checks. Its article acceptance, body evidence, and default output are unchanged. The extra fields are ignored by grouping. It records recognized agency credit from article-local structured authors plus optional bounded SHA-256 sentence fingerprints for privately comparing two copies. It does not record raw article prose, individual bylines, unrelated scripts or a wire item ID inferred from the page. Existing robots, no-redirect, public-access, quotas and payload bounds still apply.

## 14:14 Muscat edition: measured results

Production source `049131a4f8e07cc6acc1e13f6ca68d551d19bcb3`, manifest SHA-256 `c48a466c58c3a27942f982df660a07eaee6ffaa8d4faee5ec5a1af7f307dc19f`. It still had 102 briefings, five duplicate cards in its Top 10, and no published incident authority at the time of the source test.

| Public feed | XML entries read | Archived report/series pairs checked | Exact publisher item receipts | Agency claims |
|---|---:|---:|---:|---:|
| [BusinessLine News](https://www.thehindubusinessline.com/news/feeder/default.rss) | 60 | 167 | 52 | 0 |
| [The Hindu National](https://www.thehindu.com/news/national/feeder/default.rss) | 60 | 547 | 40 | 0 |
| [Indian Express India](https://indianexpress.com/section/india/feed/) | 200 | 82 | 77 | 0 |

Together: 320 feed entries, 796 archived report/feed pairs, 169 exact publisher item receipts, zero credited agency or verified wire revision. Among the 26 incident-related source anchors, 12 had a recorded route to one of these feeds. The newer BusinessLine report joined on the exact URL, headline and publication date, yielding the outlet's local GUID `article-71825642` and no agency byline or upstream wire ID. The RSS lane alone could not verify a shared wire story. The BusinessLine feed was observed after the ranked edition and was excluded from the historical as-of check along with all other newly observed RSS material. No automatic deduplication pass or live change is claimed.

### Direct article metadata resolved the agency, not the copy

An exact-source two-report check on the final capture path verified **PTI** on both the DT Next and BusinessLine reports with the matching headline. Neither original page identifies an upstream wire revision. Structured article content produced two and 19 distinct eligible sentence digests, respectively, with zero exact overlaps. The bounded visible article elements did not supply additional comparable sentences. This does not prove the articles are different: one source exposed very little comparable text. It also does not prove syndication of the exact same report. Both are one credited reporting origin, not two independent confirmations of the incident. All new public observations remained later than the pinned edition.

## Reproduction

`PYTHONPATH=scripts python -m unittest scripts/audit_rss_report_custody_test.py scripts/top_stories_rss_snapshot_producer_test.py`

`python scripts/audit_rss_report_custody.py CAPTURED_FEED.xml PRIVATE_SCOPE.json`. Private scope: captured feed URL, observed and cutoff millisecond epochs, report URL/title/publication and first observation clocks, and the exact recorded acquisition feed URLs. An optional operator-reviewed `issuerAgencies` object is kept separate from the agency alias registry.

`node scripts/collect_news_article_witnesses.mjs TARGETS.json APPROVED_HOSTS.json PRIVATE_OUTPUT.json --include-attribution`

Tests cover same-title/different-URL, foreign mirror, changed source version, duplicate entries, two contradicting agencies, unrecognized byline, no backdating, unsupported/ambiguous metadata, correctly distinguished NewsML revisions and no producer consumption. Latest local checks: 14 new Python attribution checks, 14 original RSS checks, 16 article witness checks (5 new), and 13 existing parent-incident checks. No code path grants identity from a headline alone.
