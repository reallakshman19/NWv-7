# Insight weekday shadow: archived edition at the start of the run

Read-only shadow; no production ranking, group, default, or deployment changed. Archive `82479b01538f466731826e397d1621b870980f30`, produced at `2026-12-17T12:59:27.219Z`, which was the latest **published** manifest at launch, not a newly generated edition. Candidate pool SHA-256 `7fe347735d82aa11534ed3873ff9a6bb152521d783cf195dffdb583d519f0d01`. Baseline `3cee3c647ee42f261c915edd9cce3a08a2a37f25`; active-verb draft `d99492aaab1d9cc1bb3cb72f3f11ab11cec36e02`.

| Scope | Before | After | Interpretation |
|---|---:|---:|---|
| Publisher candidate pool | 104 briefings / 74 groups | same immutable input | No grouping or ranking recomputation claimed |
| Archived report universe | 5,768 | same | 366 exact pool-member reports; 67 matched broad incident wording; 14 of 67 mentioned a weekday |
| Stored local-offset publication stamps among the 67 | 0 | 0 | Archive's numeric publication clocks alone cannot justify inferring a source-local date |
| Balanced broad publisher audit | 0 inferred | 0 inferred | 28 target URLs, 10 distinct normalized publisher/relay hosts, at most 3 per host; not a full corpus test |
| Focused public DT Next originals | 1 inferred | 1 inferred | Six exact archive-member originals, matching raw bytes per before/after run; same retained candidate |
| Newly inferred dates / previous cutoff admissions | 0 | 0 | Withhold full automatic date weight |

## Coverage and custody

Read only public source endpoints; preserve robots rules, no login, paywall workaround or redirects. Reconcile the exact archive URL with its recorded original publisher URL (only the same canonical article and permissible www alias); compare variants against shared in-memory responses without persisting raw body text. An initial normalized-host-only check was discarded in favor of the exact original-host audit.

Broad collector dispositions: 6 parsed pages with no explicit facility witness; 5 unverified canonicals; 7 source unavailable; 2 restricted articles; 6 robots exclusions; 1 headline mismatch; 1 publication-date mismatch. These are not all parser negatives. The focused DT Next sample intersects the broad sample; don't add their denominators as distinct coverage. The focused run used the actual later acquisition clock. No observation was admitted back into the frozen publication.

## Review of every emitted candidate

[DT Next exact family-response article](https://www.dtnext.in/news/national/bengal-mine-blast-protesters-throw-bricks-at-police-personnel-as-anger-mounts-over-rescue-delay) yielded **December 13** on both heads from source clock `2026-12-14T16:44:15+05:30`; new raw SHA-256 `c157d3cbff1d4b3fbcf51a5b1e42ff6ed6b3de3bf7ef8404e80abf576bd08f52`, observed at `2026-12-17T14:35:51.863Z`. Monday is the family response, not the blast. The [Ministry incident bulletin](https://www.pib.gov.in/PressReleasePage.aspx?PRID=2349197&lang=1&reg=3) independently states Chinakuri No. 3 and December 13. Keep the publisher's date **inferred and unbound in the machine receipt**, despite this manual corroboration. A second exact-version byte capture, from earlier the same afternoon, independently reproduced the same baseline/draft outcome and was also too late for the frozen edition.

[DT Next's separate rescue account](https://www.dtnext.in/news/national/bengal-coal-mine-blast-53-workers-remain-trapped-toxic-gas-hamper-rescue-operations) reports the current Sunday blast as well as past and response material. The collector did not emit a candidate from this version; don't fill it from the adjacent PTI copy or count it as an automatic success.

**Decision:** zero new dates on this edition is a coverage result, not an accuracy result. Improve source-version custody by preserving actual local publication offset when directly available, not by assigning the publisher or incident an assumed timezone. A future shadow with verified originals and multiple newly emitted, independently reviewed dates is needed before any full automatic weight.
