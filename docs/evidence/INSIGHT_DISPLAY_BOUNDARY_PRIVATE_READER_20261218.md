# Insight: display-boundary private reader replay

Draft-only extension of the existing pinned, digest-checked reviewed-preview
path. The new projection is explicitly selected in a private proof receipt.
It groups only after normal selection/ranking, requires at least two
fully witnessed leads from the pinned edition, and refuses freshness
renewals in this mode. Only matching proof-backed reports become the
incident-history links. The preview is accepted only on loopback; it never
writes public artifacts or changes the ordinary publisher or Main ranking.

The existing 04:32 Muscat edition was the pinned input
(`1f1f1d4ec22f8e92daa7134a4b160fca1a64d71209f3d592436cb0c50ad78cfd`).
Its normal ten-card list at the prospectively observed clock exactly matched
the ten-card private grouped list. The Times of Oman recovery report
`180483` remained the lead of its card; `180407` was attached as verified
history without regaining a ranked slot or renewing freshness. All 119
original briefings remained in the archived input. Fifteen selected
content-addressed detail files were verified and copied to the isolated
reader bundle. The live Pages manifest still matched the ordinary pinned
edition when checked. **No merge, deployment or publication.**

## Browser evidence

Actual Insight reader component, publication/detail hooks and CSS, served
with Vite on loopback with a minimal shell/provider harness. This was
Linux headless Chromium, not the full application shell or native Windows
Chrome. Network access from the browser was limited to the local preview.

| Viewport | Ranked cards | Original reports opened | Timeline source link and navigation |
| --- | ---: | ---: | --- |
| 1440 × 900 | 10 | Recovery + older report (2/2) | Recovery contribution source link revealed; filtering and back-to-lead passed |
| 390 × 844 | 10 | Recovery + older report (2/2) | Same checks passed; no detail fetched before selection; back to list passed |

Both original detail requests returned HTTP 200 and rendered the correct
IDs, titles and timeline. The linked source was a contribution on the
recovery briefing, not a new independent Times of Oman authority vote.
No page errors or horizontal overflow were observed. Six focused tests
passed, including the existing reviewed mode, freshness guard, failure
with one fully verified lead, and archive episode ID collision.

[Browser and ranking receipt](./INSIGHT_DISPLAY_BOUNDARY_PRIVATE_READER_20261218.json).
