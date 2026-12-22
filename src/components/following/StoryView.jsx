import React, { useEffect, useState } from 'react';
import { StoryActions, StoryImage } from '../FollowingStories.jsx';
import { plural, reportNote } from './followingLabels.js';
import { storyAge } from '../../utils/storyAge.js';
import { sanitizeHtmlText } from '../../utils/htmlText.js';

const FIRST = 20;
const day = new Intl.DateTimeFormat(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
const clock = new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit' });

function byDay(reports) {
    const days = [];
    for (const report of reports) {
        const label = day.format(report.publishedAt);
        if (days.at(-1)?.label === label) days.at(-1).reports.push(report);
        else days.push({ label, reports: [report] });
    }
    return days;
}

function Report({ report, onRead, isRead }) {
    const note = reportNote(report);
    return (
        <li className={isRead(report) ? 'is-read' : ''}>
            <a href={report.url} target="_blank" rel="noopener noreferrer" onClick={() => onRead(report)}>{sanitizeHtmlText(report.title)}</a>
            <small>{report.source} · <time dateTime={new Date(report.publishedAt).toISOString()}>{clock.format(report.publishedAt)}</time>{note && ` · ${note}`}</small>
        </li>
    );
}

/** One story in full: what is new, then every report by day and angle. */
export default function StoryView({ story, topicId, isRead, onRead, onMark, onClose }) {
    // Opening the story clears its "new" mark, so hold on to what was new.
    const [arrived] = useState(() => (story.openedAt ? story.newReports : []));
    const [angle, setAngle] = useState('');
    const [all, setAll] = useState(false);
    useEffect(() => { onMark(topicId, story, { openedAt: Date.now() }); // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);
    const chosen = story.angles.find(row => row.id === angle);
    const reports = chosen?.reports || story.reports;
    const first = story.reports.at(-1);
    return (
        <article className="following-view" aria-label="Story">
            <button type="button" className="following-link" onClick={onClose}>← All stories</button>
            <h2>{sanitizeHtmlText(story.title)}</h2>
            <p className="following-note">{plural(story.publishers.length, 'source')} · {plural(story.reports.length, 'report')} · latest {storyAge(story.latestAt).toLowerCase()}</p>
            <StoryActions story={story} topicId={topicId} onMark={onMark} />
            <StoryImage src={story.image} className="following-view__image" />
            {story.summary && <p className="following-view__summary">{sanitizeHtmlText(story.summary)} <small>{story.summarySource}</small></p>}
            {arrived.length > 0 && <section className="following-view__new">
                <h3>Since you last opened this</h3>
                <ul className="following-reports">{arrived.slice(0, 6).map(report => <Report key={report.url} report={report} onRead={onRead} isRead={isRead} />)}</ul>
            </section>}
            <section>
                <h3>All reports</h3>
                <p className="following-note">First report: {first.source}, {day.format(first.publishedAt)} {clock.format(first.publishedAt)}.</p>
                {story.angles.length > 1 && <div className="following-chips" role="group" aria-label="Kind of report">
                    <button type="button" aria-pressed={!chosen} onClick={() => setAngle('')}>All {story.reports.length}</button>
                    {story.angles.map(row => <button type="button" key={row.id} aria-pressed={chosen === row} onClick={() => setAngle(row.id)}>{row.label} {row.reports.length}</button>)}
                </div>}
                {byDay(all ? reports : reports.slice(0, FIRST)).map(group => (
                    <div key={group.label} className="following-day">
                        <h4>{group.label}</h4>
                        <ul className="following-reports">{group.reports.map(report => <Report key={report.url} report={report} onRead={onRead} isRead={isRead} />)}</ul>
                    </div>
                ))}
                {!all && reports.length > FIRST && <button type="button" className="following-button" onClick={() => setAll(true)}>Show all {reports.length} reports</button>}
            </section>
        </article>
    );
}
