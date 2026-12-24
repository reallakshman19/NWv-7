# Shared Planner plan (optional, off by default)

Planner can show a second plan that several people open with the same link. It
needs a small storage service, because each person's own plan is kept only in
their browser. This Netlify project holds that one service. The site itself can
stay where it is.

**It is off.** While `VITE_SHARED_PLAN_URL` is not set, the tab, its code and
its requests are left out of the published app.

## Switch it on

1. In Netlify choose **Add new project**, then **Import an existing project**, and pick this repository.
2. Set **Base directory** to `netlify/shared-plan`. Leave the other settings as they are; `netlify.toml` in that folder supplies them.
3. Choose a project name that does not contain your own name or the repository's, because the address is visible in the public app. The release scan can reject one that does.
4. If the site is not on GitHub Pages, add the environment variable `PLAN_SITES` in this Netlify project, with the site's address, such as `https://example.netlify.app`. Separate several with commas.
5. Deploy. Then turn on **Stopped builds** in the project's build settings. News data is committed all day, and this service rarely changes.
6. Give the site the address `https://<project>.netlify.app/api/shared-plan` as `VITE_SHARED_PLAN_URL`. For GitHub Pages add it in GitHub under **Settings, Secrets and variables, Actions, Variables**. For a site on Netlify add it to that site's environment variables.
7. Publish the site again. Planner shows a **Shared** tab.

## Switch it off

Delete `VITE_SHARED_PLAN_URL` and publish again. Plans stay in the storage until
you delete the Netlify project.

## How it works

- One person starts a plan and sends a link. The link holds a 24-character code. There are no accounts.
- **Anyone with the link can read and change the plan.** To shut someone out, use **Options, Change the link** and send the new link to the others.
- The plan is encrypted on the device. The service stores the scrambled copy under an address derived from the code and cannot read it. If everyone loses the link and leaves the plan, nobody can open it again.
- Every device keeps its own copy, so the plan can be read and changed without a connection. Changes are sent the next time Planner is open and online.
- Two people can change the same item at once. Different details are both kept. For the same detail, the later change wins.
- Removed items can be put back for 30 days.
- A device looks for changes when Planner opens, and every 30 seconds while the Shared tab is on screen. It slows to every 5 minutes after 10 minutes without use.

## Limits

- 500 items in a plan, and about 500 KB once encrypted.
- 50 plans in the storage, counting closed ones, so strangers cannot fill it. Delete old entries under **Blobs** in the Netlify project.
- 120 requests a minute from one internet connection.
- Netlify's free plan includes 300 credits a month for the whole account. **When they run out, Netlify pauses every site on the account.** The estimate is about 20 credits a month for a family of five and 70 for heavy use, excluding deploys at 15 credits each.

## Tests

- `npx vitest run src/services/sharedPlan`
- `scripts/test_shared_plan_browser.mjs`: two phones and a computer, with the feature on and off.
