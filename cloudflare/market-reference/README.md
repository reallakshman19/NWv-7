# USD/INR ECB archive pilot

The Worker reads the direct ECB daily EXR series for USD per EUR and INR per EUR. It stores both original decimal strings, the fixing date, the series identifiers and the time the archive last admitted a successful check. The chart derives INR per USD from the two legs and attributes the ECB. The archive retains up to 90 fixing dates, with 30 days of source health pruned on acquisition. A late or failed check leaves the previous fixing and its verification time available. [ECB reuse policy](https://www.ecb.europa.eu/stats/ecb_statistics/governance_and_quality_framework/html/usage_policy.en.html)

## Local verification

From this directory with Node 22 or later:

```text
npm ci
npm test
npm run migrate:local
npm run dev
```

In a second terminal, trigger one acquisition and read the archive:

```text
curl.exe -f http://127.0.0.1:8788/__scheduled
curl.exe -f "http://127.0.0.1:8788/v1/fx/usd-inr?days=7"
```

From the repository root, set `VITE_MARKET_REFERENCE_URL=http://127.0.0.1:8788` in the frontend development environment and start Vite. Open Markets and follow **USD/INR history** to the 30-day chart. The chart prefers a complete archive window and tries live sources when archive coverage is incomplete. The current quote tries Frankfurter, direct ECB and attributed AllRatesToday before the archive.

The read endpoint accepts `days=7`, `30` or `90` and returns daily fixings from UTC today minus that many days through today, inclusive. It returns 503 until the selected window contains a stored fixing. The browser computes the cross from the original decimal legs. Loopback HTTP is supported in Vite development, and a built frontend requires a configured HTTPS origin.

The checked-in Wrangler configuration uses a local D1 database and a manual local trigger. Production needs a real D1 binding, a named storage owner, a hosting budget, and release approval. Set production acquisition after the ECB publication cutoff and verify the published frontend and Worker together.
