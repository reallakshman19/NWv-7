# The site for family and friends

The app has a second address for other people. It shows neither the name of this
repository nor its owner's user name. The public repository it lives in is named
once, in `src/config/publicStore.js`.

| What | Where | Written by |
| --- | --- | --- |
| The site | branch `site`, a single commit that is replaced each time | the `family` job of `pages-web-deploy.yml` |
| Market(Desktop) as a ZIP | `market-desktop.zip` beside the site | the same job, when Market(Desktop) changed |
| Shared lists | `market/shared.txt` on `main` | the owner, by hand |
| Topic list and results | `topics/` on `main` | see [TOPIC_SEARCH_GITHUB.md](TOPIC_SEARCH_GITHUB.md) |

## Set up once

1. The key from [TOPIC_SEARCH_GITHUB.md](TOPIC_SEARCH_GITHUB.md) is enough. It is the repository secret `TOPIC_STORE_TOKEN`.
2. Merge to main, or run **Deploy web app to GitHub Pages** by hand. The `family` job makes the `site` branch.
3. Sign in to GitHub as the owner of the public repository. There, open **Settings > Pages**, choose **Deploy from a branch**, then `site` and `/ (root)`, and save.
4. Open the address that page shows after a minute or two.

A browser keeps lists for each address apart. To take your own along, use the backup in Settings and the files in Settings > Market records.

## What keeps the names out

- The build has the source revision removed, and `scripts/prepare_netlify_release.mjs` searches every file and file name for the names, keys and revisions.
- `scripts/publish_family_site.mjs` searches everything again right before it publishes. One find stops it, and the site stays as it was.
- `scripts/pack_market_desktop.mjs` searches every file of the download the same way.
- Commits there carry only that repository's own name.

This hides nothing in this repository itself. While it is public, anyone who finds it can see where it publishes.

## Share a list

Signed in as the owner of the public repository, edit `market/shared.txt`:

```
[Stocks: Large companies]
RELIANCE, INFY, HDFCBANK

[Funds: To compare]
122639 words after the code are ignored

[Scan: Strong and busy]
CHANGE > 2 and VOLUME_X > 2
```

In Market(Desktop), **Data > Shared** writes this text for your own lists, scans
and layouts. It holds names and rules, never amounts, trades or notes. The file
and its earlier versions are public, so don't write anyone's name in it.

Quick Market info shows the stocks and funds under Stocks > My list and Funds >
My funds. Market(Desktop) shows everything under Data > Shared. Both make a copy
and never change what someone already has. A change is seen after a few minutes.

## When it runs

With every publication of the site. New data that comes less than ten minutes
after the last one waits for the next, because GitHub builds a branch at most
ten times an hour. The ZIP is made again only when a file of Market(Desktop)
changed. A downloaded copy looks once a day and says when a newer one is out.

If the key expires, only a merge to main or a run by hand fails. Timed runs leave
the site as it is and say so in their log.

## Moving to Netlify later

The build is the same. After `npm run build:netlify` and `npm run market:b:build`,
run `node scripts/pack_market_desktop.mjs dist` as the last step, because the
release check refuses ZIP files it did not make itself. Then change `FAMILY_SITE`
in `src/config/publicStore.js`. Keep the `site` branch for a while: downloaded
copies look there for a newer version.
