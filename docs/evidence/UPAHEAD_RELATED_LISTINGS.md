# UpAhead: optional Related listings

This is a display-only addition to Events and event cards in Suggested. It never changes event grouping, rank, visibility, expiry, or Planner storage. It does not reuse Insight's article-overlap or headline matcher.

A separate listing is linked only when the city, venue, event date and exact session time agree, and either there is a common explicit occurrence ID with an official source, or organizer and event title agree. Known conflicting organizers, occurrence IDs, sessions, or starts veto the link. An all-day listing needs official ID evidence on the same day; a range or unknown clock cannot stand in for a timed session. Never count publisher-local IDs, title similarity or tracking aliases as new evidence. A positive exposes original public HTTPS listings without offering to add them to Planner. Retained, publisher-supplied organizer names can pass from the raw snapshot into the existing display model without creating any identity keys.

Previously supported workshop review groups use the same disclosure styling but keep the explicit **not confirmed duplicates** label, every original link, and the existing individual **+ Plan this listing** action. No legacy grouping algorithm or save path was modified. Ordinary events and other categories without qualifying same-session evidence get no new panel.

## Evidence and limits

- The [actual December 17 snapshot](https://github.com/reallakshman19/NWv-7/blob/46a57107d1dcc150109885b17d8f919bc5b737de/public/data/up_ahead.json) SHA-256 is `1100da4337edeb1d4b167e1e9683cc864234bdb9b561b5ac1b5a42499c35ce91`. At its recorded acquisition clock, 86 current event records and 14 pending event records were checked. None carried organizer or official occurrence identity sufficient for a new cross-listing suggestion. Ten pinned archived editions from Dec 13–17 supplied the same negative control for the strict match. This is a measured absence of evidence, not confirmation that all listings are distinct.
- Positive and falsifier tests keep identical titles at a different venue, city, day, or session time separate. They also cover unsafe URLs, missing or conflicting identities, source revisions, and preservation of selected original workshop links. The synthetic browser controls are clearly isolated from real events; they do not claim a live match was found.
- The public snapshot is only consumed read-only in acceptance and is not rewritten or included in the draft patch.

Run:
```sh
npx vitest run src/services/upAheadRelatedListings.test.js src/components/up-ahead/UpAheadRelatedListings.test.jsx src/services/upAheadReviewGrouping.cert.test.js src/services/upAheadPlannerSuggestions.review.cert.test.js
node scripts/test_upahead_related_listings_browser.mjs PINNED_UPAHEAD_SNAPSHOT.json
```

**Local acceptance:** 24 focused tests and the existing lifecycle parity script passed; the production build and targeted ESLint passed. Linux Chromium 147 replayed the immutable snapshot at 1440 and 390 px: **84 Events cards and 24 Suggested cards**, with no speculative panels. In the separate synthetic control replay, both tabs retained four cards, two linked same-session listings and one unconfirmed workshop disclosure; the same-name later slot had no link. Expanding preserved the original URLs and list order, made no extra snapshot request, and left Planner bytes unchanged. That positive is a UI/logic control, not an actual booking or a live feed match.
