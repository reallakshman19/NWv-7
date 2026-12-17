# Compare source-bound physical facts in a private shadow

This diagnostic compares a report's own scoped evidence to authority outputs. It is not a grouping command and is not imported by Insight, Main, UpAhead or the publisher. It does not infer an event date from a publish time, treat a headline as evidence, fill missing unit numbers from nearby reports, or count two accounts with the same reporting origin as independent. One incident can have separate rescue, inquiry and relief coverage.

The existing explicit facility/date parser is reused. Two additional narrow sentence forms are inspected: a named company in the possessive form immediately preceding the named facility, and an unambiguous same-clause reference back to a single previously stated facility and unit. All match signals remain in the original report and carry a short clause digest. Conflicting sites, units and dates withhold the entire source scope rather than selecting one candidate. Both sides must explicitly establish the same mechanism, facility, unit and occurrence date; independent origins are a separate verified input, not inferred from differing website domains. The offline data owner supplies only authorized, verifiable article statements. No source-specific rules are installed in the matcher.

## Measured edition replay

Exact published pool digest and edition timestamp checked before use. Report versions include only observations eligible at their edition clock. Human-reviewed IDs identify the independent test subset, not accepted production evidence.

| Edition commit | Briefings | Reviewed anchors, plus new unverified anchor if present | Existing parser: explicit facility hints | Expanded parser: explicit facility hints | Exact dated incident memberships |
|---|---:|---:|---:|---:|---:|
| `5c2ee8d` | 96 | 22 | 3 | 3 | 0 |
| `46d2647` | 101 | 25 | 3 | 4 | 0 |
| `51c53ff` | 99 | 25 | 3 | 4 | 0 |
| `049131a` | 102 | 25 + 1 | 3 | 4 | 0 |

The later Main commit `e74afc5` still carried the same 14:14 Muscat Insight edition and does not count as a fifth held-out edition. Its public manifest digest matched the last measured live artifact. In the newest edition, 22 of the 26 candidate anchors lacked qualifying report-local incident facts and four supplied only incomplete facility evidence. 76 other briefings were screened with no same-facility hint; those are a coverage check, not an independently adjudicated false-positive estimate. No automatic grouping, rank movement or production change was performed.

The [Ministry of Coal bulletin](https://www.pib.gov.in/PressReleasePage.aspx?PRID=2349197&lang=1&reg=3) yields the dated facility/unit directly. Its [later Prime Minister’s Office update](https://www.pib.gov.in/PressReleasePage.aspx?PRID=2350573&lang=1&reg=1) previously yielded no scope; the additional reference binding now returns the same dated facility/unit. These are two government statements from the same publisher, not two independent votes. The human-observed source texts were fetched after the archived editions and correctly excluded at each archived clock. The broader day/site claim is insufficient to override [an early DT Next dispatch with differing mine names](https://www.dtnext.in/news/national/explosion-in-bengal-coal-mine-leaves-several-workers-injured). A separate [1958 DGMS recorded occurrence at the Chinakuri No. 1 and 2 pits](https://dgms.gov.in/writereaddata/UploadFile/Coal_2015.pdf#page=121) failed comparison as expected. The controls use bounded normalized input from the actual source (not labels admitted to the production engine).

## Reproduction and decision

Run `node --test scripts/news-intelligence/multi-fact-incident-audit.test.mjs` and `node scripts/audit_incident_fact_matches.mjs PRIVATE_SCOPE.json`. Supply `authorityReports`, `reports` and `referenceMs`. Each row has exact URL, publication and first observation clocks, at most eight statements, and explicit origin identity/verification status when known. Unknown origin, conflicting clauses, future observations, simulated or denied occurrences, reused publisher copies, different mechanisms and same-site incidents with different events or units are not accepted as independent matches.

Keep the live rollout off. Extra patterns alone did not recover the missing dated report facts. For the product, distinguish verified incident grouping from an optional, visibly tentative related-coverage view; do not bury or remove reports because they lack proof.
