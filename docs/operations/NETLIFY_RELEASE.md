# Independent public deployment

Use the private repository as source and snapshot storage. Netlify must build and publish only `dist`; never publish the checkout or the historical docs directory. The public site accesses its own data paths. Configure only independently owned public endpoints; confidential credentials and repository access belong in private collector jobs or server functions.

- Build command: `npm run build:netlify`. Node 22. Keep source maps disabled.
- Keep production public and restrict preview access and build logs in the Netlify account. Remove old deploys where the hosting plan permits.
- A change to the app builds by itself. A change to news, data or notes does not (`scripts/netlify_should_build.sh`).
- `/newsdata/*` and `/data/*` pass through to the family site, so news stays fresh without a publish. That site must keep running; see [FAMILY_SITE.md](FAMILY_SITE.md).
- The old Pages publishing workflow is retired. Disable any previous public Pages deployment in repository settings once Netlify is serving data. The repository and its private Git history need not be moved or rewritten.
- Only server-side variables may hold secrets. Do not use client VITE_ variables for credentials.
- This build scan is a targeted release safeguard, not a comprehensive secret or binary forensic audit. Browser JavaScript cannot be made private; proprietary algorithms require private execution.

To offer the Market(Desktop) download there, see [FAMILY_SITE.md](FAMILY_SITE.md).

## Build by itself, publish by hand

1. In Netlify: **Add new project > Import an existing project > GitHub**, and choose this repository and the branch `main`. The settings come from `netlify.toml`. The first build goes live.
2. Open **Deploys** and select **Lock to stop auto publishing**.
3. After a change to the app, a new entry appears in **Deploys**. Open it, look at its preview, and select **Publish deploy** to put it live.

To go back, open an older entry and publish that one. Locking stays on until **Unlock to start auto publishing**.

A build that a build hook starts is never skipped, so do not call one after each data update.

## Live Sections relay
Optional, and off: `netlify.toml` uses the saved news. To use the relay, set `VITE_SECTIONS_AUTHORITY` there to `cloudflare` as well.
Set the server-only Netlify Functions environment variable `SECTIONS_UPSTREAM_URL` to the existing trusted HTTPS Sections preview endpoint. It is not a VITE_ variable. The browser receives only the same-origin `/api/public/sections/latest` route. If the relay is unavailable, the application uses the published static snapshot. Configure the independent private mirror using the repository variable `SECTIONS_MIRROR_URL` if required.

This source repository is currently public. Switch it to private and disable the existing public Pages site before treating the public release as origin-independent. Existing forks, caches and historical deployments cannot be erased by this PR.
