# Personal Planner accounts (optional, off by default)

A person can keep their Planner in an account and find it on their other
devices. Each account holds one private plan. People sign in with an email
address and a password through [Netlify Identity](https://docs.netlify.com/manage/security/secure-access-to-sites/identity/overview/).

**It is off.** While `VITE_PLANNER_ACCOUNTS_URL` is not set, the entry, its code
and its requests are left out of the published app.

**It stays optional when it is on.** Planner opens and works as before. The only
signs of accounts are a small person icon at the top of Planner, beside the
menu, and an entry at the end of **Transfer**. There is no sign-in screen,
pop-up, reminder or locked feature, and the sign-in code is downloaded only when
someone opens one of the two.

## Switch it on

About 15 minutes. Steps 1 to 6 are in Netlify.

1. Choose **Add new project**, then **Import an existing project**, and pick this repository.
2. Set **Base directory** to `netlify/planner-accounts`. Leave the other settings; `netlify.toml` in that folder supplies them.
3. Choose a project name without your own name or the repository's. The address is visible in the public app and in the mails, and the release scan can reject one that holds them.
4. Deploy. Then turn on **Stopped builds** in the project's build settings. News data is committed all day, and this service rarely changes.
5. Open **Identity** in the project and select **Enable Identity**.
6. Under **Identity, Registration**, choose **Invite only** (suggested) or **Open**. With **Invite only**, add people under **Identity, Users, Invite users**. Keep the confirmation mail switched on.
7. Check it from any computer: `node scripts/check_planner_accounts.mjs https://<project>.netlify.app`. Every line should say OK.
8. In GitHub, under **Settings, Secrets and variables, Actions, Variables**, add `VITE_PLANNER_ACCOUNTS_URL` with the value `https://<project>.netlify.app`. A site built on Netlify takes the same variable in its own project.
9. Publish the site again. Planner then shows the person icon at the top.

There are no keys or secrets to copy.

The GitHub Pages site and the family site are allowed from the start. For any
other address of the app, such as one on Netlify, add the environment variable
`PLAN_SITES` to this project, for example `https://example.netlify.app`.
Separate several with commas, then deploy again.

## Switch it off

Delete `VITE_PLANNER_ACCOUNTS_URL` and publish again. Everyone keeps the plan on
their devices. The stored copies stay until you delete the Netlify project.

## How it works

- **Invited people** get a mail from `no-reply@netlify.com`. Its link opens a small page of this project, where they choose a password. They then sign in from Planner.
- **A plan that is already on the device** is never sent or replaced without asking. The person adds it to the account, or keeps it apart and gets it back when signing out.
- **Offline**, Planner works as always. Changes are sent the next time the app is open and online. Two devices can change different items, or different details of one item, and both stay. For the same detail the later change wins.
- **Signing out** leaves the plan on the device. On a shared device, **Sign out and remove the plan from this device** takes it off, but only once the account has all of it.
- **Forgot password** sends a mail. Choosing a new password signs out all devices. Without access to that mailbox the account cannot be recovered, but the plan is still on the devices that were signed in.
- **Export and delete** are in the same place: **Download my plan** saves an ordinary plan file, and **Delete my account** removes the account and its plan from Netlify at once.
- The app looks for changes when it opens or comes back into view, and saves four seconds after a change. Nothing runs on a timer.

## Who can read a plan

- **Other accounts cannot.** The service asks Netlify Identity who a request belongs to, every time, and uses only that answer. Nothing a browser sends can name another account.
- **You can.** Plans are stored as plain data, so whoever can open this Netlify project can read them under **Blobs**. The account screen tells people so. Scrambling them as the shared plan does would mean that a forgotten password loses the plan.
- The sign-in is kept in the browser, for the whole address the app is on. Every page published at that GitHub Pages address could use it, so publish only pages you trust there.

## Limits

- 2,000 items and about 1 MB for each account.
- 150 accounts with a plan. Set `PLAN_MAX_ACCOUNTS` in the Netlify project to change it.
- 120 requests a minute from one internet connection. Netlify limits sign-in attempts and sends one password mail every 15 minutes.
- Netlify Identity has no fee and no limit on people on the free plan.

## Cost

The free plan includes 300 credits a month **for the whole Netlify account, and
when they run out, every project on it pauses.** The app itself is on GitHub
Pages and keeps working; only saving to accounts stops until the next month.

| Use | Credits a month |
| --- | --- |
| Each deploy of this project | 15, once |
| Family of five, daily use | about 10 |
| 100 people, daily use | about 200 |

This is an estimate, not a measurement. It assumes that each person opens the
app ten times and changes the plan five times a day, with a plan of about 50 KB
and 0.3 seconds for each request. Look at **Usage** in Netlify after the first week.

## Tests

- `npx vitest run src/services/plannerAccount src/components/planner/PlannerAccount.cert.test.jsx src/pages/MyPlannerPageAccount.cert.test.jsx`
- `scripts/test_planner_accounts_browser.mjs`: a phone and a computer of one person, from the invitation to deleting the account
- `node scripts/check_planner_accounts.mjs <address>` checks a deployed project. It creates and changes nothing.
