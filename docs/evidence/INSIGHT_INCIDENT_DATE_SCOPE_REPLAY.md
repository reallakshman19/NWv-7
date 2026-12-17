# Incident date assertion and attachment replay

- Both occurrence-date paths now require an affirmative clause and an explicit attachment from the occurrence to the date, rather than accepting an arbitrary intervening predicate. The generic UpAhead calendar behavior is unchanged. Questions are still questions after article sentence splitting.
- **54 focused tests passed**: 38 node tests across parent-incident, weekday and cross-path scope suites and 16 Vitest witness tests. Controls cover denials, hypotheticals, later responder actions, explicit calendar and inferred inputs, timezone, and no transfer between exact report versions.
- Original DT Next bytes SHA-256 `dffb64a0fb8b2f6e84ccf480dedc5d00e711df3667b6c9f33a2c0d7b27270919`: the exact archived report version returns December 13 inferred, with occurrence binding still unverified. Ministry of Coal bulletin 2349197 SHA-256 `64e13a219a99a05e79b6f67f6c0e80c59b0a813aa3b171f79efdb6915ee65dbe`: the explicit path returns December 13 for Chinakuri No. 3. The newly fetched bytes are independent current positives and were **not** backdated into the fresh edition replay; no source body is bundled.

## New archived edition vs draft baseline

Archive commit `82479b01538f466731826e397d1621b870980f30`; cutoff `2026-12-17T12:59:27.219Z`; manifest SHA-256 `561d1d9d8adb6ae9e07c1eafec13f5f846e4fff26f3e901efc693bd02df10b49`. The candidate digest was `7fe347735d82aa11534ed3873ff9a6bb152521d783cf195dffdb583d519f0d01`.

- 5,768 time-eligible archived reports, 368 publisher relationship audit anchors and 104 candidate briefings. Used archived publisher edges without human membership labels, no live semantic retrieval or publishing.
- Shadow projection kept 74 groups, three source-supported incident cores and the exact same 75 grouped pairs. No new pair or removed pair; the 24 case-related rows identified by a title screen kept the same grouping. All candidate IDs, order, source links and detail pointers were preserved. Unchanged pairs are a regression check, not an independently labeled accuracy estimate.
- One erroneous occurrence date was removed. In the archived summary for article 71825423, December 16 qualifies a change in the reported toll, not when the incident occurred. The baseline incorrectly assigned it to the Chinakuri incident. This is based on archived input, not on retrieval of the full publisher original. The fixed parser leaves that occurrence date unknown; it does not copy in December 13.

## Reproduce

Run `node scripts/news-intelligence/replay-incident-date-scope.mjs 82479b01538f466731826e397d1621b870980f30 /tmp/after.json` from this draft. For baseline, run the same replay script from a checkout of `86340ca62688cb69bee8efd5237f94e8f444d8a2` that has fetched the archive commit; compare `pairs`, `dates` and `mining`. Use temporary output paths. This is a narrower candidate-date fix, not automatic occurrence binding, a one-card fix, a release, or permission to enable Venn date points.
