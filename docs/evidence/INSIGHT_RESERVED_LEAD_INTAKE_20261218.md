# Reserve capture slots for revised visible leads

Draft #315, private collection only. A separately pinned **prior** reader
manifest supplies the exact URLs of visible leads. The incoming acquisition
ledger must be newer. A source qualifies for a reserved slot only if that
same report URL has a version first observed after the prior edition, in
the normal two-hour intake window and on the approved publisher roster.
Alternates, unchanged versions, guessed URL aliases and titles do not get
priority.

Reserve up to ten of the forty slots; keep the eight-per-publisher-family
cap across both buckets. Return unused reserved slots to the round-robin
publisher allocation. This does not change Main ranking, incident matching,
admission clocks, publication or browser state. Inputs without a prior
manifest keep the old allocation. For collection between acquisition and
edition sealing, add `--prior-reader PATH --prior-reader-sha256 SHA256`.
The sealed receipt still cannot be used on a cutoff before its seal.

## Verification

Nine tests passed: six existing controls plus the three tests for shared
caps and uniqueness, stale/future/non-roster/alternate exclusions, and
the prior edition's bytes and cutoff.

The 09:31 Muscat reader (manifest SHA256
`8c86fe430526d85b00111bdc182cd68a2834cae339e795606307d422062f07e2`)
and 12:31 Muscat acquisition ledger (archive `f5cce16b`) supplied the
real inputs. With the same publisher roster and 40-slot cap as the
previous pass, exactly one eligible revised lead was prioritized:
The Hindu day-by-day Asansol update, article 71821337. The other five
carried-forward lead versions did not take reserved slots. That one
target was not in the original ordinary sample.

The actual public collector marked the reserved target unavailable.
Overall: 34 unavailable, 4 unbound archive clocks, 2 headline mismatches,
0 captured evidence records, 0 dated-unit witnesses. The receipt closed
at 08:55:32.650 UTC and is later than the 08:31:48.487 UTC archive.
Consequently there is no new automatic ranking replay or browser claim.
Receipt SHA256
`653775e329fe940bf6eaaa4b56b3f12c3f0c92267c293a5f3506a90ad1a6c079`.

A separate single request with the same public adapter headers confirmed
the reserved publisher's robots.txt URL returned HTTP 301. The strict
reader does not follow redirects and stops at that check. The article
itself was not evaluated in the diagnostic; no inference about its
accessibility or content was made.
