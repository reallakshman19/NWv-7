# CNIE work report

## 0. PR Mission Control
Mission: common source-supported episode intelligence, not an Insight patch.
Source: owner request 2026-12-16; architecture and production RCA in shared NWv7 Drive.
PR: pending | Branch: feat/common-news-intelligence-cnie01
Base: 14f101e0d55155047b4abd6b6e9d7c192b90649f | HEAD: report initialization
Status: draft preparation | Stage: 1 | Last completed: RCA and architecture concept
Engineering status: IN_PROGRESS | Exact next action: implement reusable resolver and replay.

Handover in 60 seconds: Existing anchor-centric grouping fragmented 21 incident candidates into seven groups. Develop shared evidence-resolution contracts with deterministic bounded decisions and custody. Known false merger between distinct local incidents must remain visible in evidence. No merge or production deployment.

## 1. Mission and Engineering Intent
Resolve parent episodes separately from reports and occurrences; preserve provenance, ambiguity and module ranking independence. Reuse existing source evidence; no topic-only union, no event-specific rules, no paid APIs. No global destructive deduplication. Initial implementation is a shadow candidate resolver, not yet the canonical full ledger engine.

## 2. Mission Status
| Work item | Priority | Status | Stage | Evidence |
|---|---|---|---|---|
| Shared resolver | P1 | IN_PROGRESS | 1 | pending |
| Actual replay | P1 | NOT_STARTED | 1 | pinned production snapshot |
| Consumer integration | P2 | NOT_STARTED | later | Main unchanged |

| ID | Type | Severity | Status | Summary | Current PR? |
|---|---|---|---|---|---|
| CNIE-01 | defect | high | ACCEPTED | anchor identity fragmentation | yes |
| CNIE-02 | defect | high | ACCEPTED | false merge and missing event conflict | yes |
