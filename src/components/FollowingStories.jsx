import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { storyAge } from '../utils/storyAge.js';
import { shortenSourceLabel } from '../utils/storyMeta';
import { sanitizeHtmlText } from '../utils/htmlText.js';
import { plural, reportNote } from './following/followingLabels.js';

export function StoryImage({ src, className }) {
    const [broken, setBroken] = useState(false);
    return src && !broken ? <img className={className} src={src} alt="" loading="lazy" onError={() => setBroken(true)} /> : null;
}

function StoryCard({ story, topicId, lead, actions, active, onRead, onMark }) {
    const title = sanitizeHtmlText(story.title);
    const single = story.reports.length === 1;
    const open = () => { onMark(topicId, story, { openedAt: Date.now() }); if (single) onRead(story.lead); };
    const note = reportNote(story.lead);
    return (
        <li className={`following-story${lead ? ' following-story--lead' : ''}${active ? ' is-active' : ''}`} data-story-read={story.read ? 'true' : 'false'}>
            <StoryImage src={story.image} className="following-story__image" />
            <div className="following-story__body">
                {single
                    ? <a className="following-story__title" href={story.lead.url} target="_blank" rel="noopener noreferrer" onClick={open}>{title}</a>
                    : <Link className="following-story__title" to={`/following/${topicId}?story=${story.id}`}>{title}</Link>}
                {lead && story.summary && <p className="following-story__summary">{sanitizeHtmlText(story.summary, { maxLength: 200 })}</p>}
                <div className="following-story__meta">
                    {story.pinned && <span className="following-story__new">★ Following</span>}
                    {story.newReports.length > 0 ? <span className="following-story__new">{plural(story.newReports.length, 'new report')}</span>
                        : !story.read && story.section !== 'earlier' && <span className="following-story__new">Unread</span>}
                    <span>{single ? shortenSourceLabel(story.lead.source) : `${plural(story.publishers.length, 'source')} · ${plural(story.reports.length, 'report')}`}</span>
                    <time dateTime={new Date(story.latestAt).toISOString()}>{storyAge(story.latestAt)}</time>
                    {note && <span>{note}</span>}
                </div>
                {actions && <StoryActions story={story} topicId={topicId} onMark={onMark} />}
            </div>
        </li>
    );
}

export function StoryActions({ story, topicId, onMark }) {
    return (
        <div className="following-story__actions">
            {!story.muted && <button type="button" aria-pressed={story.pinned} onClick={() => onMark(topicId, story, { pinned: !story.pinned })}>
                {story.pinned ? '★ Following story' : '☆ Follow story'}</button>}
            <button type="button" aria-pressed={story.muted} onClick={() => onMark(topicId, story, { muted: !story.muted, pinned: false })}>
                {story.muted ? 'Unmute story' : 'Mute story'}</button>
        </div>
    );
}

/** A list of stories, each one possibly many publishers' reports. */
export function FollowingStories({ stories, topicId, onRead, onMark, leadFirst = false, actions = false, activeId = '' }) {
    return (
        <ul className="following-story-list">
            {stories.map((story, index) => <StoryCard key={story.id} story={story} topicId={topicId} lead={leadFirst && index === 0}
                actions={actions} active={story.id === activeId} onRead={onRead} onMark={onMark} />)}
        </ul>
    );
}

export function TopicLookup({ topic, status, onLookup, count }) {
    const checking = status?.status === 'checking';
    return (
        <>
            <button type="button" className="following-button"
                disabled={checking} onClick={() => onLookup(topic.id)}>
                {checking ? 'Searching…' : 'Search more sources'}
            </button>
            <small aria-live="polite" className="following-topic-status">
                {status?.status === 'failed' ? (count ? 'Broader search unavailable. Keeping available stories.' : 'Broader search unavailable.') :
                    status?.status === 'empty' ? 'No additional matches in this topic’s time window.' : ''}
            </small>
        </>
    );
}
