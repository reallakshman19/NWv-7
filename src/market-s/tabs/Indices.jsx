import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  NSE_HEATMAP_URL, NSE_INDICES_URL, WORLD_INDICES_URL, heatmap, plenitude, quotesList, sensexHeatmap, tradingView,
} from '../data/widgets.js';
import { EXCHANGES, exchangeState, localDay, localTime } from '../refresh/exchangeClock.js';
import { nextNseHoliday } from '../refresh/nseClock.js';
import { marketSPath } from '../registry.js';
import { useMarketS } from '../ui/context.js';
import { formatDay } from '../ui/format.js';
import { INDEX_CHOICES, useList } from '../ui/lists.js';
import { Choice } from '../ui/parts.jsx';
import { WidgetBox } from '../ui/WidgetBox.jsx';
import { IndexBox, SensexBox } from './boxes.jsx';
import { IndexFunds } from './IndexFunds.jsx';

function PickIndices({ list, setList, max }) {
  const [open, setOpen] = useState(false);
  const change = (id, on) => setList(on ? [...list, id] : list.filter(other => other !== id));
  return <div className="ms-pick">
    <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}>Choose up to {max}</button>
    {open && <fieldset><legend>Indices to show</legend>
      {Object.entries(INDEX_CHOICES).map(([id, name]) => <label key={id}>
        <input type="checkbox" checked={list.includes(id)} disabled={list.includes(id) ? list.length === 1 : list.length >= max}
          onChange={event => change(id, event.target.checked)} /> {name}
      </label>)}
    </fieldset>}
  </div>;
}

function India() {
  const { now, session } = useMarketS();
  const [list, setList, max] = useList('indices');
  const [holiday] = nextNseHoliday(now);
  return <div className="ms-columns">
    <div className="ms-stack">
      <IndexBox key={list.join()} list={list} />
      <PickIndices list={list} setList={setList} max={max} />
    </div>
    <div className="ms-stack">
      <SensexBox chart />
      <section className="ms-box"><h2>Session</h2>
        <dl className="ms-facts">
          <dt>Now</dt><dd>{session.text}</dd>
          <dt>Hours</dt><dd>Open 09:15 to 15:30 IST, closing auction to 15:40</dd>
          <dt>Next holiday</dt><dd>{holiday ? `${formatDay(holiday.date, now)}, ${holiday.name}` : 'Not in the app yet'}</dd>
        </dl>
      </section>
    </div>
  </div>;
}

function Sectors() {
  const { theme } = useMarketS();
  const [bank, setBank] = useState(false);
  return <div className="ms-columns">
    <WidgetBox title="Sectors today" links={[['NSE page', NSE_INDICES_URL]]} spare={<IndexFunds list={['nifty-bank', 'nifty-financial-services']} />}
      sources={[plenitude('sectors', { count: 12 }, theme, 760, 650), { ...heatmap(false, theme), title: 'NIFTY 50 heatmap, usually the previous close' }]} />
    <div className="ms-stack">
      <Choice label="Heatmap" value={bank} onChange={setBank} options={[[false, 'NIFTY 50'], [true, 'Bank NIFTY']]} />
      <WidgetBox key={String(bank)} title={`${bank ? 'Bank NIFTY' : 'NIFTY 50'} heatmap`} links={[['NSE page', NSE_HEATMAP_URL]]}
        sources={[heatmap(bank, theme), { ...sensexHeatmap(theme), title: 'SENSEX heatmap', note: null, lastResort: true }]}
        note="Usually shows the previous close. The provider prints the date in the box." />
    </div>
  </div>;
}

const WORLD = [
  ['FOREXCOM:SPXUSD', 'S&P 500'], ['FOREXCOM:NSXUSD', 'Nasdaq 100'], ['FOREXCOM:DJI', 'Dow Jones'], ['INDEX:NKY', 'Nikkei 225'],
  ['INDEX:DEU40', 'DAX'], ['FOREXCOM:UKXGBP', 'FTSE 100'], ['OANDA:XAUUSD', 'Gold, USD/oz'], ['TVC:UKOIL', 'Brent crude'],
];

function World() {
  const { theme, now, session } = useMarketS();
  // While closed, the next change is the pre-open, 15 minutes before trading.
  const opens = session.phase === 'preopen' ? session.changesAt : session.changesAt + 15 * 60_000;
  const mumbai = session.open ? `open to ${localTime(session.changesAt)}` : `opens ${localDay(opens)} ${localTime(opens)}`;
  return <div className="ms-columns">
    <WidgetBox title="World prices" links={[['Google Finance', WORLD_INDICES_URL]]} sources={[quotesList('World', WORLD, theme), { ...plenitude('commodities', {}, theme, 540, 520), title: 'Commodities', note: 'World prices did not load, so this shows commodities.', lastResort: true }]}
      note="US and UK prices come from a broker's feed, so they can differ slightly from the exchange." />
    <div className="ms-stack">
      <section className="ms-box"><h2>Market clock, your time</h2>
        <dl className="ms-facts">
          {EXCHANGES.map(([city, zone, open, close]) => <React.Fragment key={city}><dt>{city}</dt><dd>{exchangeState(zone, open, close, now).text}</dd></React.Fragment>)}
          <dt>Mumbai</dt><dd>{mumbai}</dd>
        </dl>
        <p className="ms-note">Tokyo, London and New York holidays are not checked.</p>
      </section>
      <WidgetBox title="World market news" sources={[tradingView('timeline', { feedMode: 'market', market: 'stock', displayMode: 'compact' }, theme, 420, 420)]}
        spare={<p>Indian market news comes another way: <Link to={marketSPath({ tab: 'news' })}>Headlines</Link></p>} />
    </div>
  </div>;
}

export default function Indices({ sub }) {
  if (sub === 'sectors') return <Sectors />;
  if (sub === 'world') return <World />;
  return <India />;
}
