# UpAhead: dated shutdown expiry

The archived Dec 17 edition carried two Dec 3 Chennai shutdown listings because
the RSS publication clocks were refreshed while the original headline date
remained unchanged. The independent [Dec 3 article](https://www.livechennai.com/detailnews.asp?catid=64&newsid=85173)
confirms the past outage date. RSS headline evidence alone does not establish an
exact hour or official identity.

- [x] Recognize the publisher's explicit single-day Chennai shutdown headline
  format only for the matching publisher, HTTPS host, city and alert categories.
- [x] Cap expiry at the next midnight in Chennai when only the day is known.
  An earlier expiry still wins. Structured windows retain priority. No event
  timing, issuer authority, date on a saved reminder, or duplicate identity is
  inferred.
- [x] Apply in the rolling producer and browser fallback so a stale published or
  cached copy cannot reappear merely because the article clock changes.
- [x] Replay commit `b091b947001009af4d1bbd3c4930de94a4f5bee8`, full snapshot
  SHA-256 `d6ea86699aca354fe41c37c912c21124e4ecab2df58a509b4b2cb61dfe3ca02d`.
  Producer active records: 137 → 135; the remaining 135 rows matched byte-for-byte
  after common JSON serialization. The Dec 17 pair and separate safety item
  remained visible; no deduplication is asserted.
- [x] Candidate compiled browser replay at 1440/390 px (Linux Chromium): no old
  cards in Alerts or Civics, 2/1 current cards respectively, one safety alert, and
  saved Planner storage unchanged. The independent city feeds were unavailable
  in this test to exercise the legacy fallback.
- [ ] Windows Chrome, live deployment and issuer binding of the Dec 17 pair:
  not verified here.

For repeatability, extract the pinned publisher blob with
`git show b091b947001009af4d1bbd3c4930de94a4f5bee8:public/data/up_ahead.json`. The
browser script accepts that file and a compiled preview URL. Its optional third
argument, `2`, asserts the original bug on the baseline build (two old Alerts
and one old Civics card). Run the focused Python and Node lifecycle checks from
the UpAhead Refresh workflow.
