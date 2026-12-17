# UpAhead session options in the reader (UA-06)

This draft adds a loopback-only review overlay. The ordinary build does not
fetch the review file, even with the query flag. An explicit preview build
still requires the query flag and a matching archived source clock. All
reviewed source rows must match the previously reviewed IDs, links, titles,
cities, venues, and slots. Incomplete, conflicting, stale or invalid proof
falls back to the ordinary reader; suspicious URLs do not replace listings.
The source feed, saved Planner contents and Main ranking are not edited.

The card shows one event, explicit IST times, visible registration choices,
and expandable links to the original listings. Grouped review cards cannot
write to Planner; unrelated standard cards still behave normally. The
organizer-corrected HackerX time does not extend the event after its end.
Origami has no invented closing hour.

## Verification

- [x] Compiled Linux Chromium at 1440 and 390 px, exact archived edition:
  Events shows one Origami and one HackerX card, with all five booking/listing
  links and seven original records. Four unrelated workshops stay separate.
- [x] Suggested shows one Origami card on the full archive. HackerX is outside
  the existing 24-item cap in that edition. An exact subset of the published
  event rows verifies both cards' options in Suggested; ranking was not changed.
- [x] Saved Planner bytes unchanged across Events, Suggested and reload.
  Preview cards have no automatic or manual write control.
- [x] Default build with query, preview build without query, stale proof, and
  non-HTTPS booking option preserve the original listings.
- [ ] Independent holdout edition, Windows Chrome acceptance, and production
  rollout. This preview is not deployed.

## Reproduce locally

In the checkout, extract the archived fixture and use the preview flag only for
the review build:

```sh
git fetch --depth=1 origin b091b947001009af4d1bbd3c4930de94a4f5bee8
git show b091b947001009af4d1bbd3c4930de94a4f5bee8:public/data/up_ahead.json > /tmp/upahead-archive.json
python scripts/build_upahead_session_preview.py /tmp/upahead-archive.json /tmp/upahead-review.json
VITE_UPAHEAD_EVENT_SESSION_PREVIEW=1 npm run build -- --outDir /tmp/ua-review
VITE_UPAHEAD_EVENT_SESSION_PREVIEW=0 npm run build -- --outDir /tmp/ua-standard
```

Serve both local builds and run
`node scripts/test_upahead_event_session_preview_browser.mjs /tmp/upahead-archive.json /tmp/upahead-review.json http://127.0.0.1:4191 http://127.0.0.1:4192`.
The browser harness supplies the immutable bodies while exercising the actual
app navigation, rendering, option links, and storage. The dedicated pull-request
workflow reproduces this without writing any published data.
