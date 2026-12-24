import React, { useId, useState } from 'react';
import { Link } from 'react-router-dom';
import { shortenSourceLabel } from '../../utils/storyMeta';
import { storyAge } from '../../utils/storyAge.js';
import './trending.css';

const REPORTS = 6;

function Topic({ topic, rank, open, onToggle }) {
  const panel = useId();
  const [broken, setBroken] = useState(false);
  const seen = new Set();
  const reports = topic.reports.filter(row => !seen.has(row.title) && seen.add(row.title)).slice(0, REPORTS);
  const name = topic.label || topic.title;
  return (
    <li className="trending__item" data-open={open || undefined}>
      <button type="button" className="trending__row" aria-expanded={open} aria-controls={panel} onClick={onToggle}>
        <span className="trending__rank" aria-hidden="true">{rank}</span>
        <span className="trending__text">
          {topic.label && <strong className="trending__name" translate="no">{topic.label}</strong>}
          <span className="trending__meta"><span>{topic.publishers} sources</span> · <span>{storyAge(topic.latestAt)}</span></span>
          <span className="trending__headline" translate="no">{topic.title}</span>
        </span>
        <span className="trending__chevron" aria-hidden="true" />
      </button>
      {open && <div id={panel} className="trending__more">
        {topic.image && !broken && <img src={topic.image} alt="" loading="lazy" onError={() => setBroken(true)} />}
        {topic.summary && <p translate="no">{topic.summary}</p>}
        <ul>{reports.map(row => (
          <li key={row.url || row.title}>
            {row.url ? <a href={row.url} target="_blank" rel="noopener noreferrer" translate="no">{row.title}</a> : <span translate="no">{row.title}</span>}
            <small><span translate="no">{shortenSourceLabel(row.source)}</span> · <span>{storyAge(row.at)}</span></small>
          </li>))}</ul>
        <Link className="trending__follow" to={`/following?follow=${encodeURIComponent(name)}${topic.label ? '' : '&type=story'}`} aria-label={`Follow: ${name}`}>＋ Follow</Link>
      </div>}
    </li>
  );
}

/** Topics several publishers write about now. A tap opens the reports behind one. */
export default function Trending({ topics, first = 4 }) {
  const [openId, setOpenId] = useState(null);
  const [all, setAll] = useState(false);
  const shown = all ? topics : topics.slice(0, first);
  return (
    <section id="trending" className="topline trending" aria-label="Trending now">
      <div className="trending__head">
        <h2 className="topline__label"><span aria-hidden="true">🔥</span> <span>Trending now</span></h2>
        {topics.length > first && <button type="button" aria-expanded={all} onClick={() => setAll(value => !value)}>{all ? 'Show less' : `Show all ${topics.length}`}</button>}
      </div>
      <ol className="trending__list">{shown.map((topic, index) => (
        <Topic key={topic.id} topic={topic} rank={index + 1} open={openId === topic.id}
          onToggle={() => setOpenId(id => (id === topic.id ? null : topic.id))} />))}</ol>
    </section>
  );
}
