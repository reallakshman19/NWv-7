# The app in Tamil

Settings > General > **Language / மொழி** switches between English and Tamil. The choice is kept on the device and is part of the settings backup.

| In Tamil | Still in English |
| --- | --- |
| Menu, page headers, Home, Up Ahead, Planner, Following, Weather, Hub, Settings, More, Refresh | Insight, Newspaper, both Market pages, the data health pages and the data audit windows |
| Dates and times ("Thu 24 Dec"), the main cities, weather words | News headlines and summaries, names of people, teams and publishers |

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

## Check

```bash
npx vitest run src/i18n
npm run build && TAMIL_DIST=dist node scripts/test_tamil_browser.mjs
```
