import React from 'react';

const time = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Kolkata', weekday: 'short', day: 'numeric', month: 'short',
  hour: '2-digit', minute: '2-digit', hour12: false,
});
const clock = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hour12: false,
});

export default function EventSessionPreview({ session }) {
  return (
    <section className="ua-event-session-preview" aria-label="Verified session options">
      <p className="ua-source-context"><strong>Review preview</strong> · {session.sources.length} listings, 1 session</p>
      <p className="ua-source-context">
        <time dateTime={new Date(session.startAt).toISOString()}>{time.format(session.startAt)}</time>
        {session.endAt && <>–<time dateTime={new Date(session.endAt).toISOString()}>{clock.format(session.endAt)}</time></>}
        {' IST'}
      </p>
      <ul className="ua-session-option-list" aria-label="Registration and listing links">
        {session.options.map(option => (
          <li key={JSON.stringify([option.role, option.kind, option.url])}>
            <a href={option.url} target="_blank" rel="noopener noreferrer">{option.label} ↗</a>
          </li>
        ))}
      </ul>
      <details className="ua-source-context">
        <summary>Review {session.sources.length} original listings</summary>
        {session.timingNote && <p>{session.timingNote}</p>}
        <ul>
          {session.sources.map(source => (
            <li key={source.id}><a href={source.listing} target="_blank" rel="noopener noreferrer">{source.title} ↗</a></li>
          ))}
        </ul>
      </details>
    </section>
  );
}
