import React, { useEffect, useRef, useState } from 'react';
import { inferTopicCountryEdition } from '../utils/topicCountryInference.js';
import { headlineQuery } from '../services/followingStories.js';
import { plural } from './following/followingLabels.js';

const TYPES = [
    ['', 'Any subject', '🔎'], ['person', 'Person', '👤'], ['team', 'Team', '🏆'],
    ['company', 'Company or product', '🏢'], ['place', 'Place', '📍'], ['story', 'One news story', '📰'],
];
const REGIONS = [['IN', 'India'], ['OM', 'Oman'], ['LK', 'Sri Lanka'], ['AE', 'UAE'], ['US', 'United States'], ['GB', 'United Kingdom'], ['SG', 'Singapore'], ['AU', 'Australia']];
const LANGUAGES = [['en', 'English'], ['ta', 'Tamil'], ['hi', 'Hindi']];
const ALERTS = [['all', 'Every new story'], ['major', 'Only when 3 or more sources report it'], ['off', 'No alerts']];
const list = value => value.split(',').map(item => item.trim()).filter(Boolean);
const options = rows => rows.map(([value, label]) => <option key={value} value={value}>{label}</option>);

const shorten = text => (text.length > 80 ? `${text.slice(0, 80).replace(/\s+\S*$/, '')}…` : text);

function startingDraft(topic, prefill) {
    if (topic) {
        const saved = topic.options || {};
        return { name: topic.name, query: topic.query === topic.name ? '' : topic.query, type: saved.type || '', timeRange: saved.timeRange || '7d', country: saved.country || '',
            lang: saved.lang || 'en', includes: (saved.includeTerms || []).join(', '), excludes: (saved.excludeTerms || []).join(', '), alerts: saved.alerts || 'all' };
    }
    const story = prefill?.type === 'story';
    return { name: shorten(String(prefill?.name || '')), query: story ? headlineQuery(prefill.name) : '', type: story ? 'story' : '', timeRange: story ? '30d' : '7d',
        country: '', lang: /[\u0b80-\u0bff]/.test(prefill?.name || '') ? 'ta' : 'en', includes: '', excludes: '', alerts: 'major' };
}

/** Sets up a new topic, or edits one when `topic` is given. */
export function TopicSearch({ topic = null, prefill = null, onAddTopic, onSave, onCancel, previewStories, searchDraft }) {
    const [draft, setDraft] = useState(() => startingDraft(topic, prefill));
    const [preview, setPreview] = useState(null);
    const searching = useRef(null);
    useEffect(() => () => searching.current?.abort(), []);
    const change = values => { searching.current?.abort(); setDraft(current => ({ ...current, ...values })); setPreview(null); };
    const name = draft.name.trim();
    const words = draft.query.trim() || name;
    const country = draft.country || inferTopicCountryEdition(words).country;
    const build = () => ({
        name, query: words, icon: TYPES.find(([type]) => type === draft.type)?.[2],
        options: { type: draft.type, timeRange: draft.timeRange, country: draft.lang === 'en' ? country : 'IN', lang: draft.lang,
            includeTerms: list(draft.includes), excludeTerms: list(draft.excludes), alerts: draft.alerts },
    });
    const submit = event => {
        event.preventDefault();
        if (!name) return;
        const result = topic ? onSave(topic.id, build()) : onAddTopic(build());
        if (result?.ok) { searching.current?.abort(); setDraft(startingDraft(null, null)); setPreview(null); onCancel?.(); }
    };
    const showPreview = async () => {
        const subject = build();
        searching.current?.abort();
        setPreview({ ...previewStories(subject), checking: Boolean(searchDraft) });
        if (!searchDraft) return;
        const controller = new AbortController();
        searching.current = controller;
        const found = await searchDraft(subject, controller.signal);
        if (!controller.signal.aborted) setPreview({ ...previewStories(subject, found || []), failed: !found });
    };
    return (
        <form className="topic-search" onSubmit={submit}>
            <label className="topic-search__field">Topic name
                <input aria-label="Topic name" type="text" maxLength={100} placeholder="e.g. Tamil Nadu elections" value={draft.name}
                    onChange={event => change({ name: event.target.value })} />
            </label>
            <div className="topic-search__row">
                <label className="topic-search__field">What is it?
                    <select value={draft.type} onChange={event => change({ type: event.target.value })}>{options(TYPES)}</select>
                </label>
                <label className="topic-search__field">Time window
                    <select value={draft.timeRange} onChange={event => change({ timeRange: event.target.value })}>
                        <option value="24h">24 hours</option>
                        <option value="7d">7 days</option>
                        <option value="30d">30 days</option>
                    </select>
                </label>
            </div>
            <details className="topic-search__more" open={Boolean(topic) || prefill?.type === 'story'}>
                <summary>Words, region and alerts</summary>
                <label className="topic-search__field">Search words
                    <input type="text" maxLength={140} value={draft.query} placeholder={name || 'Same as the name'} onChange={event => change({ query: event.target.value })} />
                </label>
                <label className="topic-search__field">Also known as
                    <input type="text" maxLength={300} value={draft.includes} placeholder="Other names, separated by commas" onChange={event => change({ includes: event.target.value })} />
                </label>
                <label className="topic-search__field">Leave out
                    <input type="text" maxLength={300} value={draft.excludes} placeholder="Words to avoid, separated by commas" onChange={event => change({ excludes: event.target.value })} />
                </label>
                <div className="topic-search__row">
                    <label className="topic-search__field">Language
                        <select value={draft.lang} onChange={event => change({ lang: event.target.value })}>{options(LANGUAGES)}</select>
                    </label>
                    <label className="topic-search__field">Region
                        <select value={draft.lang === 'en' ? country : 'IN'} disabled={draft.lang !== 'en'} onChange={event => change({ country: event.target.value })}>{options(REGIONS)}</select>
                    </label>
                </div>
                {draft.lang !== 'en' && <p className="following-note">Type the topic in {LANGUAGES.find(([lang]) => lang === draft.lang)[1]} for the best results.</p>}
                <label className="topic-search__field">Alerts
                    <select value={draft.alerts} onChange={event => change({ alerts: event.target.value })}>{options(ALERTS)}</select>
                </label>
            </details>
            <div className="topic-search__actions">
                <button type="submit" className="following-button following-button--main" disabled={!name}>{topic ? 'Save changes' : 'Follow'}</button>
                <button type="button" className="following-button" disabled={!name} onClick={showPreview}>Preview</button>
                {onCancel && <button type="button" className="following-link" onClick={onCancel}>Cancel</button>}
            </div>
            {preview && <div className="topic-search__preview" aria-live="polite">
                <h3>{preview.checking ? 'Searching the web…' : preview.reportCount ? `${plural(preview.stories.length, 'story', 'stories')} from ${plural(preview.reportCount, 'report')}` : 'No current matches'}</h3>
                {!searchDraft && <p className="following-note">Preview uses news already loaded on this device.</p>}
                {preview.failed && <p className="following-note">The web search did not respond, so this shows only news already loaded.</p>}
                {preview.stories.length > 0 ? <ul>{preview.stories.slice(0, 5).map(story => <li key={story.id}>{story.title}
                    <small>{plural(story.publishers.length, 'source')}</small></li>)}</ul>
                    : !preview.checking && <p className="following-note">You can still follow this topic. New reports will appear here.</p>}
            </div>}
        </form>
    );
}
