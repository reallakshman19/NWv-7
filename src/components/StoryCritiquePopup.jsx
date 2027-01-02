import React, { useEffect, useState } from 'react';
import { doubtfulReports } from '../services/storyAngles/index.js';
import { newsUrl } from '../services/newsStoryIdentity.js';
import { buildStoryCritique, sourceLink } from '../services/storyCritique.js';
import { sanitizeHtmlText } from '../utils/htmlText.js';
import './StoryCritique.css';

const MAX_OTHERS = 6;
const headlineOf = row => sanitizeHtmlText(row.title || row.headline, { maxLength: 200 });

/** The other reports of the event, one per publisher, without those that only a weak join ties to this story. */
function otherReports(story) {
  const rows = [story, ...story.newsEvidenceRows.filter(row => newsUrl(row) !== newsUrl(story))];
  const at = new Map(rows.map((row, index) => [newsUrl(row), index]));
  const links = (story.eventLinks || []).map(link => ({ ...link, from: at.get(newsUrl({ url: link.from })), to: at.get(newsUrl({ url: link.to })) })).filter(({ from, to }) => from !== undefined && to !== undefined);
  const doubtful = new Set(doubtfulReports(links, rows.length));
  const seen = new Set([story.source]);
  return rows.filter((row, index) => index && !doubtful.has(index) && sourceLink(row) && !seen.has(row.source) && seen.add(row.source)).slice(0, MAX_OTHERS);
}

/** What opens from the Critique button of one story. `critique`: { state, withReports } of useNewMainRanking. */
export default function StoryCritiquePopup({ story, critique }) {
  const { state, withReports } = critique;
  const [review, setReview] = useState(null);
  // The popup opens first; reading the reports may take a moment on a phone.
  useEffect(() => {
    if (!withReports) return undefined;
    const timer = setTimeout(() => {
      const whole = withReports(story);
      setReview({ views: buildStoryCritique(whole, { shared: true })?.views || [], others: otherReports(whole) });
    }, 0);
    return () => clearTimeout(timer);
  }, [story, withReports]);
  return (
    <section className="story-critique" aria-label="Critique">
      <h3 className="story-critique__story">{headlineOf(story)}</h3>
      <small>{story.source}</small>
      {!review && state !== 'failed' && <p role="status">Looking for other reports of this story…</p>}
      {!review && state === 'failed' && <p role="status">Other reports can't be read right now.</p>}
      {review?.views.map(view => (
        <div key={view.key} className="story-critique__report">
          <strong>{view.speaker}</strong> <small>{view.type}</small>
          <blockquote className="story-critique__words">{view.excerpt}</blockquote>
          <a href={view.url} target="_blank" rel="noopener noreferrer">{view.source || 'Read the report'}</a>
        </div>
      ))}
      {review && !review.views.length && <>
        <p>{review.others.length ? 'No one takes a different position in the reports we have.' : 'We have no other report of this story yet.'}</p>
        {review.others.length > 0 && <>
          <h4>Also reported by</h4>
          <ul className="story-critique__others">
            {review.others.map(row => <li key={newsUrl(row)}><a href={sourceLink(row)} target="_blank" rel="noopener noreferrer">{headlineOf(row)}</a> <small>{row.source}</small></li>)}
          </ul>
        </>}
      </>}
      {review?.views.length > 0 && <p>These are the speakers' own positions, in the publisher's words. They are not checked facts.</p>}
    </section>
  );
}
