# Automatic topic search for the GitHub Pages site

GitHub Pages cannot run code, so Following can search the web by itself only
through a small service. This Netlify project holds that one function. The site
itself stays on GitHub Pages.

This is optional. `TOPIC_SEARCH_GITHUB.md` describes a scheduled job that needs no
Netlify project. This service searches more often, but only while the app is open.

## Set up once

1. In Netlify choose **Add new project**, then **Import an existing project**, and pick this repository.
2. Set **Base directory** to `netlify/search-only`. Leave the other settings as they are; `netlify.toml` in that folder supplies them.
3. Choose a project name that does not contain your own name or the repository's, because the address is visible in the public app. The release scan can reject one that does.
4. Deploy. Then turn on **Stopped builds** in the project's build settings. News data is committed all day, and this function rarely changes.
5. In GitHub open **Settings, Secrets and variables, Actions, Variables** and add `VITE_TOPIC_SEARCH_URL` with the value `https://<project>.netlify.app/api/public/topic-search`.
6. Publish the site again. In Following, choose **Search automatically**.

## What it does

- It accepts requests only from pages at the address in `functions/topic-search.mjs`. Change it there if the site moves.
- It contacts Google News only. Topic words arrive in the request body, and the function neither logs nor stores them.
- To turn it off, delete the variable and publish again. Following returns to searching only when asked.

The `ignore` rule in `netlify.toml` also skips deploys for unrelated commits, as a second safeguard.
