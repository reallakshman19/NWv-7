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
