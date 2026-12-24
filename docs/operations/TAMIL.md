# The app in Tamil

Settings > General > **Language / மொழி** switches between English and Tamil. The choice is kept on the device and is part of the settings backup.

| In Tamil | Still in English |
| --- | --- |
| Menu, page headers, Home, Up Ahead, Planner, Following, Weather, Hub, Settings, More, Refresh | Insight, Newspaper, both Market pages, the data health pages and the data audit windows |
| Dates and times ("Thu 24 Dec"), the main cities, weather words | Headlines of English publishers, names of people, teams and publishers |
| **Tamil news** from Tamil publishers, first on Home and in the Hub | The Timeline and Newspaper layouts of Home |

## How it works

The pages are written in English, and their code does not know about Tamil.

- `src/i18n/language.js` loads the rest only when Tamil is chosen. English readers download nothing extra.
- `src/i18n/pageTranslator.js` watches what React writes and replaces the words in the same text nodes before the browser paints. It never adds or removes a node.
- `src/i18n/translator.js` looks a text up. A text that is not in the list stays in English.
- `src/i18n/tamil/` holds the words, one file per area.

For text outside the page (a confirm box, a browser alert) wrap it: `window.confirm(say('Reset all settings to defaults?'))`.

## Add or correct a text

Edit the file for its area in `src/i18n/tamil/`. The key is the English text exactly as it appears:

```js
'Add item': 'சேர்',
'{n} idea[s] for {when}': '{when}: {n} யோசனைகள்',
```

`{n}` is a number, `{when}` a date or time, `{short}` up to four words, any other name any text, and `[s]` letters that may be missing. Use the narrowest one that fits. A loose rule such as `Pause {a}` would also change a headline, so labels like that belong in `labels.js`, which only screen readers and button tips use.

When an English text in the app changes, its Tamil stops matching and the English shows. Nothing breaks, but the key needs the same change.

- Mark words that must never change with `translate="no"`.
- "On This Day" must stay in English. Its switch finds that box by its heading.
- To add a page, take it out of `NOT_YET` in `pageTranslator.js` once its words are in.

## Tamil news

Headlines, short summaries and pictures come from the publishers' own RSS feeds, and each one links to the publisher. Nothing is translated.

- `config/tamil_sources.json` lists the feeds. A story's place (Tamil Nadu, India, World, Gulf, Cinema, Sports, Business) comes from the folder in its web address, listed in `pathGroups`. A story in any other folder is left out, and `skipPaths` leaves out horoscopes, crime desks and videos. Folders with an empty value go by the words in `wording`.
- `scripts/fetch_hub_categories.py --config config/tamil_sources.json` collects them, and the retention scripts with `config/tamil_retention_policy.json` write `public/newsdata/tamil_retained_latest.json`. The "Buzz Rolling Retention" job does this every three hours. When it fails, the last good file stays.
- The app downloads that file only for people who read the app in Tamil or switched **Tamil news** on under Customise Hub. The same switch turns it off, on Home too.
- Headlines about violent crime are ranked lower, not removed (`TAMIL_HARSH_WORDS` in `src/config/hubCategories.js`).

A publisher whose site refuses the collector is left out. Do not disguise the collector to get around that. Oneindia Tamil refuses it, and News18 Tamil, Zee Tamil and Dinakaran refused when tried in December 2026.

## Check

```bash
npx vitest run src/i18n src/hooks/useTamilNews.cert.test.jsx src/services/hub
python -m unittest discover -s scripts -p 'test_hub_categories.py'
npm run build && TAMIL_DIST=dist node scripts/test_tamil_browser.mjs
```
