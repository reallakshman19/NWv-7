import React, { useMemo } from 'react';
import { Link } from 'react-router-dom';
import HubStoryCard from '../../components/hub/HubStoryCard.jsx';
import { buildHubFeed } from '../../services/hub/hubFeed.js';
import { useTamilNews } from '../../hooks/useTamilNews.js';
import { hubCategory } from '../../config/hubCategories.js';
import '../../components/hub/hub.css';

const SHOWN = 6;

/** The best current stories of Tamil publishers, above the English news. */
export default function TamilHeadlines({ settings }) {
  const { stories, loaded } = useTamilNews(true);
  const cards = useMemo(() => (stories.length
    ? buildHubFeed({ 'tamil-news': stories }, { settings }).categories.find(row => row.id === 'tamil-news').stories
    : []), [stories, settings]);
  if (!cards.length && !loaded) return null;
  const subs = new Map(hubCategory('tamil-news').subs.map(row => [row.id, row.label]));
  return (
    <section id="tamil-news" className="hub hub-section" aria-label="Tamil news">
      <div className="hub-section__head">
        <h2><span aria-hidden="true">📰</span> Tamil news</h2>
        {cards.length > SHOWN && <Link to="/tech-social?c=tamil-news">See all {cards.length} ›</Link>}
      </div>
      {cards.length > 0
        ? <div className="hub-grid">{cards.slice(0, SHOWN).map((card, index) => (
          <HubStoryCard key={card.url || card.id} card={card} lead={index === 0} subLabel={subs.get(card.hubSub)} />))}</div>
        : <p className="hub-note">Tamil news could not be loaded. The news below is in English.</p>}
    </section>
  );
}
