import React, { useState,useSyncExternalStore } from 'react';
import {topicScopes} from '../data/observability/topicScopes.js';
import {useHealthScope} from '../components/observability/useHealthScope.js';
import { Link } from 'react-router-dom';
import DataStateBoundary from '../components/DataStateBoundary.jsx';
import { TopicSearch } from '../components/TopicSearch.jsx';
import { FollowingStories, TopicLookup } from '../components/FollowingStories.jsx';
import { useFollowingTabViewModel } from '../viewModels/useFollowingTabViewModel.js';
import { followingWindowLabel } from '../services/followingDesk.js';
import './FollowingPage.css';

export default function FollowingPage() {
    const vm = useFollowingTabViewModel();
    const [selected, setSelected] = useState(null);
    const [unreadOnly, setUnreadOnly] = useState(false);
    const active = vm.followedTopics.find(topic => topic.id === selected);
    const activeScope=useSyncExternalStore(topicScopes.subscribe,()=>topicScopes.get(active?.id),()=>null);
    // All topics use the provider roster; selecting one filters optional lookup.
    useHealthScope('following',active?{filters:{following:activeScope?[activeScope]:[]}}:{filters:{}});
    const matching = vm.updates.filter(article => !active || article.topicIds.includes(active.id));
    const stories = unreadOnly ? matching.filter(article => !vm.isRead(article)) : matching;

    return (
        <div className="following-page following-page--pro">
            <header className="following-page__hero">
                <div>
                    <div className="following-page__eyebrow">Personal topic desk</div>
                    <h1>Following</h1>
                    <p>Updates keep arriving for your topics while NewsnWeather is open, anywhere in the app.</p>
                    {vm.lastCheckedAt > 0 && <small>Last source check: <time dateTime={new Date(vm.lastCheckedAt).toISOString()}>
                        {new Date(vm.lastCheckedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </time></small>}
                </div>
                <button type="button" className="following-page__refresh" onClick={vm.refresh} disabled={vm.newsLoading}>
                    {vm.newsLoading ? 'Checking your news…' : 'Refresh updates'}
                </button>
            </header>
            <main className="following-page__content following-page__content--pro">
                <section className="following-page__desk">
                    <DataStateBoundary envelope={vm.envelope} loading={false} label="Following" treatEmptyAsReady={true}>
                        {() => <>
                            <h2>Updates</h2>
                            {vm.followedTopics.length > 0 && (
                                <div className="following-topic-controls">
                                    <label>Topic
                                        <select value={active?.id || ''} onChange={event => setSelected(event.target.value || null)}>
                                            <option value="">All topics</option>
                                            {vm.followedTopics.map(topic => <option key={topic.id} value={topic.id}>{topic.name}</option>)}
                                        </select>
                                    </label>
                                    <label><input type="checkbox" checked={unreadOnly} onChange={event => setUnreadOnly(event.target.checked)} /> Unread only</label>
                                </div>
                            )}
                            {stories.length > 0 ?
                                <FollowingStories articles={stories} topics={vm.followedTopics} isRead={vm.isRead} onRead={vm.addToHistory} />
                                : <div className="following-page__empty">
                                    <h3>{!vm.followedTopics.length ? 'No topics followed yet' :
                                        vm.newsLoading ? 'Checking your news' :
                                            matching.length ? 'You’re caught up' : 'No current matches'}</h3>
                                    <p>{!vm.followedTopics.length ? 'Follow a topic to start seeing related news here.' :
                                        matching.length ? 'Turn off Unread only to see earlier updates.' :
                                            vm.newsError ? 'Your news sources could not refresh. Try again or search more sources for a topic.' :
                                                'No articles in your news match this topic window yet. You can search more sources from a topic below.'}</p>
                                </div>}
                        </>}
                    </DataStateBoundary>
                </section>
                <aside className="following-page__rail" aria-label="Manage followed topics">
                    <h2>Your Topics</h2>
                    <button type="button" className="following-page__refresh" aria-pressed={vm.alertsOn}
                        disabled={vm.alertsBusy} onClick={vm.setBrowserAlerts}>
                        {vm.alertsOn ? 'Turn off browser alerts' : 'Turn on browser alerts'}
                    </button>
                    <p className="following-topic-note">
                        Browser alerts work while NewsnWeather is open. When you return, Following checks the latest published news.
                    </p>
                    <TopicSearch onAddTopic={vm.addTopic} previewTopic={vm.previewTopic} />
                    {vm.topicMessage && <div className="following-page__message" role="status">
                        <span>{vm.topicMessage}</span>
                        <button type="button" onClick={vm.clearTopicMessage} aria-label="Dismiss topic message">×</button>
                    </div>}
                    {vm.followedTopics.length > 0 && <p className="following-topic-note">
                        Your news is matched locally. Search more sources sends the query and its edition to external news providers.
                    </p>}
                    <ul className="following-topic-list">
                        {vm.followedTopics.map(topic => (
                            <li key={topic.id}>
                                <div className="following-topic-item">
                                    <Link to={`/following/${topic.id}`}>{topic.name}</Link>
                                    <small>Last {followingWindowLabel(topic.options?.timeRange)}</small>
                                    <button type="button" className="following-topic-remove"
                                        aria-label={`Unfollow ${topic.name}`} onClick={() => vm.removeTopic(topic.id)}>
                                        Unfollow
                                    </button>
                                </div>
                                <TopicLookup topic={topic} status={vm.remoteState[topic.id]} onLookup={vm.refreshTopic}
                                    count={vm.topicNews[topic.id]?.length || 0} />
                            </li>
                        ))}
                    </ul>
                    {vm.suggestions.length > 0 && (
                        <section className="following-page__suggestions-section">
                            <h3>Starter topics</h3>
                            <div className="following-page__suggestions">
                                {vm.suggestions.map(suggestion => (
                                    <button type="button" key={suggestion.query} className="suggestion-chip"
                                        onClick={() => vm.handleSuggestionClick(suggestion)}>
                                        + {suggestion.name}
                                    </button>
                                ))}
                            </div>
                        </section>
                    )}
                </aside>
            </main>
        </div>
    );
}
