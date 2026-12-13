# Stage 1 — source-first independent review

READ_ONLY. Return to the existing freshness-independence engineering task for NWv-7. This document intentionally omits the candidate and producer diagnosis. Record prior exposure; if exposed, label SELF_REVIEW or bounded independence. No code edits, PR approval, merge, deployment, or release authority. Owner reconciles.

## Original outcome and evidence
A news/weather application must continue showing usable content and obtain new publications when scheduled acquisition is interrupted; acquiring news, publishing data and deploying application code must not require each other. GitHub remains the persistent data store; free/open-source services only, no mocks, no artificial runtime blockers, settings configurable. Preserve existing editorial ranking, Insight and Weather/Market computation. Users must not lose reading capability on source failure.
Baseline: https://github.com/reallakshman19/NWv-7/tree/9802813d025d68baaa05e15174076748f3f71e47
Historical raw sources: https://github.com/reallakshman19/NWv-7/tree/3721ec749dc8f9ae606efad62c18489debf54139/public and https://github.com/reallakshman19/NWv-7/tree/4ed135ee2091762b7b7d2a84befb1c9eecf20b47/public. Verify available bytes, producer times and Git identity yourself. Report inaccessible sources rather than substituting fake fixtures.
Owner incident: Sections update interval ~9 hours, Weather ~7 hours, Breaking ~5 hours 38 minutes. Distinguish report from independently established cause. Do not infer a GitHub platform outage without evidence.

## Independently derive
Trace actual baseline scheduler, source acquisition, persistent publication, deployment, HTTP receipt, rendering and stale fallback. Identify ownership of every acquisition and data clock. Inspect desktop/mobile startup and navigation, transport/caching and persistence, and ranking/forecast boundaries without modifying them.
Derive at least five critical and two general falsifiers, including an outage longer than normal freshness, incomplete data, late older response, visible genuinely new content and competing refresh requests. Independently define what counts as an actual rendered article, acquisition freshness and a first-usable-content latency measurement; include an error case that superficially green CI could miss. Measure or state NOT_RUN. Separate source publication, producer acquisition, Git commit, delivery and UI application clocks; unknown is not zero.
Return dated Stage 1 baseline to the existing native PR review discussion (coordinator will supply exact return URL without candidate solution). Include source SHAs, exposure/identity, rule derivation, file/symbol locations, commands and evidence, unknowns, alternative hypotheses, opposite case and narrow verdict. Freeze original return before receiving Stage 2. Do not browse candidate or author results until then. Protocol: https://github.com/reallakshman19/Common/tree/main/skills/agent-work/onboard-ir .

Drive owner copy: https://docs.google.com/document/d/1t-bjq-BsTMs1C_R2o6T3kR7rqpOUPCWibKHsc-VO8KE
