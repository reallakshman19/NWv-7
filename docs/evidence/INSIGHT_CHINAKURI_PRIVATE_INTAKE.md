# Insight: Chinakuri source intake through the private publisher

The official release number is a **document identifier**, not an incident
identifier. The draft now admits a private preview on the narrower alternative:
an official document and independent reporting each support the same site,
unit, incident date and event type. No ranks, old editions or production
settings are changed. This is a source-specific private validation adapter, not
a production extractor or a measured automatic deduplication accuracy.

## Real evidence and controls

- [Ministry of Coal, PIB 2349197](https://www.pib.gov.in/PressReleasePage.aspx?PRID=2349197&lang=1&reg=3)
  explicitly identifies the 13 December 2026 explosion at the No. 3 colliery near
  Asansol. Its record number is kept on the source evidence only.
- [The Indian Express](https://indianexpress.com/article/cities/kolkata/bengal-mine-blast-workers-feared-trapped-coal-mine-blast-west-bengals-asansol-11004289/)
  attributes the site/unit account to local residents. Its immediately preceding
  lead ties this explosion to Sunday in Asansol. The publisher uses the original
  Sunday Indian timestamp and the early Monday Indian revision to resolve the
  relative day; the explicit date comes from PIB. It does not use the reader clock.
- [Associated Press](https://apnews.com/article/caad8496470761ed5377c892d8fa0ab6)
  attaches later coverage whose own source text ties Sunday to the same named
  unit. It is not another authority vote and cannot bridge incidents. The separate
  historical tunnel mention supplies neither identity nor facts to this preview.
- [PIB 2350573](https://www.pib.gov.in/PressReleasePage.aspx?PRID=2350573&lang=1&reg=1)
  is another document from the same issuer, not independent corroboration.
  [PublicFeed](https://publicfeed.in/orders/PIB-2349197) declares the original
  PIB release as its basis and does not qualify as independent reporting.

The first publisher replay extracted the official, independent and follow-up
scopes, but returned zero cards: the renderer required an official *incident*
ID, which PIB does not supply. The corrected replay uses a verified exact scope
and explicit document provenance rather than inventing an occurrence ID.

## Reproduce

Use the private copied-store, pinned-reader and publisher flags in
[the original publisher replay](./INSIGHT_PUBLISHER_OFFICIAL_INTAKE.md).
Use capture manifest adapter `pib-mine`, with role slots `official` for PIB
2349197, `other` for PIB 2350573, `analyst` for The Indian Express, `later`
for AP and `early` for PublicFeed. Re-fetching a mutable page makes a new
capture: store the actual observation timestamp and SHA256 and never move
them back to the publisher edition cutoff. Already captured HTML remains
separate from the repository; the sanitized receipt records its hashes.

## Result

The actual private publisher produced **one unranked Chinakuri preview card**
with one AP response attachment. All six controls returned zero: no seed,
old cutoff, conflicting unit, one origin, second same-issuer release, and
derivative article. The 106 briefing IDs and the order of all ten ranked
cards matched the pinned edition, and the input Main section snapshot was
byte-identical. The independently fetched live manifest matched the frozen
baseline and still contained six Asansol cards at slots 2, 3, 4, 6, 8 and 9.
No merge, rollout, retrospective update or change to normal ranking occurred.

Frozen reader cutoff 18:01:38.649 UTC; private intake cutoff 19:23:22.440 UTC
on 17 December 2026. 74 targeted checks passed, as did lint for changed code.
See [sanitized receipt](./INSIGHT_CHINAKURI_PRIVATE_INTAKE_RECEIPT.json).
