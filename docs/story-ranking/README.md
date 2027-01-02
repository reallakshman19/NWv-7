# Main page story ranking

The new ranking is in `src/services/storyRanking/`. Main keeps **today's ranking**. The new one shows only on a device where somebody turned it on.

## Compare both on Main

Settings > Advanced > **Try the new story ranking**. Classic Main then has two buttons above Top Stories, "New ranking" and "Today's ranking". The choice stays on that device. Off is the default, and then no code of the new ranking is loaded.

- It replaces Top Stories, World, India, Tamil Nadu and Muscat. Breaking news, Trending, the digest, the travel news, the quality grade and the Timeline and Newspaper layouts keep today's data.
- It reads the same edition as today's ranking and respects blocked words, sources, hidden sections and story counts.
- The info button of a story lists the rules that gave it its place.
- When there is no edition recent enough, Main shows today's ranking and says so.

The code is `src/services/newMainRanking/` (it runs in a worker), `src/hooks/useNewMainRanking.js` and `src/components/MainRankingSwitch.jsx`. `MainPage.newRanking.cert.test.jsx` proves that Main is unchanged while the switch is off.

To see it before it is merged, on a computer with this repository:

```bash
git fetch origin
git switch claude/main-story-ranking-core-t9atfg
git pull --no-rebase --no-edit origin main
npm ci
npm run dev
```

The `git pull` brings the current news into your own copy. Older news than 14 hours is too old for the new Top Stories.

## The rest of this folder

- `REPORT.md`: how well it works, today's ranking beside the new one, and what still fails.
- `LOCAL_AGENT_PROMPT.md`: the prompt for a local coding agent that measures and improves it. It also explains the modules, the settings files, the labels and the criteria.
- `scripts/story-ranking/cli.mjs`: extract the saved editions, replay both rankings, make sheets for judging, score.
- `scripts/story-ranking/labels/`: the judged sample. `labels-second-reader/`: the local agent's own labels for the final days.

Sources: city positions in `places_cities.json` come from [GeoNames](https://www.geonames.org/), CC BY 4.0.

## First measurement, 1 January 2027

Judged by one reader, not yet checked by the owner. Unseen days: 5 whole editions (765 stories), 100 sampled pairs, 60 dates. The rules were set on 68 other days.

| Measure | Target | New, tuning days | New, unseen days | Today's ranking, unseen days |
|---|---|---|---|---|
| Joins that are right, in the lists | 95% | 96.2% | 91.6% | 97.1% |
| Joins that are right, sampled pairs | 95% | not measured | 78.9% | 100% |
| Reports of one event joined, in the lists | 85% | 87.0% | 63.9% | 27.7% |
| Reports of one event joined, sampled pairs | 85% | not measured | 82.0% | 19.1% |
| Cards that repeat an event | at most 1% | 2.5% | 4.7% | 26.7% |
| Cards that repeat the same article | none | 0 | 0 | 16.0% |
| Place right | 97% | 98.2% | 95.8% | 83.0% |
| Kind of event right | 90% | 90.5% | 69.5% | 20.5% |
| Stated days right | 98% | 98.5% | 95.0% | not measured |
| Right story ahead | 85% | 96.9% | 89.2% | 85.6% |
| Important among the first 5 | 4 | 3.2 | 3.0 | 3.3 |
| Major events in the first 3 | 98% | 87.5% | 56.3% | 62.5% |

The failures of these five unseen editions were read once, after the first scoring. No rule was changed because of them.
