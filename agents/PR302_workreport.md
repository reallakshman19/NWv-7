# PR302 — FR-R01

## 0. PR Mission Control
Draft PR302; branch fix/fr-r01-independent-refresh; base at PR creation a512a6f87d355346eb385752699e9174c59e2a5d; production change ce2f0674eaee042418a1054e58624b608819f532. Stage 2. Next: configure independent endpoint and reconcile existing live acquisition. Highest risk: shared endpoint unset; scheduler outage remains unresolved.

## 1. Mission and Engineering Intent
Fresh data without application deployment; reuse existing ranking and acquisition; GitHub persistent storage only; no merge without approval.

## 2. Mission Status
FR-A IN_PROGRESS: Sections selection compares producer clocks. FR-B–E NOT_STARTED. No validation claimed.

## 3. Engineering Item Register
ISS-001 scheduled acquisition starvation; ISS-002 first-arrival selection corrected, unvalidated; RISK-001 endpoint configuration; RISK-002 waiting for both transports may increase latency; DEC-001 reuse existing newestPublication helper.
