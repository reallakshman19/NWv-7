# UpAhead alert notice comparison · batch 2

Read-only with respect to the live feed and Planner. The existing Identity V2
resolver receives only separately supported issuer bindings. Its input aliases
retain the original observation IDs/categories; alert and civic are projected
into one shadow notice class only for records with issuer linkage. No values
from an RSS item can authorize its own merge or cancel an issuer-bound notice.
Same-ID changes to timing or affected scope stay separate for revision review.

## Actual Dec 17 replay

Pinned snapshot b091b947001009af4d1bbd3c4930de94a4f5bee8, SHA-256
d6ea86699aca354fe41c37c912c21124e4ecab2df58a509b4b2cb61dfe3ca02d.

- Four frozen source rows rechecked: two Dec 17 wrappers and two Dec 3 wrappers.
  Both pairs are related, not confirmed: the Google News tokens differ, and
  neither row has a complete witnessed time and area or verified binding to
  an issuer notice. Neither pair is collapsed. Dec 3 is a useful separate
  lifecycle lead: the old notice resurfaced with a later publication clock;
  do not infer a new outage or expiry from that clock.
- [LiveChennai](https://www.livechennai.com/detailnews.asp?catid=18&newsid=85626)
  and [Spirit of Chennai](https://spiritofchennai.com/chennai-power-shutdown-today/date/2026-12-17/)
  both report Puzhal, 17 December, 10:00–15:00 IST. Direct articles corroborate
  the report, not the opaque row-to-issuer binding. The publisher article ID
  85626 is not a utility notice ID. No public issuer ID was verified.
- The direct reports for Dec 3 T. Nagar and Dec 16 Mangadu correctly remain
  separate from Puzhal.
- Controlled issuer-binding tests prove one notice across alert/civic,
  conflicting feeder/date/issuer separation, and cancellation stickiness.
  Controlled tests are not a verified positive for the live Chennai wrappers.

## Reproduce

```sh
git show b091b947001009af4d1bbd3c4930de94a4f5bee8:public/data/up_ahead.json > /tmp/upahead-alert-source.json
python scripts/replay_upahead_alert_notices.py --source /tmp/upahead-alert-source.json
python -m pytest -q scripts/test_upahead_alert_notices.py scripts/test_upahead_identity_v2_shadow.py
```

## Follow-up checklist

- [x] Frozen source and publisher-derived comparators, including competing dates.
- [x] External evidence comparison and shared Identity V2 shadow registry.
- [ ] Obtain attributable issuer evidence and exact alias-to-notice linkage
  for a novel positive. The public issuer query was CAPTCHA-protected.
- [ ] Before a live switch, run the actual producer and desktop/phone-width
  browser with both proven positives and separate controls, and verify saved
  Planner records unchanged. Do not enable or backfill on this draft.
