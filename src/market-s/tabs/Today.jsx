import React from 'react';
import { Link } from 'react-router-dom';
import { useFundStore } from '../../market/features/funds/fundStore.js';
import { shortFundName } from '../data/funds.js';
import { joinStories } from '../data/news.js';
import { metalChange, metalIn, metalTrend } from '../data/metals.js';
import { pairView } from '../data/rates.js';
import { marketSPath } from '../registry.js';
import { useMarketItems } from '../refresh/marketSEngine.js';
import { nextNseHoliday } from '../refresh/nseClock.js';
import { useMarketS } from '../ui/context.js';
import { formatClock, formatDay, formatNumber, formatWhen, isLive } from '../ui/format.js';
import { Change, SourceLine, TrendLine, Waiting } from '../ui/parts.jsx';
import { IndexBox, MoversBox, SensexBox } from './boxes.jsx';

const NEWS = ['news:pulse', 'news:mint', 'news:line', 'news:rbi'];
const INDICES = ['nifty-50', 'nifty-bank', 'india-vix'];

function NumberCard({ to, name, value, change, digits, detail, points, trendLabel }) {
  return <Link className="ms-card" to={to}>
    <span className="ms-card-name">{name}</span>
    <strong>{value}</strong>
    <Change value={change} digits={digits} />
    <TrendLine points={points} label={trendLabel} />
    <small>{detail}</small>
  </Link>;
}

function Rates({ read }) {
  const { now } = useMarketS();
  const rates = read('rates').value, gold = read('metal:XAU').value;
  const cards = ['USD/INR', 'OMR/INR'].map(pair => {
    const view = pairView(rates, pair);
    return <NumberCard key={pair} to={marketSPath({ tab: 'currency' })} name={pair} value={formatNumber(view?.rate)} change={view?.change} digits={2}
      points={view?.points} trendLabel={`${pair}, last 30 days`} detail={view ? formatDay(view.date, now) : 'Getting rates'} />;
  });
  return <section className="ms-cards" aria-label="Rates">
    {cards}
    <NumberCard to={marketSPath({ tab: 'currency', sub: 'gold' })} name="Gold 24K, INR/g" value={formatNumber(metalIn(gold, rates, 'INR'))}
      change={metalChange(gold, read('daystart').value)} points={metalTrend(gold, rates)} trendLabel="Gold in rupees, last 30 days"
      detail={gold ? `${isLive(gold.at, now) ? 'Live ' : ''}${formatWhen(gold.at, now)}` : 'Getting price'} />
  </section>;
}

function MyFunds({ read, codes }) {
  const { now } = useMarketS();
  const mine = codes.map(code => ({ code, state: read('fund:' + code) }));
  const newest = mine.map(({ state }) => state.value?.date).filter(Boolean).sort().at(-1);
  const detail = state => {
    if (!state.value) return state.failures ? 'no answer yet' : 'loading';
    return state.value.date === newest ? null : formatDay(state.value.date, now);
  };
  return <section className="ms-box">
    <h2><Link to={marketSPath({ tab: 'funds' })}>My funds{newest && `, NAV ${formatDay(newest, now)}`}</Link></h2>
    {!codes.length && <p className="ms-quiet">No funds added yet. <Link className="ms-button" to={marketSPath({ tab: 'funds', sub: 'find' })}>Find a fund</Link></p>}
    <ul className="ms-rows ms-short">{mine.map(({ code, state }) => <li key={code}>
      <Link to={marketSPath({ tab: 'funds', sub: 'mine', key: code })}>
        <span>{state.value ? shortFundName(state.value.name) : `Fund ${code}`} {detail(state) && <small>{detail(state)}</small>}</span>
        <span className="ms-num">{formatNumber(state.value?.nav, 2)}</span>
        <Change value={state.value?.day} />
      </Link>
    </li>)}</ul>
  </section>;
}

function Headlines({ read }) {
  const { now } = useMarketS();
  const states = NEWS.map(read);
  const { stories } = joinStories(states.map(state => state.value), now);
  return <section className="ms-box">
    <h2><Link to={marketSPath({ tab: 'news' })}>Headlines</Link></h2>
    {!stories.length && <Waiting state={states[0]} what="Headlines" />}
    <ul className="ms-rows ms-stories">{stories.slice(0, 5).map(story => <li key={story.url}>
      <a href={story.url} target="_blank" rel="noreferrer">
        <span>{story.title}</span><small>{formatWhen(story.at, now)}, {story.publisher}</small>
      </a>
    </li>)}</ul>
  </section>;
}

function ComingUp() {
  const { now } = useMarketS();
  const [holiday] = nextNseHoliday(now);
  return <section className="ms-box ms-coming" aria-label="Coming up">
    <h2>Coming up</h2>
    <Link className="ms-button" to={marketSPath({ tab: 'news', sub: 'ipo' })}>IPOs open now</Link>
    <Link className="ms-button" to={marketSPath({ tab: 'news', sub: 'calendar' })}>Results this week</Link>
    <Link className="ms-button" to={marketSPath({ tab: 'news', sub: 'calendar' })}>
      {holiday ? `NSE holiday ${formatDay(holiday.date, now)}` : 'NSE holidays'}</Link>
  </section>;
}

export default function Today() {
  const { savedCodes } = useFundStore().state;
  const codes = savedCodes.slice(0, 4);
  const read = useMarketItems(['rates', 'metal:XAU', 'daystart', ...codes.map(code => 'fund:' + code), ...NEWS]);
  const states = ['rates', 'metal:XAU'].map(read);
  return <div className="ms-today">
    <Rates read={read} />
    <div className="ms-columns">
      <div className="ms-stack">
        <IndexBox list={INDICES} title="Indices" />
        <div className="ms-wide-only"><SensexBox /></div>
        <div className="ms-wide-only"><MyFunds read={read} codes={codes} /></div>
      </div>
      <div className="ms-stack">
        <div className="ms-narrow-only"><MyFunds read={read} codes={codes} /></div>
        <MoversBox />
      </div>
    </div>
    <Headlines read={read} />
    <ComingUp />
    <SourceLine states={states}>{states[1].value && `Gold is the world price at ${formatClock(states[1].value.at)}, without duty or GST.`}</SourceLine>
  </div>;
}
