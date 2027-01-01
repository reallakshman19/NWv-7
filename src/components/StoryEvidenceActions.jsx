import React, { useMemo } from 'react';
import { FiLink2, FiMessageSquare } from 'react-icons/fi';
import { buildStoryCritique } from '../services/storyCritique.js';
import './StoryCritique.css';

export default function StoryEvidenceActions({ story, onOpen, panel, panelId, section = '' }) {
  const review = useMemo(() => buildStoryCritique(story, { section }), [story, section]);
  const count = review?.linkedSourceCount ?? 0;
  const hasViews = Boolean(review?.views.length);
  const sourceLabel = "Sources (" + count + " independent linked " + (count === 1 ? "source" : "sources") + ")";
  const otherLabel = hasViews ? 'Other views' : 'Other views (no distinct viewpoints found)';
  const state = next => panelId
    ? { 'aria-expanded': panel === next, 'aria-controls': panelId }
    : { 'aria-haspopup': 'dialog' };

  return <span className="story-evidence-controls">
    <button type="button" className="story-evidence-icon" aria-label={sourceLabel} title={sourceLabel}
      {...state('sources')} onClick={event => onOpen(event, 'sources')}>
      <FiLink2 aria-hidden="true" focusable="false" />
      <span aria-hidden="true" className="story-evidence-count">{count}</span>
    </button>
    <button type="button" className="story-evidence-icon" aria-label={otherLabel} title={otherLabel}
      disabled={!hasViews} {...state('views')} onClick={event => onOpen(event, 'views')}>
      <FiMessageSquare aria-hidden="true" focusable="false" />
    </button>
  </span>;
}
