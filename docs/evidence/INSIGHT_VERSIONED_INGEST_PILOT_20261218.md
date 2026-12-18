# Private versioned article intake pilot

This is an opt-in producer test, not a scheduled production feed, deployment
or reader change. Acquire a fresh private ledger, run the bounded capture
before sealing the edition, then supply the exact manifest/pool and the
independently pinned capture digest to the publisher's isolated shadow.
No outside late evidence or reviewed proof applies on this lane.

* Select up to 40 new source versions across a configured HTTPS publisher
  roster. The selection does not read headlines, incident labels, or rank.
  It balances across publisher families and retains the existing public
  fetch limits, restrictions and source clocks.
* Retain a short incident evidence span, content digest, report version
  key, exact canonical URL and observation clocks. Do not retain full
  article HTML. Facility-only receipts are not incident evidence.
* A capture batch must be sealed before the replay edition cutoff. Re-check
  publisher clocks and the exact report key against the as-of source version.
  Do not use an earlier receipt for a changed revision. Raw spans remain
  private. The ordinary matching rules, ranking and publication are unchanged.

## Observed pilot

Ten publishers, four recent reports each, 40 actual requests/work items
selected, no manual matches. The allowed publisher list was explicit. From
06:19:34.593 to 06:20:15.520 UTC, 34 were unavailable through the existing
public adapter. Six got a more specific rejection: three headline mismatches,
one unverified canonical route, one without canonical structured version
clocks, and one without a matching archived clock. Zero witnessed paragraphs
or dated-unit admissions. No duplicate-reduction claim.

The Pages reader still pointed to the already tested 05:31:37.282 UTC
edition, digest 8c86fe430526d85b00111bdc182cd68a2834cae339e795606307d422062f07e2.
The actual publisher refused to use the later intake against that archive;
no shadow receipt was emitted. The pilot receipt SHA256 is
ac2172d54828620919b220395c7010dd637f0c758d7861e2cdf86677ad82bea4.
A genuinely new edition whose cutoff follows a successful capture remains
unverified. Six focused controls cover balanced selection, strict capture,
late cutoff, exact version changes, duplicate/partial evidence, and
private file custody.

## Private replay switches

Capture with `scripts/news-intelligence/capture-ingest-article-evidence.mjs`
and `--store`, `--manifest-sha256`, `--out`, `--hosts`. Supply that receipt
via `--cnie-ingest-capture-ledger` and `--cnie-ingest-capture-sha256` to the
pinned publisher shadow, with production publication off. Do not weaken
canonical, timing, or evidence rules merely to raise coverage.
