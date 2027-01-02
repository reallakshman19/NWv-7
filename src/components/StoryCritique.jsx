import React, { useMemo } from 'react';
import { buildStoryCritique } from '../services/storyCritique.js';
import './StoryCritique.css';

function sourceSummary(count) {
  if (count === 0) return 'No separate source is linked yet.';
  return count === 1 ? 'One source is linked so far.' : `${count} separate sources are linked.`;
}

function Report({ detail, original = false }) {
  const notes = [detail.type !== 'Reported coverage' && detail.type, detail.wire && `Credits ${detail.wire}`].filter(Boolean);
  return (
    <li className="story-critique__report" data-original={original || undefined}>
      <div className="story-critique__byline">
        <strong>{detail.source}</strong>
        {detail.publishedAt && <time dateTime={new Date(detail.publishedAt).toISOString()}>{new Date(detail.publishedAt).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}</time>}
      </div>
      <a href={detail.url} target="_blank" rel="noopener noreferrer">{detail.title}</a>
      {detail.excerpt && <p className="story-critique__excerpt">{detail.excerpt}</p>}
      {notes.length > 0 && <small>{notes.join(' · ')}</small>}
    </li>
  );
}

export default function StoryCritique({ story, panel = "sources", section = "" }) {
  const review = useMemo(() => buildStoryCritique(story, { section }), [story, section]);
  if (panel === 'views') return (
    <section className="story-critique" aria-label="Other views">
      <h3>Other views</h3>
      {!review?.views.length ? <p>No distinct viewpoint found in the available coverage.</p> :
        review.views.map(view => <div key={view.key} className="story-critique__report">
          <strong>{view.speaker}</strong> <small>{view.type}</small>
          <p>Responding to: {view.context}</p>
          <p>Publisher excerpt: {view.excerpt}</p>
          <a href={view.url} target="_blank" rel="noopener noreferrer">{view.title}</a>
          <small>{view.source}</small>
        </div>)}
      <p>These are attributed viewpoints, not independently verified claims.</p>
    </section>
  );
  if (!review) return null;
  return (
    <section className="story-critique" aria-label="Sources">
      <h3>Sources</h3>
      <p>{sourceSummary(review.linkedSourceCount)}</p>
      {review.original || review.furtherReports.length > 0
        ? <ul className="story-critique__reports">
            {[review.original, ...review.furtherReports].filter(Boolean).map(report => <Report key={report.url} detail={report} original={report === review.original} />)}
          </ul>
        : <p>This report has no link to open.</p>}
      {review.linkedSourceCount === 1 && review.furtherReports.length > 0 &&
        <p>These reports come from the same source, so they count once.</p>}
      {review.repeated > 0 &&
        <p>{review.repeated === 1 ? '1 more report repeats the same text, so it is not counted.' : `${review.repeated} more reports repeat the same text, so they are not counted.`}</p>}
      {Number(story.sourceCount) > 1 && Number(story.sourceCount) !== review.linkedSourceCount &&
        <p>The news feed counts {Number(story.sourceCount)} sources. Only those with a link are listed here.</p>}
      <p className="story-critique__caution">The app compares headlines and short extracts. It does not check the facts, so open a report for the full story.</p>
    </section>
  );
}
