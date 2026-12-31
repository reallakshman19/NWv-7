# Up Ahead offers and airlines: audit of the "universal offers v3" modules

Checked on 31 December 2026. The modules came as a zip: a Rust workspace, a TypeScript page and YAML source lists.
Their own four unit tests pass, but the inputs below, taken from real offers, show that they cannot be adopted as they are.

## Decision for each part

| Part | Kept | Why |
| --- | --- | --- |
| Duplicates | Current | The newest reading of an offer wins. The new modules made two cards for one offer read on two days and kept the stale price. Titles in Tamil script were merged into one. |
| Expiry | Current | The current code ends a day at local midnight. The new one kept offers until 05:30 the next day, always used India's clock, and renewed undated offers at each run. |
| Places | Current | The new list missed 44 of the app's 51 places. |
| Publishing and validation | Current | A single bad line in a source file stopped the new collector. |
| Area and postal code search | New, corrected | Codes shared by several areas picked one of them; "Kotipalli" matched Secunderabad and "Al Hailiyat" matched Seeb; Arabic names were not read. |
| Discount and date reading | New, corrected | See the next table. |
| Dated in-store offers | New idea, new sources | The new modules had about 24 typed-in offers without a source, renewed forever. They are not used. |
| Airline list and suspension notice | New, corrected and extended | 50 airlines, each checked for the cities it serves. |
| Rust and WebAssembly | Not used | The logic is small. In the app's own JavaScript it needs no second toolchain. |
| Cinema offers | Not used | Outside the request. |

## Reading errors found

| Words on the page | New modules read | Now |
| --- | --- | --- |
| Flat ₹2,000 off | price 2000 | ₹2,000 off |
| 10% cashback on ₹5,000 | ₹10 | 10% cashback |
| 100% cotton, 20% off | 100% | 20% off |
| Buy 2 for OMR 5 | OMR 2 | Buy 2 for OMR 5 |
| Fares from 14 Jan at ₹4,999 | ₹14 | at ₹4,999 |
| Valid until 25 December (read on 31 December) | December 2027 | ended |
| 28 Dec - 5 Jan | starts after it ends | ends 5 January |
| 10–15 January 2027, or a date in Arabic | the whole run stops | read, or left without a date |

Each row has a test in `src/utils/offerText.cert.test.js`.

## Why the Offline list was empty

* Every in-store offer came from one third-party flyer site, ClicOffer. It has given no current flyer since mid-December: 0 flyers in the snapshot of 31 December.
* Reported sales of Indian chains with shops (Croma, Reliance Digital, Vijay Sales) were marked online only, because an "online" search found them.
* The searches for Chennai and Muscat shops returned nothing.

## Where each shop's in-store offers come from now

| Shop | Source | State on 31 December 2026 |
| --- | --- | --- |
| LuLu Oman | read automatically every six hours from its own in-store page; title and last day come from each flyer cover | 11 dated flyers, all read correctly from GitHub |
| City Centre Muscat | read by hand from the mall's offers page, because its site cuts off GitHub's connections | 18 shops with an offer beyond 31 December |
| eXtra Oman | read by hand from its flyer page: the date is inside an embedded flipbook. ClicOffer when it has a flyer | 1 flyer, to 3 January 2027 |
| HyperMax, Sharaf DG (Oman) | ClicOffer when it has a flyer; official link | nothing current. HyperMax's own page shows an old leaflet and does not answer GitHub; Sharaf DG's page refuses the reader (403) |
| Croma, Reliance Digital, Vijay Sales, Shoppers Stop, Pantaloons, Pothys, RmKV | news reports of sales; official link | only when a sale is reported |
| The other malls and shops | official link | no dated list that can be read, or the site's terms do not allow reading |

Offers read by hand are in `src/config/checkedStoreOffers.json` with the date of the check. Each goes after its last day, or 31 days after the check. A new check means replacing the rows and the date.

Only facts are taken: title, last day, branch note and link. No pictures.
A flyer word that the text reader is unsure of is left out, and a flyer without a sure date is not shown.

WowDeals lists current flyers for HyperMax and Sharaf DG, but its terms forbid showing them on another site without permission. It is not used.
Akasa Air, ixigo, EaseMyTrip, JioMart, Poorvika and Vasanth & Co stay links because of their terms.
