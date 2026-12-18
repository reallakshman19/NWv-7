# Verify exact publisher URL at private intake

The selected revised lead (The Hindu article 71821337) is stored with an
apex URL as its ledger key and an exact `www` URL in `originalUrl`.
Path, publisher article ID, and substantive query are unchanged. The old
pilot allowed the apex hostname only. The existing adapter uses the
already recorded original URL directly when both names are explicitly
on its allowed list and the path/query agree. Do not follow the apex
robots redirect or add a host-rewriting fallback.

## Actual source check

Using the unchanged adapter at `bef3110` and the revision in the actual
12:31 Muscat ledger, the recorded `www` robots endpoint returned HTTP 200.
It permitted the exact route, which returned HTTP 200; the publisher
marked the article restricted. The existing extractor rejected it
as `restricted-article`, yielding zero witnesses. No paywall access was
attempted. The source key, report version, matching thresholds, and
publication behavior were not changed. Observation at 09:03:58.561 UTC
is later than the 08:31:48.487 UTC edition cutoff and is not an as-of capture.

Four new regression checks bring the intake suite to 13: direct exact
recorded origin, disallowed/alternate URL refusal, robots and throttling,
and unchanged refusal for article redirects, restricted content and late
revision. An experimental redirect rule was unnecessary and was not kept.
No automatic rank, browser, merge, or deployment claim.
