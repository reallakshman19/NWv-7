# Active incident weekday replay

Draft only: support bounded physical subjects with active collapse/fire verbs. For two weekdays in the same sentence, permit only a clearly marked later search/rescue/recovery clause; its day never dates the incident. Same-weekday, unknown clocks, denials, suspicions, calendar ambiguities, and competing events are still handled conservatively. UpAhead's general date extractor is unchanged. Inferred candidates remain unbound with no automatic date points.

## Exact publisher text and publication clock

Baseline `3cee3c647ee42f261c915edd9cce3a08a2a37f25`. Each row uses an exact bounded substring verified against retrieved publisher bytes and the structured `datePublished` value, not a hand-invented publication time. It exercises the weekday function, not full-article candidate acquisition or automatic site identity. The first row was used in development; the other four reports were not in the earlier pilot and were not used to design the rule.

| Source | Publication timestamp | Before → after | Cross-check |
|---|---|---|---|
| [Euronews, Baltimore](https://www.euronews.com/2024/03/27/all-6-workers-missing-after-baltimore-bridge-collapse-presumed-dead) | 2024-03-27T08:41:35+01:00 | unknown → March 26 | [NTSB incident report](https://www.ntsb.gov/investigations/pages/dca24mm031.aspx); Wednesday was the search |
| [Indian Express, Delhi hospital](https://indianexpress.com/article/cities/delhi/30-35-mins-wasted-between-fire-breaking-out-sos-calls-what-police-found-in-cctv-footage-from-delhi-hospital-where-6-newborns-died-9358052/) | 2024-05-29T04:05:45+05:30 | unknown → May 25 | [Delhi High Court order, paragraph 4 (reproduced)](https://courtsandcases.com/case/dlhc010726092024_1_2025-03-11) |
| [ABC17, Cole County](https://abc17news.com/news/cole/2024/05/31/mshp-wooden-bridge-collapses-in-cole-county-while-truck-tries-crossing/) | 2024-05-31T21:38:47+00:00 | unknown → unknown | Friday is the report weekday; do not roll back a week |
| [Tuoi Tre, Phong Chau](https://news.tuoitre.vn/at-least-10-missing-as-vehicles-fall-into-river-after-bridge-collapse-in-vietnam-policeman-10381867.htm) | 2024-09-09T21:02:00+07:00 | unknown → unknown | Monday is the report weekday; [VNA confirms September 9](https://vietnam.vnanet.vn/english/tin-van/phong-chau-pontoon-bridge-opened-to-traffic-after-old-bridge-collapsed-in-typhoon-377900.html) |
| [Times of Malta, Cephalonia](https://timesofmalta.com/article/fire-toll-mounts-greece-blazes-spread.1132229) | 2026-08-02T12:30:00+02:00 | unknown → unknown | The short bare weekday wording in a multi-fire article stays unresolved |

**Result:** 2 recovered dates (1 previously unused report), 3 expected abstentions. All 42 local tests passed. Previously unused does not mean statistically representative. No merge, deployment, automatic identity assignment, or scoring change.

Publisher HTML SHA-256 in row order:
- `e97b33fc5c656c9e92ab5ac2a263aa88949e286cea543097fffaca37f6ba4cce`
- `f68dfeee6b3344e41a167d248614403a7494dae045d8cbe21abded3196022651`
- `e496a03fd7fcabce86b15b087fb3bcb75f400e65835b8bfc425cb0a3a5929afb`
- `7361f50b3aa5991002dad4cc12e1794a888fb52710f448ce8aa7dadf7f16de8e`
- `b957c48c3c4fddb30f128a51ad6729104d1d09833606953d528572ef13fe141b`
