# First angle/criticism dry run: five real pairs

**Method and limit:** IDs and claims were annotated from the named real sources, not extracted automatically. A small deterministic prototype compared twelve typed slots (three each for Location, Who, What and When); blanks never matched. Different normalized values stayed as side-only IDs. A verified different facility unit or exact incident day vetoed a merge. One exact facility unit plus exact matching incident day can identify a parent for this narrow dry run, not as a production acceptance rule. A relative reference such as “Sunday” does not inherit a date from the other document. Report-only additions are classified separately from takes. This does not change or measure a new production extractor.

For a take we retain speaker, target, issue, stance and reporting origin. Equivalent manually annotated takes from the same wire origin count once; this is not a claim that the two entire articles or upstream wire revisions are identical. Non-response is not denial. An official status report is not a rebuttal to a critic unless it addresses the same claim.

### 1. Asansol rescue vs union demand

[Source 1](https://github.com/reallakshman19/NWv-7/blob/d90d40dfd7f78d2936bed262c4d7a69250269721/public/newsdata/insight_story_first/manifest.json) · [Source 2](https://thehindu.com/news/national/west-bengal/trade-unions-demand-strict-action-against-guilty-in-asansol-mine-blast-issue/article71819467.ece)

| Category and ID slots | Story A | Story B |
|---|---|---|
| Location (country / locality / site-unit) | India / Asansol / unknown | India / Asansol / unknown |
| Who (owner-developer / responder / stakeholder) | unknown / unknown / families | unknown / unknown / trade unions |
| What (event-type / activity / development) | mine explosion / rescue / families awaiting news | mine explosion / accountability / demand strict action |
| When (incident reference / publication day / update window) | unknown / unknown / unknown | unknown / unknown / unknown |

- Venn: **3 shared; 3 A-only; 3 B-only**. 6 of 12 slots lacked a value on at least one side. Strict occurrence result: **unresolved**. Reviewed interpretation: Same parent; different emphasis.
- 1 distinct take(s). Trade unions: demand action on accountability. 0 same-origin duplicate observation(s) preserved without a second take.

### 2. DT Next vs ThePrint exact PTI copies

[Source 1](https://www.dtnext.in/news/national/bengal-mine-blast-protesters-throw-bricks-at-police-personnel-as-anger-mounts-over-rescue-delay) · [Source 2](https://theprint.in/india/bengal-mine-blast-protesters-throw-bricks-at-police-personnel-as-anger-mounts-over-rescue-delay/3125966/?amp=)

| Category and ID slots | Story A | Story B |
|---|---|---|
| Location (country / locality / site-unit) | India / Asansol / Chinakuri No. 3 | India / Asansol / Chinakuri No. 3 |
| Who (owner-developer / responder / stakeholder) | Innovative Mining Projects / police / families | unknown / police / families |
| What (event-type / activity / development) | mine explosion / rescue / demand rescue updates | mine explosion / rescue / demand rescue updates |
| When (incident reference / publication day / update window) | weekday:Sunday / 2026-12-14 / unknown | unknown / 2026-12-14 / unknown |

- Venn: **9 shared; 2 A-only; 0 B-only**. 3 of 12 slots lacked a value on at least one side. Strict occurrence result: **unresolved**. Reviewed interpretation: Repeated take; not independent, not identical report versions.
- 1 distinct take(s). Families: demand updates on rescue information. 1 same-origin duplicate observation(s) preserved without a second take.

### 3. Chinakuri 1958 vs 2026

[Source 1](https://dgms.gov.in/writereaddata/UploadFile/Coal_2015.pdf#page=121) · [Source 2](https://www.pib.gov.in/PressReleasePage.aspx?PRID=2349197&lang=1&reg=3)

| Category and ID slots | Story A | Story B |
|---|---|---|
| Location (country / locality / site-unit) | India / Asansol / Chinakuri pits 1 and 2 | India / Asansol / Chinakuri No. 3 |
| Who (owner-developer / responder / stakeholder) | unknown / unknown / unknown | ECL / NDRF / unknown |
| What (event-type / activity / development) | mine explosion / unknown / unknown | mine explosion / rescue / teams mobilised |
| When (incident reference / publication day / update window) | 1958-02-19 / unknown / unknown | 2026-12-13 / 2026-12-14 / unknown |

- Venn: **3 shared; 2 A-only; 7 B-only**. 7 of 12 slots lacked a value on at least one side. Strict occurrence result: **different incident**. Reviewed interpretation: Different incident.
- No critic take shown for the compared source passages.

### 4. Ministry rescue bulletin vs PMO review

[Source 1](https://www.pib.gov.in/PressReleasePage.aspx?PRID=2349197&lang=1&reg=3) · [Source 2](https://www.pib.gov.in/PressReleasePage.aspx?PRID=2350573&lang=1&reg=1)

| Category and ID slots | Story A | Story B |
|---|---|---|
| Location (country / locality / site-unit) | India / Asansol / Chinakuri No. 3 | India / unknown / Chinakuri No. 3 |
| Who (owner-developer / responder / stakeholder) | ECL / NDRF / West Bengal government | ECL / NDRF / West Bengal government |
| What (event-type / activity / development) | mine explosion / rescue / teams mobilised | mine explosion / rescue / progress review |
| When (incident reference / publication day / update window) | 2026-12-13 / 2026-12-14 / unknown | 2026-12-13 / 2026-12-16 / unknown |

- Venn: **8 shared; 3 A-only; 2 B-only**. 2 of 12 slots lacked a value on at least one side. Strict occurrence result: **same parent**. Reviewed interpretation: Same parent; progress update, not critic take.
- No critic take shown for the compared source passages.

### 5. Safety criticism vs PMO rescue update

[Source 1](https://www.reuters.com/world/india/india-coal-mine-rescue-hampered-by-toxic-gas-18-dead-dozens-still-missing-2026-12-17/) · [Source 2](https://www.pib.gov.in/PressReleasePage.aspx?PRID=2350573&lang=1&reg=1)

| Category and ID slots | Story A | Story B |
|---|---|---|
| Location (country / locality / site-unit) | India / Asansol / Chinakuri No. 3 | India / unknown / Chinakuri No. 3 |
| Who (owner-developer / responder / stakeholder) | ECL / unknown / trade unions | ECL / NDRF / West Bengal government |
| What (event-type / activity / development) | mine explosion / rescue / safety accountability | mine explosion / rescue / progress review |
| When (incident reference / publication day / update window) | weekday:Sunday / 2026-12-17 / unknown | 2026-12-13 / 2026-12-16 / unknown |

- Venn: **5 shared; 5 A-only; 5 B-only**. 3 of 12 slots lacked a value on at least one side. Strict occurrence result: **unresolved**. Reviewed interpretation: Criticism reported; no matching rebuttal.
- 1 distinct take(s). Trade-union representative: calls for independent investigation and accountability on mine safety and accountability. 0 same-origin duplicate observation(s) preserved without a second take.


## Main findings

The five expected controls behaved as annotated. The strict occurrence outcome was one confirmed parent, one different incident, and three unresolved. The observed range is too small and too concentrated in one coverage cycle to set a similarity threshold. Case 2 had nine shared IDs and still lacked a shared source-bound date. Case 1 was reviewed as one parent but had only three matching known IDs. Neither is permission to force grouping or to treat missing as inconsistent.

Control against the real shipped baseline: in the frozen 101-briefing Asansol edition, the rescue and union cards are separate and their underlying projections both show Public response and Institutional response, with zero matched differing views. The other four cases use individual public source passages and are not assertions about current rendered card behavior. The source dates are not backdated. No code, ranking setting or live data changed.

Next benchmark: blind annotation and actual extraction on unrelated incidents and different news cycles; add explicit allegation/denial and nested speaker-quotation examples. Measure source-grounded capture, stance and target independently from similarity. Do not set an automatic merge threshold from this pilot.
