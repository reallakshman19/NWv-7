# Civic publisher/browser replays

Both city JSON files are frozen copies from the scheduled Civic publication
run [47461195809](https://github.com/reallakshman19/NWv-7/actions/runs/47461195809).
The captured collection timestamp is 2026-12-05T01:26:30.913Z. They are
test inputs, not a source of production notices. The Muscat snapshot has
the eight interval/route records attributed to Oman Observer article 1200597.
Chennai includes a published Maalai Malar electricity outage with IST timing.
Synthetic amended, postponed, and cancelled notices in tests are explicitly
controlled data, not claims that these incidents took place.

Replay with `node --test scripts/civic/*.test.mjs` and
`npm run build && node scripts/civic/browser-smoke.mjs --real-snapshots`.
The separate default browser smoke controls independent city failure,
checked-empty sources, revision, cancellation, and Planner isolation.
