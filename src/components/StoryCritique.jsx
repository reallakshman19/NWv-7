import React, { useMemo } from 'react';
import { buildStoryCritique } from '../services/storyCritique.js';
import './StoryCritique.css';

function Report({ detail }) {
  return (
    <div className="story-critique__report">
      <a href={detail.url} target="_blank" rel="noopener noreferrer">{detail.title}</a>
      <small>{detail.source} · {detail.type}{detail.publishedAt && <> · <time dateTime={new Date(detail.publishedAt).toISOString()}>{new Date(detail.publishedAt).toLocaleString()}</time></>}{detail.wire && <> · Wire credit: {detail.wire}</>}</small>
      {detail.excerpt && <p className="story-critique__excerpt">Publisher excerpt: {detail.excerpt}</p>}
    </div>
  );
}

export default function StoryCritique({ story }) {
  const review = useMemo(() => buildStoryCritique(story), [story]);
  if (!review) return null;
  return (
    <section className="story-critique" aria-label="Critique & sources">
      <h3>Critique &amp; sources</h3>
      <h4>What was reported</h4>
      {review.original ? <Report detail={review.original} /> : <p>The original report has no usable source link.</p>}
      <h4>Other coverage</h4>
      {review.furtherReports.length > 0
        ? review.furtherReports.map(report => <Report key={report.url} detail={report} />)
        : <p>No additional linked report is available in this review.</p>}
      {review.repeated > 0 && <p>{review.repeated} similar or wire-linked {review.repeated === 1 ? 'report was' : 'reports were'} grouped to avoid counting repeats as another perspective.</p>}
      <h4>What’s still unclear</h4>
      <p>This review compares available headlines and feed excerpts. It does not independently verify claims. Check the original links for context and any later corrections.</p>
    </section>
  );
}
