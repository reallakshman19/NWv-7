# UpAhead event sessions: proof before reader adoption

A listing may represent a physical event, an employer ticket, a candidate route
or a mirror. The same title/venue/clock is not authority to collapse them.
This batch feeds an independently reviewed alias register into **existing
UpAhead Identity V2** in shadow. One event can expose multiple registration
actions. The review preserves every original listing and outbound destination.
Unbound, conflicted or changed observations do not inherit a reviewed identity.

| Published replay | Existing observations | Shadow sessions | Evidence |
|---|---:|---:|---|
| The Midnight Circle at Origami | 3 | 1 | All three listings point to booking pages for the same Dec 18 20:30 IST session. Retain District, SortMyScene and AllEvents. Published end times disagree, so leave end blank. |
| HackerX Chennai (AI) | 4 | 1 | Aggregator routes converge on employer Eventbrite ID 1980428996440. The organizer links that ID and separately gives a candidate waitlist. Use 18:00–21:00 IST from the organizer; the conflicting feed clock remains visible in evidence. |
| Four Gourmet Pulp workshops | 4 | 4 | Same venue/start but distinct listings and productions. No inferred group. |
| All published event rows | 84 | 79 | Only the two reviewed groups collapse. This is not a live-app result or an independent holdout. |

## Checklist

- [x] Pin complete public Dec 17 edition by Git commit and SHA-256; store source
  listing and outbound booking custody in the fixture. No network during replay.
- [x] Preserve employer/candidate and vendor actions without assuming current
  availability or equivalence of ticket terms.
- [x] Verify changes in time, venue, city, explicit session and title break old
  bindings. A raw feed cancellation cannot cancel a verified organizer session.
- [x] Compare exact archived input through the shadow resolver.
- [ ] Wire the evidence-backed card and option display into Events and Suggested
  behind an opt-in preview, run browser journeys, and verify saved Planner parity.
- [ ] Adjudicate unseen edition(s) before a product decision. No live publisher,
  Planner migration, Main ranking change or deployment in this batch.

Replay: `git show b091b947001009af4d1bbd3c4930de94a4f5bee8:public/data/up_ahead.json > frozen.json`,
then `python scripts/replay_upahead_event_sessions.py frozen.json`.
