# Article witness capture (draft shadow)

The collector is a bounded read-only acquisition step. It takes explicit reports
from the as-of source ledger and an operator-reviewed list of exact public HTTPS
publisher hosts. It checks robots directives, canonical article identity,
headline agreement and publication metadata, and refuses login/paywall material,
unknown redirects and oversized responses. Publisher article markup/metadata
is parsed with scripts and resource loads disabled. It stores a short
incident-bearing text span, URL, feed-version key, page digest, observed time
and publication time, not the page or full article body.

A facility-only observation is not an assignment. Only a single explicit
facility **and** unit **and** occurrence date can enrich an exact report's parent
frame. The publication date never substitutes for incident date. Competing
sites, units or dates withhold the body witness. Existing independent publisher,
corroboration and no-split checks remain in force. No reviewed Asansol mapping
or article URL is special-cased in production code.

## Private shadow run

1. Supply reports projected from the authoritative source ledger (preserve URL,
   title, summary, firstObservedAt, publishedAt, metadataKey and originalUrl).
   Provide exact publisher hostnames after checking access. Do not add an
   alternate URL to get around a publisher's restrictions.
2. Run `node scripts/collect_news_article_witnesses.mjs REPORTS_JSON HOSTS_JSON PRIVATE_WITNESSES_JSON`.
3. On a **private copy** of the producer store, run the existing publisher with
   `--store COPIED_STORE --source PINNED_RANK_SOURCE --output PRIVATE_BASELINE_DIR
   --cnie-shadow-output PRIVATE_SHADOW_JSON --cnie-active-limit 300
   --cnie-source-witnesses PRIVATE_WITNESSES_JSON`. If desired, keep a separate
   disposable shadow cache. Sources collected **after** the edition clock are
   not eligible for the archived edition. An incidental newer article version
   is not evidence as of an older snapshot.
4. Compare the baseline and witness projection. Only the shadow JSON carries
   the proposed reader cards. Reader output retains its old grouping, and Main
   ranking and source/detail/rank custody must not change. The live switch
   cannot be combined with the article-witness input.

## Recorded development result

Pinned published edition: main snapshot 51c53ff96dd3fa11d63c24cc60713f108b9aafb2,
99 briefings, 70 existing groups. The six cards shown at ranks 2–7 contribute
23 distinct rank-anchor URLs found in that edition's exact source ledger. The
approved-domain acquisition found 1 facility-only observation, 0 dated-unit
observations, 6 restricted articles, 7 unverified canonical matches, 7 without
an explicitly bound facility in the permitted body, 1 unavailable source and
1 unverified publication date. No newly captured record was published or
backdated. Older reviewed-label replays reaching one card are not automatic
publisher results. Automatic six-to-one and a real fresh-edition browser pass
remain open.

Locally, 11 article capture/custody tests and 13 existing parent incident tests
pass. A regression caught a same-site title with no unit swallowing the
explicit unit in its own lead; source-local mention dedup now preserves that
unit and its witness instead of accepting an incompatible article unit.
