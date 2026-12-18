# Insight: separate original publication, revision, and capture clocks

Draft #315, private ranked replay only. No change to Main, ordinary
published Insight, UpAhead, output paths, or edition timestamps.

- Preserve the archived feed timestamp in the archived report identity.
  Record the publisher-declared first-publication and last-modification
  clocks separately, alongside the actual capture time.
- Bind the candidate to an exact publisher URL and matching structured item.
  The feed may match the revision clock rather than first publication.
  Even a matching first-publication clock does not admit a publisher
  revision newer than the archive's first observation. Contradictory
  clocks, non-canonical routes, restricted articles and mismatched
  capture hashes fail closed. Matching metadata does not establish
  identical historical page bytes.
- A relative weekday must independently resolve to the same occurrence
  date from both publisher-local clocks. Recovery/protest dates do not
  qualify. There is no paid, mirrored, or reviewed-story fallback.
- Three bounded workers may capture publisher groups concurrently.
  Each origin stays within one worker and retains its original host cap.
  Decision and coverage audit now separates ranked leads from alternates.
  The ranking selector still requires two independently supported visible
  leads for the same incident. Two alternate links do not satisfy it.

## Replay basis

The real publisher capture/admission module was run against the exact
04:32 Muscat edition and its archive ledger and ranking pool, with no
manual story labels. Independent authority came from the already
implemented publisher-source intake adapter on fresh captures. This
is a direct module replay; a full publisher-script replay was not run for this revision. Build and
regressions will be checked separately in GitHub CI. Archived manifest SHA-256:
`1f1f1d4ec22f8e92daa7134a4b160fca1a64d71209f3d592436cb0c50ad78cfd`.
A fresh Pages read matched it. Main snapshot SHA-256:
`65d875412a280ebf3626a21b59bc1b525ff711f59d267ab30587c29c92e34a9d`.
48 local focused and regression tests passed.

## Result

33 report anchors requested using three bounded publisher workers. Ten were
bound to an admissible publisher clock. Both target clock corrections worked
on the real pages (NDTV 12470550 and BusinessLine 71813008); neither satisfied
the full article-local incident proof. The first yielded no qualifying
explicit facility clause; the second did not bind the exact unit and date
together. They were also alternates, not visible leads.

| Asansol slot | Required lead URLs | Verified | First blocking result |
| --- | ---: | ---: | --- |
| 2 | 1 | 0 | Canonical route unverified |
| 3 | 1 | 0 | Restricted article |
| 5 | 1 | 0 | Canonical route unverified |
| 7 | 1 | 0 | Restricted article |
| 8 | 1 | 0 | Archived and current headline did not match |
| 10 | 1 | 0 | Conflicting publisher clocks |

One article witness, zero incident claims, zero attachments and no call to
the ranking selector. Six visible Asansol cards stayed six; 119 original
briefings and the ten ranked IDs were preserved. No merge, deployment or
production refresh. These outcomes are scoped to this edition, not a
general duplicate accuracy estimate.

[Machine-readable replay](./INSIGHT_SEPARATE_SOURCE_CLOCKS_20261218.json).
