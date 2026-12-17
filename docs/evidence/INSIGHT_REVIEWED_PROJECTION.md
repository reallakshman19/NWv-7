# Insight: exact-edition acceptance for reviewed incident grouping

Scope: the 14:14:07 Muscat ranked edition with **359 ranked reports, 101 eligible briefings and 71 original issue groups**. This is the snapshot that was still on Pages at the time of the owner's report. The pinned build is in INSIGHT_REVIEWED_PROJECTION_EXPECTATIONS.json. The manifest and candidate bytes are verified independently before running. The older 102-briefing snapshot with the same rank clock is not substituted.

## Why five cards remained

The published producer did not enable source-supported incident identity. Within a reviewed replay the current authority code is also all-or-nothing: an unverified BusinessLine briefing was already an *alternate* under a verified legacy lead and prevented its entire legacy group from merging. It has publisher custody and agency credit, but no accepted exact incident proof. The [Ministry of Coal incident record](https://www.pib.gov.in/PressReleasePage.aspx?PRID=2349197&lang=2&reg=48) establishes the parent event, not every report's membership.

The candidate keeps independently reviewed identity separate from presentation. With consented, supplied verified identity in an isolated test, a previously subordinate unverified briefing can be retained only when its original lead has verified identity, the same verified identity has a strict majority (at least two verified briefings) in that group, no competing or ambiguous anchor exists, and the prior alternate shares a majority of report URLs with the original lead. A distinct verified legacy group must independently vote for the same incident. The unverified briefing contributes no identity vote or ranking position. Readers see it under “Previously linked coverage · not verified,” with its own original detail. No new claim or source union is created. A stable existing briefing ID keys the display group; the incident ID remains separate.

## Results

| Check | Result |
|---|---|
| Published baseline | 5 Asansol cards |
| Strict whole-group projection with previously reviewed evidence | 2 |
| Candidate reviewed projection | 1 |
| Briefing IDs, detail files, ranked anchors, original member URLs and evidence scores preserved | 101/101 |
| Outside the seven previously reviewed legacy groups | 75/75 old group IDs unchanged, no incident identity assigned |
| Retained under one card | 25 reviewed briefings; 1 explicitly unverified prior alternate, still individually readable |
| Top story positions | 10 after backfill |
| Production | No live write, switch, deployment or acquisition change |

No examples from the audit ledger are loaded by the live producer. The optional companion projection is wired only to explicitly isolated producer shadows. The exact-edition acceptance supplies external reviewed evidence; it does not prove the automatic resolver can create the same evidence. The default production lane stays off. Across the available labelled incident sets, negative controls cover unknown primary lead, competing/ambiguous anchors, insufficient direct overlap, insufficient verified majority, and personal weights attempting to promote an unverified companion.

Run against the pinned publication directory (with its original detail files):
```sh
node scripts/news-intelligence/check-reviewed-incident-edition.mjs EDITION_DIR docs/evidence/INSIGHT_ASANSOL_SOURCE_AUDIT.json docs/evidence/INSIGHT_REVIEWED_PROJECTION_EXPECTATIONS.json
node scripts/insight-story-first/reviewed-projection-browser-replay.mjs EDITION_DIR docs/evidence/INSIGHT_ASANSOL_SOURCE_AUDIT.json docs/evidence/INSIGHT_REVIEWED_PROJECTION_EXPECTATIONS.json
node --test scripts/test_insight_incident_authority.mjs tests/insight-related-coverage.test.mjs
```

Linux Chromium replay at 1440 px and 390 px passed on the reconstructed candidate mounted in the actual Insight route. Each viewport kept ten cards; the unverified briefing opened with its warning and exact detail file. No page exceptions or horizontal overflow. The real personal-ranking validator accepted the candidate and recency-only ordering could not promote the unverified alternate. These are isolated browser tests, not Windows Chrome or production acceptance.

## Automatic producer replay on frozen reader bytes

The published manifest checksum and pool checksum, both clocks, preference fingerprint, ranking version, and original card IDs are checked before mounting the reader pool in the producer shadow. This matters: a rebuild at the same clock kept 101 briefings but changed 41 group assignments by position compared with the published pool, so rebuilding the reader cannot substitute for replaying the edition.

The reader-specific resolver, not the general consumer-shadow registry, now runs for this test. It consumes the archived source ledger without the reviewed labels. All original briefing IDs, detail files, rank anchors, and member URLs are compared both before and after. Test evidence only; the pinned pool is never read by the live publication path.

Dated source clauses can bind a named facility across a location phrase and retain an explicitly printed month/day without inferring a year. An incompatible date still blocks verification. A later rescue/update date is not the incident date. A phrase about another distance or hour is not treated as a different incident, while an explicitly different site or incident is. The mention cache key changed so archived extracted scopes are not silently reused.

In the frozen ledger, 5,698 retained source records were eligible, but neither of the two independently located original Ministry releases was present at the edition clock. No source was backdated or added. This is why resolving the remaining core split needs acquisition of source-local dated facts rather than a looser title or similarity threshold.

```sh
# Use copied store and output paths outside public/. No incident publication flag.
node scripts/publish_insight_story_first_reader.mjs --store COPIED_STORE --source PINNED_RANK_SOURCE --output PRIVATE_BASELINE --cnie-shadow-output PRIVATE_RECEIPT --cnie-active-limit 300 --cnie-pinned-reader-edition READ_ONLY_PUBLISHED_EDITION --cnie-retain-unverified-companions 1
```

| Frozen automatic replay with no manual labels | Original resolver | Candidate resolver |
|---|---:|---:|
| Visible Asansol cards (one required) | 5 | 4 |
| Automatically assigned reviewed incident briefings | 18 of 26 | 18 of 26 |
| Verified cores among those briefings | 3 (2 / 3 / 13) | 2 (3 / 15) |
| Unrelated candidate briefings assigned to a core | 0 of 75 | 0 of 75 |
| Main rank order | unchanged | unchanged |

This is a real improvement in the automatic test, but the one-card acceptance remains failed. Dated parsing narrowed the disagreement; it did not supply membership evidence for the eight unresolved briefings or establish that the two remaining cores identify one dated occurrence. This benchmark is not authorization to ship less conservative matching. No public data was written.
