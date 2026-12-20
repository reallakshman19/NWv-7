# Market M01+M02 — work report (PR pending)
Base: f0cbf85ff048caf6cc5bc73096b98f2a2cd134bf
Owner authorized M01+M02, real-data and browser testing, Basic Coding Hygiene; draft only, no merge or deployment.
Master Index: https://docs.google.com/spreadsheets/d/1bOvI4ePx7P_4yBbsH6y482hrM2IVo8BXAcRxlopXEl0/edit#gid=251223

## Decisions before implementation
Reuse the existing Market source qualification and local storage contracts, keep free/open-only policy, distinguish catalogue identity from quote eligibility, and do not publish restricted provider data. Use exact scheme code/listing identities, explicit local import, original observation timestamps, and visible retention/failure receipts. Actual source HTTP status and browser results are measured, not inferred.

## Scope and acceptance
M01: official/user-authorized catalogue normalization, exact search, collision and rename handling, actual coverage and p95 evidence.
M02: qualified reference acquisitions, durable last-known-good, bounded refresh, independently observable source outcomes, browser recovery and mobile regression.
Seven falsifiers per phase; report unmet numerical objectives explicitly. No paid API or deployment coupling.
