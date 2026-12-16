# Independent dual-repository Insight publication

## 0. PR Mission Control
| Field | Value |
|---|---|
| Mission | Host V1.1a independent producer execution in NWv-7 Actions |
| Source | Owner: publish data in both repositories, V1.1a Actions disabled |
| PR | #301 |
| Branch | feat/parallel-v11a-insight-publisher |
| Base | 091f1f6131599041b6355c5d6c89b6bae9c61b43 |
| Current HEAD | See PR301 branch |
| PR status | Draft, unmerged |
| Current stage | 2 — implementation |
| Last completed stage | 1 — source inspection |
| Engineering status | Existing NWv-7 publisher intact; V1.1a native producer currently needs its own Actions |
| Exact next action | Add separate NWv-7 workflow for target code execution and scoped target publication |

### Handover in 60 seconds
Existing NWv-7 Insight Refresh already publishes native evidence and independently generated LSIE. V1.1a main 9cba44a3 has independent scripts and own native publication; PR16 28a03623 extends history recovery. Owner wants execution hosted in NWv-7, not shared generated intelligence. Source raw input only; use target main producer code and target ledger. Separate workflow on main; no PR credentials; target secret configured by owner. No merge without Approved.

## 1. Mission and engineering intent
Use common raw acquisition, independent computation, independent Git storage. Preserve existing NWv-7 collector and publication. Cross-repository worker reads only original acquisition paths and writes only target-owned Insight data paths. No Netlify scheduler, paid API, foreign generated fallback or source code writes.

## 2. Mission Status
| Work item | Priority | Status | Stage | Evidence |
|---|---|---|---|---|
| Architecture | P0 | ACCEPTED | 1 | Owner instruction |
| Existing NWv-7 publisher | P0 | VALIDATED | 1 | source inspection |
| Independent V1.1a runner | P0 | IMPLEMENTED | 2 | implementation |
| Cross-repo authorization | P0 | INVESTIGATING | 2 | target token configuration |
| Live dual publication | P0 | NOT_STARTED | 3 | actual workflow execution needed |

## 3. Engineering Item Register
| ID | Type | Priority | Status | Summary | Current PR? |
|---|---|---|---|---|---|
| ISS-001 | Defect | P0 | ACCEPTED | V1.1a Actions required to update its intelligence | yes |
| DEC-001 | Decision | P0 | ACCEPTED | Independent target producer executed from source workflow | yes |
| RISK-001 | Risk | P0 | INVESTIGATING | Target credential not yet configured or verified | yes |
| RISK-002 | Risk | P0 | INVESTIGATING | Cross-repo input clock may be older than existing target publication | yes |

## 4. Production implementation
Separate source workflow runs after completion of main Insight Refresh (even on failure) or manual main dispatch; PR event is read-only compute. Fetch original source history within destination policy, stage original acquisition with source blob and clock verification, run target main's independent producer against its own persistent ledger. Previous edition preserved if source regresses. Publish only destination data/insight-story-first and public/newsdata/insight_story_first using existing source-owned transactional helper. Token secret V11A_INSIGHT_TOKEN only in trusted publish step, not producer; target public commit omits skip marker for Netlify. Existing source refresh unchanged. Seven source assertions: {"C1_source_workflow_unchanged":true,"C2_original_inputs_only":true,"C3_destination_engine":true,"C4_credential_publish_only":true,"C5_scoped_atomic_publication":true,"G1_netlify_public_commit_no_skip":true,"G2_source_failure_independent":true}. Actual workflow and credentials unverified; source raw clock currently older than target publication, so first run may retain newer target. No merge.

## 5. Next five tasks
1. Execute real read-only PR compute with source history and record receipts.
2. Compare original source clocks, rank coverage and independently generated 10 story identities.
3. Configure target-only contents-write token in NWv-7 secret V11A_INSIGHT_TOKEN.
4. After Approved merge, observe three consecutive autonomous target publications with target Actions disabled; validate Netlify published revision.
5. Test source engine failure, stale clock and write collision without changing NWv-7 or destination source code.

## 6. Final implementation correction
PR-only replay uses explicitly isolated scratch store/output; it can compute against the real source even when destination production is newer. Production retains non-regressing destination custody. Successful computation persists its original source receipt alongside the native private ledger; no foreign generated output used. Latest verified source reference 1797136505620 vs destination 1797141524370; difference 5,018,750 ms. Original NWv-7 main unchanged. First PR run started at 5e986277; updated candidate must be independently checked. Netlify build config inspected, no repository-defined ignore command. Production Git integration and token still require live verification.
