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
- **Critique** (`critique.on`): "Other views" in the Top Stories section. Breaking news, the newspaper and the other sections keep their present critique. It can only compare the reports a story carries. Today nearly every card carries one, so it pays only while the new ranking is on. Cards of the new ranking carry their joined reports (`newsEvidenceRows`) and what each join rests on (`eventLinks`).

## First measurement, 1 January 2027

209 events from the saved editions, judged by hand from title and summary. 54 were for tuning from the start. Three further sets came from other days. Each was judged before any detector ran on it and scored once. The first two then became tuning sets.

First score of each unseen set, before any tuning on it. This is the module itself, which knows from the grouping which joins are doubtful. The adapters did not, so their rows below differ:

| | 1st set (55) | 2nd set (50) | Last set (50) |
|---|---|---|---|
| Views shown that are right | 6 of 11 | 8 of 11 | 6 of 6 |
| Real views that were found | 6 of 16 | 7 of 21 | 5 of 13 |
| Aspects shown that are right | 12 of 25 | 6 of 20 | 5 of 15 |
| Real aspects that were found | 13 of 32 | 6 of 15 | 5 of 19 |

Old against new on the last set, first score:

| | Insight today | Insight adapter | Critique today | Critique adapter |
|---|---|---|---|---|
| Events with a real second angle where one is shown | 7 of 23 | 9 of 23 | 0 of 23 | 5 of 23 |
| Events that show an angle and have a real one | 7 of 20 | 9 of 17 | none shown | 5 of 10 |
| Views shown that are right | 1 of 1 | 7 of 8 | none shown | 7 of 8 |
| Real views that were found | 5 of 13 | 6 of 13 | 0 of 13 | 6 of 13 |
| Aspects shown that are right | 6 of 9 | 5 of 11 | not used | not used |
| Shown from a wrongly joined report | 1 | 1 | 0 | 1 |

How to read it:

- An angle from a wrongly joined report counts as wrong in "shown that are right", and has its own row as well.
- "Events that show an angle and have a real one" counts aspects as real too. The critique shows views only.
- Insight's present labels name no speaker and sometimes no aspect, so they were matched generously: a label counts for every aspect it can stand for, and the event itself was not counted against it.
- Today's critique found nothing in any of the 209 events, also when it was given every report. It looks for an objection in one narrow sentence form.
- Four faults were corrected after the last score: a protest in the card's own headline counted as an angle, the rule for two publishers never applied, speakers' names carried other words along, and "sentences to death" was no legal wording. With these, the adapters get 8 of 10 views right on the last set and 7 of 13 found, and 6 of 8 aspects right for Insight. That is no unseen result.
- **Neither is ready to switch on.** The critique showed 8 views on the last set. 7 were right, and one came from another story, in 1 event of 50. Both are short of the targets below. Of the aspects, more than half were wrong.

Wrong joins are the grouping's, not the angles': 28 of 472 joined reports over the four sets. One angle from them still reached each consumer on the last set.

## Measured again on the tuned ranking, 1 January 2027

The ranking core joins reports differently since its tuning (grouping settings 4), so the angles were measured again, with unchanged angle settings. 120 events that no earlier set holds were judged before any detector ran on them, and scored once: `fourth` (48 events, all that were left of the unseen days) and `fifth` (72 events, from the days the ranking was tuned on; no angle rule was ever tuned on them).

| | Insight today | Insight adapter | Critique today | Critique adapter | Target |
|---|---|---|---|---|---|
| Views shown that are right | 2 of 3 | 23 of 28 (82%) | none shown | 23 of 28 (82%) | 95%, **not met** |
| Aspects shown that are right | 5 of 21 | 10 of 23 (43%) | not used | not used | 80%, **not met** |
| Events with an angle from another story | 2 of 120 | 1 of 120 | 0 of 120 | 0 of 120 | 1 in 100, met |
| Real views that were found | 5 of 35 | 20 of 35 | 0 of 35 | 20 of 35 | 50%, proposed |
| Real aspects that were found | 3 of 81 | 10 of 81 | not used | not used | 40%, proposed |
| Events with a real second angle where one is shown | 6 of 61 | 25 of 61 | 0 of 61 | 18 of 61 | |

- **Both switches stay off.** The better grouping solved the third target: wrong joins are 11 of 244 reports, and almost none reaches a reader. The first two fail because of the wording rules, not the joins.
- Wrong views are mostly an organisation that only reports or acts: a tribunal that "rejects" a plea, an astronomical society, an anti-corruption office that questions a politician, "Iran retaliates".
- Wrong aspects come from a word that carries the event itself ("trade deal talks" as diplomacy) or from a passing mention.
- The same reader wrote the module and judged the events. Somebody else should check part of them.

## The critique update, 2 January 2027

Settings version 2. It works on the faults of the measurement above, for views only:

1. **Safe joins.** The critique now gets the joins and their reasons from the new ranking, so a report that only a name or a country ties to the story gives no view, unless it shares enough words (`weakJoins`). Over the 329 judged events the new word count lets in 20 reports of the right story and none of a wrong one.
2. **Real speakers.** A court, a tribunal, a newspaper, a weather office, a plea, a crowd or a thing is no speaker (`notSpeakers`, `notAlone`, `roles`, `notAtStart`). Protesters, farmers and the like count only for what they demand (`demanding`). Advice to the public, a greeting and a vow that threatens nobody are no positions.
3. **Nothing twice.** The critique leaves out a view that the card's own headline already gives (`sameAsHeadline` in `consumers.json`), and a capital counts as its government (`sameSpeaker`).
4. **More wordings.** "hails", "claims were fabricated", "tells X to", "does not amount to", two speakers in one sentence, and a sentence that goes on after a semicolon.

On the 329 judged events, all of which were used for this tuning, so **this is no proof**:

| | Before | After |
|---|---|---|
| Views found by the module that are right | 75 of 86 (87%) | 88 of 90 (98%) |
| Real views that were found | 67 of 105 (64%) | 83 of 105 (79%) |
| Views that the critique shows that are right | 85 of 97 (88%) | 65 of 67 (97%) |

The critique shows fewer, because it leaves out what the headline says. So measure "real views found" on the module, not on the critique.

**Still to do:** a fresh test on about a week of new editions, at least 100 events, judged before scoring. Until then the switch stays off.

## Insight's labels, 2 January 2027

Most wrong labels told the event again, or came from a word in passing. Three changes, all in the settings:

1. **Not the event again** (`insight.event` in `consumers.json`). Impact, diplomacy, security, outlook, economy and politics show only from another report's headline, and only when the card's own report does not speak of them. Security never shows. Tolls are the event, not an angle on it.
2. **Not in passing** (`passing` in `angles.json`). In a headline, what stands after "after", "amid", "despite" and the like is the occasion, not the news. Cause, outlook and background are still read from the whole headline. Several wordings got exceptions (`not`).
3. **Stronger proof.** A label already needed a headline or two publishers. The six above now need a headline of a report other than the card's own.

On the 329 judged events, all of which were used for this tuning, so **this is no proof**:

| | Before | After |
|---|---|---|
| Insight's labels that are right, all six sets | 56 of 83 (67%) | 54 of 60 (90%) |
| The same, on the 120 events of the last fresh test | 10 of 24 (42%) | 10 of 12 (83%) |
| Real aspects that were found | 56 of 178 | 55 of 178 |

Insight shows about a quarter fewer labels. The fresh test on new editions covers these labels too. Insight's own stories still have to be replayed before its switch is a question.

## The critique popup, 2 January 2027

On a device where "Try the new story ranking" is on, the speech-bubble button of every Top Stories card reads "Critique" and opens that story's critique: the headline, then who takes a position, in the publisher's words, with the link. With no position it says so and lists the other reports.

- It works beside both rankings. `loadNewMainLists` also returns `withReports(story)`, which finds the story's event in the new ranking's groups and hands over the other reports and their joins.
- It reads the shared angles although `critique.on` is false, because only the device's own switch shows it. `critique.on` is the switch for everybody, and waits for the fresh test.
- Breaking news, the newspaper and the other sections keep their "Other views" button.
- On the edition of 2 January, 02:57 UTC, 13 of today's 25 Top Stories get a critique, and 3 more have other reports to list.
- On the edition of 06:06 UTC it was 7 of 25, and 5 more with other reports. Under the new ranking it was 1 of 25, and 7 more with other reports: there an event has one card, where today's ranking shows seven cards of the same event.
- Found on the live page that day: a verb with a capital in a headline ("Democrats Drop ...") went into the speaker's name. `notInName` now holds more such verbs.

## Views from related stories, 2 January 2027

With the new ranking an event has one card, and the popup often had nothing to show. `related.js` adds up to three positions from other stories of the edition on the same wider matter, under the heading "Views from related stories", with a line that they may not be about this report.

- A conflict: the card's headline names the country and the war, and so does the view's own report. Anything else: two things in common, a first and a last name counting as one, and a likeness of at least 0.2. Countries that differ, a question, a speaker already shown and reports more than two days apart give nothing. The limits are in `settings/angles.json` under `related`.
- On the edition of 2 January, 06:06 UTC, 9 of 25 Top Stories have something to show under either ranking. Without related views it was 1 of 25 under the new ranking and 7 of 25 under today's.
- Read one by one on 40 saved editions that were not used for the rules: 58 of 65 related views fit their story (89%). The rules were made on 80 other editions. Two of the seven faults were a speaker's name that held a verb, fixed since. The same session made the rules and judged the views.
- On saved editions, most of which hold no large conflict, far fewer cards gain a view.

## Targets

To be met on unseen days, by one judged set of at least 50 events:

| Measure | Target | State | Why |
|---|---|---|---|
| Views shown that are right | at least 95% | accepted by the owner, 1 January 2027 | A wrong view puts words in somebody's mouth. |
| Aspects shown that are right (Insight's labels) | at least 80% | accepted by the owner, 1 January 2027 | Insight prints the label as a heading. |
| Events with a view from another story | at most 1 in 100 | accepted by the owner, 1 January 2027 | It is worse than a wrong label. Better grouping should cut it. |
| Real views that were found | 50% | proposed | A missing view only leaves today's state. |
| Real aspects that were found | 40% | proposed | Same as for views, and the lead report still shows. |

A set of 50 events can show that the third target is missed, but not that it is met. That takes at least 100.

The critique waits only for the view targets, Insight for all.

## Measure again

From the repository's folder, with `R="node --experimental-transform-types --no-warnings --import ./scripts/story-angles/loader.mjs scripts/story-angles/cli.mjs"`:

1. `$R groups --in EDITIONS --out groups.json --use unseen` reads the saved editions (see `docs/story-ranking/README.md`).
2. `$R sheet --groups groups.json --name new --count 50 --seed 7` writes a sheet. Judge it in `labels/new.labels.txt` **before** scoring. The format is at the top of `scripts/story-angles/sheets.mjs`.
3. `$R score --name new --failures` prints old against new and every failure.

All groups of the present unseen days are used, so a new unseen set needs new days.

## Later consumers, not switched

| Detector | Today | On the shared module |
|---|---|---|
| Collector, `ANGLE_PATTERNS` in `scripts/insight_json_contract.py` | Single words: "says" or "police" makes an official response | It is Python, so it would read the same `angles.json` through a small port, or drop its labels and let the app name them. Published labels would change. |
| Insight's `classifyAngle` in `src/insight/src/dedup/dedup.ts` | One label for a whole report, used to tell variants of a story from repeats | Takes the first aspect. What counts as a repeat would change, so Insight's clusters must be replayed first. |
| Following's `reportAngle` in `src/services/followingStories.js` | News, announcement, reaction, analysis or guide, from the headline | Keeps its five filters: the kind comes from `kinds.js`, and "reaction" from the views. Reports may move between filters. |
