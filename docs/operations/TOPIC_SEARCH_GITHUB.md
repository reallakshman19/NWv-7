# Automatic topic search by a scheduled job

GitHub Pages cannot run code, so a scheduled job searches Google News for
Following. It reads a list of topics from a separate public repository, saves
what it finds there, and the app reads the result.

That repository is named once, in `src/config/publicStore.js`. It also holds the [site for family and friends](FAMILY_SITE.md). The search uses two files there:

| File | Written by | Contents |
| --- | --- | --- |
| `topics/list.txt` | the owner | one topic per line |
| `topics/results.json` | the job | title, link, publisher and time of each report |

No code, link or name from this repository is written there. Commits carry only
the storage repository's own name, and a report that names this project is left out.

## Set up once

1. Sign in to GitHub as the owner of the storage repository. The key's account shows in that repository's public activity, so do not use another one.
2. Create a fine-grained personal access token: **Only select repositories**, the storage repository alone, and **Contents: Read and write**. Choose an expiry you will remember to renew, or none.
3. In this repository open **Settings, Secrets and variables, Actions** and add it as a repository secret named `TOPIC_STORE_TOKEN`.
4. Run **Topic Search** once from the Actions tab, or wait for the next news job. The first run creates both files with the four starter topics.

Until the secret exists the job does nothing, and the app looks as it did before.

## Change the topics

Sign in to GitHub as the storage repository's owner. In Following, use **Copy my
topics** and **Open the list**, replace everything there and save. If GitHub
offers to fork the repository, stop: that is another account, and a fork would
publicly link the two.

A line can also be typed by hand. It uses Google News search words, with an
optional region or language at the end:

```
Cricket
"Virat Kohli" OR "King Kohli" -IPL
Budget [GB]
தேர்தல் [ta]
```

The first 24 topics are searched. The list, the results and their earlier
versions are public.

## When it runs

After nine of the data jobs, and every three hours on its own. GitHub skips many
timed runs, which is why the data jobs act as the clock. Over six days in December
2026 they would have started about 18 searches a day, usually an hour apart and
at worst about four. Data jobs restarted by the recovery job do not count, because
GitHub lets a run started by its own token start nothing else.

Each topic is searched at most once in 25 minutes. Every search asks for today and for the past week
separately, because one search returns at most 100 reports.

If Google News refuses a search, earlier results stay. If the key stops
working, only the timed runs fail, so an expired key does not send an email
after every data job.

## Turn it off

Delete the secret. To remove the results from the app as well, delete `topics/list.txt`.
