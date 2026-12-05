import React from 'react';

const day = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric' });

export function FollowingStories({ articles, topics, isRead, onRead }) {
    return (
        <ul className="following-story-list">
            {articles.map(article => {
                const matches = (article.topicIds || []).map(id => topics.find(topic => topic.id === id)?.name).filter(Boolean);
                const read = isRead(article);
                return (
                    <li key={article.url} className="following-story" data-story-read={read ? 'true' : 'false'}>
                        <a href={article.url} target="_blank" rel="noopener noreferrer" onClick={() => onRead(article)}>
                            {article.title}
                        </a>
                        <div className="following-story__meta">
                            {!read && <span className="following-story__new">Unread</span>}
                            <span>{article.source}</span>
                            <time dateTime={new Date(article.publishedAt).toISOString()}>{day.format(article.publishedAt)}</time>
                            <span>{article.followingFeed === 'civic' ? (article.civicRevision ? 'Civic update' : 'Civic notice') : article.followingFeed === 'city-local' ? 'Published city news' : article.provenance === 'remote' ? 'Broader search' : article.provenance === 'retained-local' ? 'Previously loaded' : 'From your news'}</span>
                        </div>
                        {matches.length > 0 && <small className="following-story__topics">{matches.join(' · ')}</small>}
                    </li>
                );
            })}
        </ul>
    );
}

export function TopicLookup({ topic, status, onLookup, count }) {
    const checking = status?.status === 'checking';
    return (
        <>
            <button type="button" className="following-page__refresh"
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
