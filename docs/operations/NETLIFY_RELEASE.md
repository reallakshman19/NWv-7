# Independent public deployment

Use the private repository as source and snapshot storage. Netlify must build and publish only `dist`; never publish the checkout or the historical docs directory. The public site accesses its own data paths. Configure only independently owned public endpoints; confidential credentials and repository access belong in private collector jobs or server functions.

- Build command: `npm run build:netlify`. Node 22. Keep source maps disabled.
- Keep production public and restrict preview access and build logs in the Netlify account. Remove old deploys where the hosting plan permits.
- Check data refresh after scheduled collector commits. The Netlify Git integration normally builds on accepted pushes. For scheduled commits marked [skip ci], configure the optional main-branch Netlify build hook as the private GitHub Actions secret `NETLIFY_BUILD_HOOK`. Never expose the URL in public data. Verify a scheduled collector run produces a fresh deploy.
- The old Pages publishing workflow is retired. Disable any previous public Pages deployment in repository settings once Netlify is serving data. The repository and its private Git history need not be moved or rewritten.
- Only server-side variables may hold secrets. Do not use client VITE_ variables for credentials.
- This build scan is a targeted release safeguard, not a comprehensive secret or binary forensic audit. Browser JavaScript cannot be made private; proprietary algorithms require private execution.

To offer the Market(Desktop) download there, see [FAMILY_SITE.md](FAMILY_SITE.md).

## Live Sections relay
Set the server-only Netlify Functions environment variable `SECTIONS_UPSTREAM_URL` to the existing trusted HTTPS Sections preview endpoint. It is not a VITE_ variable. The browser receives only the same-origin `/api/public/sections/latest` route. If the relay is unavailable, the application uses the published static snapshot. Configure the independent private mirror using the repository variable `SECTIONS_MIRROR_URL` if required.

This source repository is currently public. Switch it to private and disable the existing public Pages site before treating the public release as origin-independent. Existing forks, caches and historical deployments cannot be erased by this PR.
