# Past weekday evidence for Insight

The shared calendar parser in `src/utils/dateExtractor.js` now exposes a strict past-occurrence weekday path. Existing UpAhead callers, relative-date behavior and publication/planner policy remain unchanged. No feature flag or production workflow changed.

## Evidence boundary

- Only an occurrence-bearing past clause (for example, an explosion said to have occurred on a weekday) can supply a relative date candidate. Do not infer an event date from the day of a visit, rescue update, review or planned action.
- Use the original publisher timestamp's numeric offset and its local calendar day. Abstain if missing, ambiguous, UTC-only without a local offset, or mixed with competing weekday/date candidates. Calendar arithmetic does not use the machine timezone. Plain same-day weekdays without explicit prior-week wording remain unresolved.
- Capture only after original article URL, headline, explicit offset, and publication/version checks. The receipt preserves clause and page digests and the observation clock. A word in one wire copy never supplies evidence for the other.
- Shadow reports count admitted `pastWeekdayCandidates` separately from verified `articleWitnessCount`. The new receipt cannot place a report in an incident group, supply a confirmed Venn-date match, or enter an earlier frozen edition.

## Local evidence

Focused tests cover the existing relative-date fixture, upcoming Sunday, explicit date, the past Sunday case, offset midnight and year rollover, competing scope, missing clock, and no wire/date transfer. Real-source check: [original DT Next report](https://www.dtnext.in/news/national/bengal-mine-blast-protesters-throw-bricks-at-police-personnel-as-anger-mounts-over-rescue-delay), page SHA-256 `aa79bdd35d4f1ec32841d75f671d0a5f6df9a18c3dc2a8ced7ba0c7c87cd8af0`, captured `2026-12-17T13:44:22.826Z`. The structured body concatenates sentences in places; extraction uses a bounded sentence splitter that does not assume spaces after punctuation. Its reference day **2026-12-14** gives **2026-12-13** as an **inferred, unbound candidate**. It gives **0 verified dated incident witnesses** and **0 candidate receipts eligible** at the prior 101-briefing edition cutoff. The [specific ThePrint version](https://theprint.in/india/bengal-mine-blast-protesters-throw-bricks-at-police-personnel-as-anger-mounts-over-rescue-delay/3125966/?amp=) does not contain the Sunday clause. The capture command did not confirm that AMP URL's canonical match, so did not admit a candidate; the same-wire negative is also checked by a synthetic fixture.

Run `node --test tests/insight-past-incident-weekday.test.mjs`. The separate issue of binding this date to a unique occurrence remains unresolved; do not promote an unbound candidate by juxtaposing a document with an official bulletin.
