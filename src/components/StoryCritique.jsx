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
      <p>{review.linkedSourceCount === 0 ? 'No independent sources linked.'
        : review.linkedSourceCount === 1 ? '1 independent source linked.'
          : review.linkedSourceCount + ' independent sources linked.'}</p>
      {Number(story.sourceCount) > 1 && Number(story.sourceCount) !== review.linkedSourceCount &&
        <p>Feed corroboration: {Number(story.sourceCount)} sources reported by the feed. This is separate from the independent links shown here.</p>}
      <h4>What was reported</h4>
      {review.original ? <Report detail={review.original} /> : <p>The original report has no usable source link.</p>}
      <h4>Other coverage</h4>
      {review.furtherReports.length > 0
        ? review.furtherReports.map(report => <Report key={report.url} detail={report} />)
        : review.linkedSourceCount === 1 && review.original
          ? <p>Original report only. No additional independent report linked.</p>
          : <p>No additional linked report is available in this review.</p>}
      {review.linkedSourceCount === 1 && review.furtherReports.length > 0 &&
        <p>Additional links do not add another independent source.</p>}
      {review.repeated > 0 && <p>{review.repeated} similar or wire-linked {review.repeated === 1 ? 'report was' : 'reports were'} grouped so copied reporting is not counted as additional coverage.</p>}
      <h4>What’s still unclear</h4>
      <p>This review compares available headlines and feed excerpts. It does not independently verify claims. Check the original links for context and any later corrections.</p>
    </section>
  );
}
