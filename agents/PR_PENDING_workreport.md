# PR pending — ROI-A/B Sections reliability
## 0. PR Mission Control
|Field|Value|
|---|---|
|Mission|Prevent unrelated feed failure from stopping Top Stories|
|Source|Owner-approved ROI-A/B|
|PR|Pending|
|Branch|fix/sections-roi-reliability|
|Base|b2bdc0829a5846bfe14d51c9c72fa8ccbfe732c7|
|Stage|1: initial findings|
|Engineering|Investigating|
|Validation|Not run|
|Next|Implement bounded parallel RSS and lane-local quality handling|

Handover in 60 seconds: Main has serial 41 feed assignments, 38 unique URLs, global World quality rejection, and shared delivery waits. No production changes yet. Preserve existing publisher, editorial checks, GitHub storage, no merge. Highest risk: mislabeling retained old lanes as fresh.
## 1. Mission and engineering intent
Improve healthy-lane availability and time to publication; no new backend or duplicated collectors. Scope collector, existing workflow, reader, private relay as appropriate. No merge, no artificial quality blockers.
## 2. Mission status
|Work item|Priority|Status|Stage|Evidence|
|---|---|---|---|---|
|ROI-A|High|ACCEPTED|1|Source inspection|
|ROI-B|High|ACCEPTED|1|Source inspection|
## 3. Engineering item register
|ID|Type|Priority|Status|Summary|Current PR?|
|---|---|---|---|---|---|
|ISS-001|Defect|Critical|ACCEPTED|World gate blocks unrelated sections|Yes|
|ISS-002|Defect|High|ACCEPTED|Serial duplicated feed reads|Yes|
|RISK-001|Risk|High|INVESTIGATING|Old lane timestamp/withdrawal ownership|Yes|
|IMP-001|Improvement|High|ACCEPTED|Direct data delivery and progressive reader|Yes|
|RISK-002|Risk|High|DEFERRED|Correlated Actions outage; independent executor ROI not proven|No|
