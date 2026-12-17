# UpAhead identity: source-copy normalization, batch 1

Scope: only known copies of an identical publisher article in the UpAhead
display projection. This does not modify acquisition, saved Planner identities,
the raw snapshot, alert/lifecycle rules, or nonmatching listings.

## Checklist

- [x] Pin the original observations and negatives in
  `benchmarks/upahead/source-copies`. Each receipt includes the ref and SHA-256
  of the complete input snapshot. Dec 13 is an earlier edition of the same
  positive; it is not a blind positive from a different event.
- [x] At the UpAhead reader boundary, validate the exact observed Google News
  envelope variant and compare the primary opaque source token. Require
  identical non-transport content. Preserve both source records and expose
  verified link copies. Opaque unrecognized formats fall through. No redirects
  are fetched and the provider's undocumented envelope is not treated as a
  universal identity protocol.
- [x] Dec 17 actual snapshot/view replay: Trichy 2→1; Dec 17 shutdown 2→2,
  Origami 3→3 and HackerX 4→4 in this batch. All four same-slot distinct
  workshop controls stayed separate. Different wrapper primary tokens do not
  collapse merely because a title matches. Input data stays immutable.
- [ ] Future: compare distinct-source records under category-specific
  occurrence policies with official notice, organizer and session evidence;
  preserve suspicious repetitions without collapsing unsupported items or
  rewriting Planner entries. Add a novel real positive holdout for each
  admitted format. Browser/CI verification is tracked separately.
