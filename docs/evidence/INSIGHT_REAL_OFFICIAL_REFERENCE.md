# Exact official-reference replay: two public incident cases

Draft investigation. This is a forward-observed public-source holdout for the exact
attachment module, not a rerun of the frozen reader edition, a new publisher
feed, or a change to the production 48-hour similarity path.

## Genuine positive without manual incident labels

The Microsoft status page for YG6T-SK8 returned one matching incident, Azure
Storage across multiple regions, with customer impact beginning at Dec 13
17:20 UTC. An independently bylined earlier analysis by Parminder Kumar
Sharma prints the tracking ID, names the same service and scope, and adds
its own regional analysis. GeekWire later links that precise official URL
in its description of Microsoft's post-incident review. The original
GeekWire article about the outage only links the generic status-history page;
that URL did not qualify. An independently authored article does not imply
that Microsoft's causal claims were independently established.

The script verified both news pages' canonical URL/author/publication
metadata, read the official ID and its scope from its matching status card,
read the analyst's explicit cited ID, and extracted the later inline link
from the correct paragraph. No article label, occurrence ID, or publication
clock was assigned to any claim by hand. The exact attachment module
linked the GeekWire update **81h 05m 40s after onset**, as response coverage
with no authority vote and no bridge. The capture time was after both
publications; do not backdate eligibility to the earlier edition.

Negative outcomes: the same issuer's JR7S-M18 DNS outage did not attach;
a generic original status-history URL did not qualify; removing the
independent reporting source prevented seeding; and using a cutoff before
capture blocked the later claim.

- [Microsoft Azure Storage incident](https://azure.status.microsoft/en-us/status/history/?trackingId=YG6T-SK8)
- [Independent earlier analysis](https://www.pk-sharma.com/briefing/azure-storage-outage-58-regions-38-paired-regions-also-flagged)
- [Later GeekWire report](https://www.geekwire.com/2026/microsoft-says-its-own-security-scan-set-off-sundays-azure-storage-outage/)
- [Separate Microsoft DNS case](https://azure.status.microsoft/en-us/status/history/?trackingId=JR7S-M18)

## Asansol: citation found, not a second original source

The exact later Gündem Radarı page prints the literal URL for Ministry of
Coal release PRID 2349197 in its sources, as plain text rather than an
inline link. Its reported development is attributed to other reporting
and official sources. The page is an editorial synthesis; it does not
independently establish the incident. Neither this page nor the GeekWire
holdout was included in the earlier frozen 5643468 archive. No report was
injected or retrospectively admitted; the seven/six-card acceptance
failure is unchanged. The Azure parser does not implement a PIB or
Chinakuri intake adapter.

## Reproduce

Acquire these public documents permitted by their access rules in a private
location. Record the actual retrieval clock and SHA-256 for each response.
The runner accepts a manifest with referenceMs and captures, keyed official,
other, analyst, later, early; each capture specifies url, relative file,
observedAt (UTC epoch milliseconds) and pageSha256. Run
node scripts/news-intelligence/replay-azure-official-reference.mjs PATH.
The attached JSON receipt records the original byte digests and extracted
metadata only. The underlying public pages may change.
