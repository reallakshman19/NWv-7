import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useFundStore } from '../../market/features/funds/fundStore.js';
import { useWatchlist } from '../../market/features/equity/watchlistStore.js';
import { joinStories, mineMatcher } from '../data/news.js';
import { plenitude, tradingView } from '../data/widgets.js';
import { useMarketItems } from '../refresh/marketSEngine.js';
import { marketSPath } from '../registry.js';
import { NEWS_ITEMS } from '../refresh/sourcePlan.js';
import { holidayYearKnown, istDate, monthlyExpiry, nextNseHoliday } from '../refresh/nseClock.js';
import { useMarketS } from '../ui/context.js';
import { formatDay, formatWhen } from '../ui/format.js';
import { useFirstFill } from '../../hooks/useFirstFill.js';
import { Choice, SourceLine, Waiting } from '../ui/parts.jsx';
import { WidgetBox } from '../ui/WidgetBox.jsx';

const FILTERS = [['all', 'All'], ['markets', 'Markets'], ['economy', 'Economy'], ['gold', 'Gold, oil'], ['funds', 'Funds'], ['mine', 'Mine'], ['official', 'Official']];
const PAGE = 25;

function Headlines() {
  const { now } = useMarketS();
  const read = useMarketItems(NEWS_ITEMS);
  const states = NEWS_ITEMS.map(read);
  const filled = useFirstFill(states.every(state => state.value || state.failures > 0));
  const [filter, setFilter] = useState('all');
  const [query, setQuery] = useState('');
  const [count, setCount] = useState(PAGE);
  const { keys } = useWatchlist();
  const { savedCodes } = useFundStore().state;
  const funds = useMarketItems(savedCodes.map(code => 'fund:' + code));
  const { stories, hidden } = joinStories(filled ? states.map(state => state.value) : [], now);
  const isMine = useMemo(
    () => mineMatcher(keys, savedCodes.map(code => funds('fund:' + code).value?.name)), [keys, savedCodes, funds]);
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const list = stories.filter(story => (filter === 'all' || (filter === 'mine' ? isMine(story.title) : story.topics.includes(filter)))
    && words.every(word => `${story.title} ${story.publisher}`.toLowerCase().includes(word)));
  const pick = id => { setFilter(id); setCount(PAGE); };
  return <div className="ms-stack">
    <div className="ms-line">
      <Choice label="Topic" value={filter} onChange={pick} options={FILTERS} />
      <input type="search" aria-label="Search news" placeholder="Search news" value={query} onChange={event => { setQuery(event.target.value); setCount(PAGE); }} />
    </div>
    <section className="ms-box" aria-label="Headlines">
      {!stories.length && <Waiting state={states[0]} what="Headlines" />}
      {stories.length > 0 && !list.length && <p className="ms-quiet">{filter === 'mine' ? 'No story names your stocks or funds.' : 'No story matches.'}</p>}
      <ul className="ms-rows ms-stories">{list.slice(0, count).map(story => <li key={story.url}>
        <a href={story.url} target="_blank" rel="noreferrer"><span>{story.title}</span>
          <small>{story.day ? formatDay(story.day, now) : formatWhen(story.at, now)}, {story.publisher}{story.also.length > 0 && `, also ${story.also.map(row => row.publisher).join(', ')}`}</small></a>
      </li>)}</ul>
      {list.length > count && <button type="button" onClick={() => setCount(count + PAGE)}>Show more</button>}
    </section>
    <SourceLine states={states}>One story from several outlets shows once.{hidden > 0 && ` ${hidden} off-topic hidden.`}</SourceLine>
  </div>;
}

const OFFICIAL_IPO = [
  ['NSE issues', 'https://www.nseindia.com/market-data/all-upcoming-issues-ipo'], ['BSE issues', 'https://www.bseindia.com/publicissue.html'],
  ['SEBI filings', 'https://www.sebi.gov.in/sebiweb/home/HomeAction.do?doListing=yes&sid=3&ssid=15&smid=10'], ['AMFI new funds', 'https://www.amfiindia.com/new-fund-offer'],
];

function Ipo() {
  const { theme } = useMarketS();
  return <div className="ms-stack">
    <div className="ms-columns">
      <WidgetBox title="Open now" sources={[plenitude('ipo', { show: 'open', count: 5 }, theme, 620, 660)]} spare={<p>The official pages below list the same issues.</p>} />
      <WidgetBox title="Upcoming" sources={[plenitude('ipo', { show: 'upcoming', count: 5 }, theme, 345)]} />
    </div>
    <section className="ms-box"><h2>Official pages</h2>
      <div className="ms-line">{OFFICIAL_IPO.map(([name, href]) => <a key={name} className="ms-button" href={href} target="_blank" rel="noreferrer">{name}</a>)}</div>
      <p className="ms-note">Bids above 1x mean more shares were asked for than are on offer.</p>
    </section>
  </div>;
}

function Calendar() {
  const { theme, now } = useMarketS();
  const holidays = nextNseHoliday(now, 4);
  const today = istDate(now);
  const nextYear = Number(today.slice(0, 4)) + 1;
  const missing = [nextYear - 1, nextYear].filter(year => !holidayYearKnown(year));
  const nextMonth = new Date(Date.UTC(Number(today.slice(0, 4)), Number(today.slice(5, 7)), 1)).toISOString().slice(0, 10);
  const expiry = [monthlyExpiry(today), monthlyExpiry(nextMonth)].find(date => date >= today);
  const days = [...holidays.map(row => [row.date, `NSE closed, ${row.name}`]), [expiry, 'Monthly NSE expiry']].sort(([a], [b]) => a.localeCompare(b));
  return <div className="ms-stack">
    <section className="ms-box"><h2>Market days</h2>
      <dl className="ms-facts">{days.map(([date, text]) => <React.Fragment key={date + text}><dt>{formatDay(date, now)}</dt><dd>{text}</dd></React.Fragment>)}</dl>
      {missing.length > 0 && <p className="ms-note">{missing[0]} holidays are not in the app yet. NSE usually publishes them in December.</p>}
    </section>
    <div className="ms-columns">
      <WidgetBox title="Results this week" sources={[plenitude('results', { days: 7, count: 6 }, theme, 580, 560)]}
        links={[['BSE result dates', 'https://www.bseindia.com/corporates/Forth_Results.html']]} />
      <WidgetBox title="Economic events, India and US" sources={[tradingView('events', { importanceFilter: '0,1', countryFilter: 'in,us' }, theme, 480, 560)]} note="Times follow your device."
        spare={<p>What the ministries have published is under <Link to={marketSPath({ tab: 'currency', sub: 'economy' })}>Crypto and economy</Link></p>} />
    </div>
  </div>;
}

export default function News({ sub }) {
  if (sub === 'ipo') return <Ipo />;
  if (sub === 'calendar') return <Calendar />;
  return <Headlines />;
}
