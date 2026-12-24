import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { shortenSourceLabel } from '../../utils/storyMeta';
import { storyAge } from '../../utils/storyAge.js';
import { sanitizeHtmlText } from '../../utils/htmlText.js';

const link = row => row.link || row.url;

/** One story. Other publishers' reports of it open underneath. */
export default function HubStoryCard({ card, lead = false, subLabel = '' }) {
  const [open, setOpen] = useState(false);
  const [broken, setBroken] = useState(false);
  const title = sanitizeHtmlText(card.title);
  const lang = card.language === 'ta' ? 'ta' : undefined;
  const others = card.reports.filter(row => link(row) !== link(card));
  return (
    <article className={`hub-card${lead ? ' hub-card--lead' : ''}`}>
      <a className="hub-card__main" href={link(card)} target="_blank" rel="noopener noreferrer">
        {card.imageUrl && !broken && <img src={card.imageUrl} alt="" loading="lazy" onError={() => setBroken(true)} />}
        <span className="hub-card__body">
          {(card.favourite || subLabel) && <span className="hub-card__tag">{card.favourite ? `★ ${card.favourite}` : subLabel}</span>}
          <strong className="hub-card__title" lang={lang}>{title}</strong>
          {lead && card.summary && <span className="hub-card__summary" lang={lang}>{sanitizeHtmlText(card.summary, { maxLength: 180 })}</span>}
          <span className="hub-card__meta"><span title={card.source}>{shortenSourceLabel(card.source)}</span> · {storyAge(card.latestAt)}</span>
        </span>
      </a>
      <div className="hub-card__actions">
        {others.length > 0 && <button type="button" aria-expanded={open} onClick={() => setOpen(value => !value)}>
          {card.sourceCount > 1 ? `${card.sourceCount} sources` : `${card.reports.length} reports`} {open ? '▴' : '▾'}</button>}
        <Link to={`/following?follow=${encodeURIComponent(card.favourite || title)}${card.favourite ? '' : '&type=story'}`} aria-label={`Follow: ${card.favourite || title}`}>＋ Follow</Link>
      </div>
      {open && <ul className="hub-card__reports">{others.map((row, index) => (
        <li key={`${link(row)}:${index}`}><a href={link(row)} target="_blank" rel="noopener noreferrer">{sanitizeHtmlText(row.title)}</a>
          <small>{shortenSourceLabel(row.source)} · {storyAge(row.publishedAt)}</small></li>))}</ul>}
    </article>
  );
}
