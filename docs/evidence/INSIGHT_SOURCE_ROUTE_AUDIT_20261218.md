# Insight source-route and revision audit, 18 December

Targeted 12 original archive items from the private capture receipt (10
canonical-verification failures, one clock failure and the NDTV case), plus
two public linked copies. This is diagnosis of known gaps, not an accuracy
sample. The live Pages manifest still matched the 04:32 Muscat pinned edition
and previously tested ten ranks, including six Asansol cards. No change to
the draft, Main, ranking, grouping, or publication. All observations are
prospective; none establishes the original page bytes as served at the
archive cutoff.

| Case | Verified now | Not verified |
| --- | --- | --- |
| NDTV 12470550 | Recorded primary `www` route returned 200. Both public mirrors explicitly link to that exact item and share six hashed context spans with the original. The archived feed timestamp equals the publisher's modification time, not first publication. | The mirror bodies are not historical NDTV captures and add zero independent authority votes. |
| BusinessLine 71813008 | Public canonical item and declared modification time match the archived feed's timestamp to the second. First publication is 279 seconds earlier. | Matching metadata does not prove full archived body equality. |
| Indian Express 11004644 | Canonical original declares its first-publication time exactly equal to the feed value. Both NewsArticle and LiveBlogPosting records point to the same URL and give the same clocks. | Current body is a later revision: its modification is 46,829 seconds after first publication. |
| Times of Oman 180407 | Double-slash archive URL and publisher's single-slash canonical URL returned the same current HTML SHA-256. | No structured article clock on this route; it does not establish the archived revision. |
| Four Hindu cases | Four gated items identify their native canonical URLs. Two feed values equal the declared modification clock. | Restricted story text was not used; no eligible content evidence. |

Five Times of Oman items lacked a structured article clock; four suggested
mobile/CDN canonical hosts outside the verified route allowlist. Do not
globally rewrite URLs, trust matching numeric IDs on arbitrary hosts, or
unwrap a mirror to a second vote. An approved publisher alias must be
verified as an alias first, and any enrichment should carry observation time
and a document/version receipt.

The clock contract needs three distinct fields: first publication, last
revision, and observation. Looking for the first publication time in an
archive field that sometimes carries the publisher's modification time
rejects two usable public document candidates here. Conversely, Indian
Express case shows how a first-publication match alone can accept a later
revision by mistake. Keep these metadata-only signals separate from exact
incident scope and do not equate a timestamp match with byte equality.

[Hash and timestamp receipt](./INSIGHT_SOURCE_ROUTE_AUDIT_20261218.json).
