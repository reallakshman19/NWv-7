# The angles of a story

One module finds what each report adds to an event and who takes a position on it. Insight and the critique in Top Stories are its first two consumers. Both are switched **off**, so no page changes.

## What it does

`readAngles(reports, { lead, links })` in `src/services/storyAngles/` takes the reports of one event and returns:

- `base`: what the event itself is about. A plain report of the facts is the base, not an angle.
- `angles`: an **aspect** (impact, cause, official action, legal, diplomacy, economy, politics, security, reaction, outlook, background, people) or a **view** (against, for, denies, demands, warns). Each has the publisher's own words, the link, the separate publishers behind it and a trace.
- `leftOut`: copies, and reports whose join to the event is doubtful. Nothing from a doubtful join is shown.

A view needs a named speaker or body in the publisher's text. "Critics say" is no view, and a court's ruling is a legal act, not a view.

| File | Holds |
|---|---|
| `settings/angles.json` | Every wording and limit. Change it here, and raise `version`. |
| `settings/consumers.json` | The two switches. |
| `passages.js`, `aspects.js`, `views.js`, `kinds.js` | Sentences, aspects, positions, and the kind of report (news, analysis, guide, announcement), which stands beside the aspect. |
| `insight.js`, `critique.js` | The adapters. They only choose and present. |

It uses Insight's editorial frames (`config/insight_editorial_angles.json`) where its own wordings find nothing. `text.js` is a copy of the ranking core's file, because the app must not read that core before its ranking is connected.

## The switches

- **Insight** (`insight.on`): `distinctRankedAngles` returns the shared angles. Before it is switched on, raise the projection cache key in `scripts/publish_insight_story_first_reader.mjs`, and replay Insight's own stories. The measurement below uses Main's groups, not Insight's.
- **Critique** (`critique.on`): "Other views" in the Top Stories section. Breaking news, the newspaper and the other sections keep their present critique. It can only compare the reports a story carries. Today nearly every card carries one, so it pays only after the new ranking's grouping is connected (`story.eventReports`).

## Measurement, 1 January 2027

209 events from the saved editions, judged by hand from title and summary. 54 were for tuning from the start. Three further sets came from other days. Each was judged before any detector ran on it and scored once. The first two then became tuning sets.

First score of each unseen set, before any tuning on it:

| | 1st set (55) | 2nd set (50) | Last set (50) |
|---|---|---|---|
| Views shown that are right | 6 of 11 | 8 of 10 | 6 of 6 |
| Real views that were found | 6 of 16 | 7 of 21 | 5 of 13 |
| Aspects shown that are right | 12 of 24 | 6 of 17 | 5 of 15 |
| Real aspects that were found | 13 of 32 | 6 of 15 | 5 of 19 |

Old against new on the last set, first score:

| | Insight today | Insight adapter | Critique today | Critique adapter |
|---|---|---|---|---|
| Events with a real second angle where one is shown | 7 of 23 | 9 of 23 | 0 of 23 | 5 of 23 |
| Events that show an angle and have a real one | 7 of 20 | 9 of 17 | none shown | 5 of 10 |
| Views shown that are right | 1 of 1 | 7 of 7 | none shown | 7 of 7 |
| Real views that were found | 5 of 13 | 6 of 13 | 0 of 13 | 6 of 13 |
| Aspects shown that are right | 6 of 8 | 5 of 11 | not used | not used |
| Shown from a wrongly joined report | 1 | 1 | 0 | 1 |

How to read it:

- "Events that show an angle and have a real one" counts aspects as real too. The critique shows views only.
- Insight's present labels name no speaker and sometimes no aspect, so they were matched generously: a label counts for every aspect it can stand for, and the event itself was not counted against it.
- Today's critique found nothing in any of the 209 events, also when it was given every report. It looks for an objection in one narrow sentence form.
- Four faults were corrected after the last score: a protest in the card's own headline counted as an angle, the rule for two publishers never applied, speakers' names carried other words along, and "sentences to death" was no legal wording. With these, the last set gives 8 of 9 views right and 7 of 13 found, and 6 of 8 aspects right for Insight. That is no unseen result.
- **Views are ready to try. Aspects are not:** on unseen days about half of them are wrong.

Wrong joins are the grouping's, not the angles': 28 of 472 joined reports over the four sets. One angle from them still reached each consumer on the last set.

## Proposed targets

To be met on unseen days, by one judged set of at least 50 events:

| Measure | Target | Why |
|---|---|---|
| Views shown that are right | 95% | A wrong view puts words in somebody's mouth. |
| Real views that were found | 50% | A missing view only leaves today's state. |
| Aspects shown that are right | 80% | Insight prints the label as a heading. |
| Real aspects that were found | 40% | Same as for views, and the lead report still shows. |
| Events with an angle from a wrong join | at most 1 in 100 | It is worse than a wrong label. Fix it in the grouping. |

The critique waits only for views, Insight for both.

## Measure again

From the repository's folder, with `R="node --experimental-transform-types --no-warnings --import ./scripts/story-angles/loader.mjs scripts/story-angles/cli.mjs"`:

1. `$R groups --in EDITIONS --out groups.json --use unseen` reads the saved editions (see `docs/story-ranking/README.md`).
2. `$R sheet --groups groups.json --name new --count 50 --seed 7` writes a sheet. Judge it in `labels/new.labels.txt` **before** scoring. The format is at the top of `scripts/story-angles/sheets.mjs`.
3. `$R score --name new --failures` prints old against new and every failure.

All groups of the present unseen days but 28 are used, so a new unseen set needs new days.

## Later consumers, not switched

| Detector | Today | On the shared module |
|---|---|---|
| Collector, `ANGLE_PATTERNS` in `scripts/insight_json_contract.py` | Single words: "says" or "police" makes an official response | It is Python, so it would read the same `angles.json` through a small port, or drop its labels and let the app name them. Published labels would change. |
| Insight's `classifyAngle` in `src/insight/src/dedup/dedup.ts` | One label for a whole report, used to tell variants of a story from repeats | Takes the first aspect. What counts as a repeat would change, so Insight's clusters must be replayed first. |
| Following's `reportAngle` in `src/services/followingStories.js` | News, announcement, reaction, analysis or guide, from the headline | Keeps its five filters: the kind comes from `kinds.js`, and "reaction" from the views. Reports may move between filters. |
