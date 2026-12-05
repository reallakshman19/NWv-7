import React, { useState } from 'react';
import './TopicSearch.css';

export function TopicSearch({ onAddTopic, previewTopic }) {
    const [query, setQuery] = useState('');
    const [preview, setPreview] = useState(null);
    const [timeRange, setTimeRange] = useState('7d');
    const clear = () => { setPreview(null); setQuery(''); };
    const follow = event => {
        event.preventDefault();
        if (!query.trim()) return;
        const result = onAddTopic({ name: query.trim(), query: query.trim(), options: { timeRange } });
        if (result?.ok) clear();
    };
    return (
        <div className="topic-search">
            <form onSubmit={follow}>
                <input
                    aria-label="Topic name"
                    type="text"
                    maxLength={140}
                    placeholder="e.g. Tamil Nadu elections"
                    value={query}
                    onChange={event => { setQuery(event.target.value); setPreview(null); }}
                    className="topic-search__input"
                />
                <div className="topic-search__actions">
                    <label>Time window
                        <select value={timeRange} onChange={event => { setTimeRange(event.target.value); setPreview(null); }}>
                            <option value="24h">24 hours</option>
                            <option value="7d">7 days</option>
                            <option value="30d">30 days</option>
                        </select>
                    </label>
                    <button type="submit" disabled={!query.trim()}>Follow</button>
                {previewTopic && <button type="button" disabled={!query.trim()}
                    onClick={() => setPreview({ query: query.trim(), articles: previewTopic(query.trim(), timeRange).slice(0, 5) })}>
                    Preview
                </button>}
                </div>
            </form>
            {preview && (
                <div className="topic-search__preview" aria-live="polite">
                    <h4>In your news: {preview.query}</h4>
                    {preview.articles.length ? <ul>{preview.articles.map(article => <li key={article.url}>{article.title}</li>)}</ul>
                        : <p>No current matches. You can still follow this topic.</p>}
                </div>
            )}
        </div>
    );
}
