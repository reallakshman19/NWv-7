import React, { useEffect, useRef, useState } from 'react';
import {useHealthScope} from '../components/observability/useHealthScope.js';
import { Link, useSearchParams } from 'react-router-dom';
import DataStateBoundary from '../components/DataStateBoundary.jsx';
import { TopicSearch } from '../components/TopicSearch.jsx';
import { FollowingStories, TopicLookup } from '../components/FollowingStories.jsx';
import { SearchList } from '../components/following/SearchList.jsx';
import { plural } from '../components/following/followingLabels.js';
import { useFollowingTabViewModel } from '../viewModels/useFollowingTabViewModel.js';
import { followingWindowLabel } from '../services/followingDesk.js';
import { storyAge } from '../utils/storyAge.js';
import PullIndicator from '../components/PullIndicator.jsx';
import { usePullToRefresh } from '../hooks/usePullToRefresh.js';
import './FollowingPage.css';

const DAY = 86_400_000;
const PER_TOPIC = 4;

function SearchNotice({ onChoose }) {
    return (
        <section className="following-notice" aria-label="Automatic search">
            <h2>Keep your topics up to date automatically?</h2>
            <p>While the app is open, your topic words are sent to Google News through this app’s own search service about every 30 minutes. The service does not keep them, and nothing is sent until you choose.</p>
            <div>
                <button type="button" className="following-button following-button--main" onClick={() => onChoose(false)}>Search automatically</button>
                <button type="button" className="following-button" onClick={() => onChoose(true)}>Only when I ask</button>
            </div>
        </section>
    );
}

function TopicBlock({ topic, desk, status, unreadOnly, vm }) {
    const stories = (desk?.all || []).filter(story => !unreadOnly || !story.read);
    const own = vm.searchState.topics[topic.id];
    const listed = vm.searchList?.topics[topic.id];
    const last = listed?.at > (own?.failures ? 0 : own?.at || 0) ? listed : own;
    return (
        <section className="following-block">
            <header>
                <h2><span aria-hidden="true">{topic.icon}</span> <Link to={`/following/${topic.id}`}>{topic.name}</Link></h2>
                {desk?.unread > 0 && <strong className="following-count">{desk.unread} to read</strong>}
            </header>
            <p className="following-note">{topic.options?.paused ? 'Paused. ' : ''}{desk ? `${plural(desk.all.length, 'story', 'stories')} from ${plural(desk.reportCount, 'report')}` : 'Sorting reports into stories…'}
                {status?.status === 'checking' ? ' · searching…' : last?.failures ? ' · last web search failed, will try again later' : last ? ` · searched ${storyAge(last.at, vm.now).toLowerCase()}` : listed ? ' · first search soon' : ''}</p>
            {stories.length > 0 ? <>
                <FollowingStories stories={stories.slice(0, PER_TOPIC)} topicId={topic.id} leadFirst onRead={vm.addToHistory} onMark={vm.mark} />
                {stories.length > PER_TOPIC && <Link className="following-more" to={`/following/${topic.id}`}>See all {stories.length} stories ›</Link>}
            </> : desk && <p className="following-page__empty">{status?.status === 'checking' || vm.newsLoading ? 'Checking for news…'
                : desk.all.length ? 'You’re caught up. Turn off Unread only to see earlier stories.' : 'No current matches. New reports will appear here.'}</p>}
        </section>
    );
}

function CatchUp({ vm }) {
    const [span, setSpan] = useState(DAY);
    const groups = vm.catchUp(span);
    const seen = () => groups.forEach(({ topic, stories }) => stories.forEach(story => vm.mark(topic.id, story, { openedAt: Date.now() })));
    return (
        <section className="following-block" aria-label="Catch me up">
            <header>
                <h2>Catch me up</h2>
                <div className="following-chips" role="group" aria-label="Period">
                    <button type="button" aria-pressed={span === DAY} onClick={() => setSpan(DAY)}>Last 24 hours</button>
                    <button type="button" aria-pressed={span !== DAY} onClick={() => setSpan(7 * DAY)}>Last 7 days</button>
                </div>
            </header>
            <p className="following-note">The most widely reported stories in each topic.</p>
            {groups.length ? groups.map(({ topic, stories }) => <div key={topic.id}><h3>{topic.name}</h3>
                <FollowingStories stories={stories} topicId={topic.id} onRead={vm.addToHistory} onMark={vm.mark} /></div>)
                : <p className="following-page__empty">Nothing from your topics in this period.</p>}
            {groups.length > 0 && <button type="button" className="following-button" onClick={seen}>Mark these as read</button>}
        </section>
    );
}

function AlertSettings({ vm }) {
    return (
        <section className="following-panel">
            <h2>Alerts and searching</h2>
            <button type="button" className="following-button" aria-pressed={vm.alertsOn} disabled={vm.alertsBusy} onClick={vm.setBrowserAlerts}>
                {vm.alertsOn ? 'Turn off browser alerts' : 'Turn on browser alerts'}
            </button>
            <p className="following-note">Alerts work only while NewsnWeather is open.</p>
            <label className="following-check"><input type="checkbox" checked={vm.quiet.on} onChange={event => vm.changeQuiet({ on: event.target.checked })} /> Quiet hours</label>
            {vm.quiet.on && <div className="following-times">
                <label>From <input type="time" value={vm.quiet.from} onChange={event => event.target.value && vm.changeQuiet({ from: event.target.value })} /></label>
                <label>To <input type="time" value={vm.quiet.to} onChange={event => event.target.value && vm.changeQuiet({ to: event.target.value })} /></label>
            </div>}
            {vm.autoSearch ? <label className="following-check"><input type="checkbox" checked={vm.searchState.informed && !vm.searchState.manual}
                onChange={event => vm.confirmSearch(!event.target.checked)} /> Search my topics about every 30 minutes</label>
                : <p className="following-note">{vm.searchList ? '' : 'On this copy of the site, topics update from news already loaded. '}Search more sources sends the topic’s words to Google News through public relay services.</p>}
        </section>
    );
}

export default function FollowingPage() {
    const vm = useFollowingTabViewModel();
    const [params, setParams] = useSearchParams();
    const [unreadOnly, setUnreadOnly] = useState(false);
    const [adding, setAdding] = useState(false);
    const [catching, setCatching] = useState(false);
    const [editing, setEditing] = useState(null);
    useHealthScope('following', { filters: {} });
    const { followedTopics: topics, visit } = vm;
    const ids = topics.map(topic => topic.id).join('|');
    useEffect(() => { if (ids) visit(ids.split('|')); }, [ids, visit]);

    const pull = usePullToRefresh(vm.refresh);
    const wanted = params.get('follow');
    const prefill = wanted ? { name: wanted, type: params.get('type') } : null;
    const closeSetup = () => { setAdding(false); if (wanted) setParams({}); };
    const top = useRef(null);
    const follow = topic => {
        const result = vm.addTopic(topic);
        if (result?.ok) top.current?.scrollIntoView?.({ block: 'start' });
        return result;
    };
    const setup = { previewStories: vm.previewStories, searchDraft: vm.autoSearch ? vm.searchDraft : null };
    // Topics with something to read come first; otherwise keep the reader's order.
    const ordered = [...topics].sort((a, b) => Boolean(vm.desks[b.id]?.unread) - Boolean(vm.desks[a.id]?.unread));

    return (
        <div className="following-page following-page--pro">
            <PullIndicator distance={pull.pullDistance} refreshing={pull.refreshing} />
            <header className="following-page__hero" ref={top}>
                <div>
                    <h1>Following</h1>
                    <p>{topics.length ? `${plural(topics.length, 'topic')} · ${plural(vm.unreadCount, 'story', 'stories')} to read` : 'Follow any subject and see its news sorted into stories.'}
                        {vm.lastCheckedAt > 0 && <> · checked <time dateTime={new Date(vm.lastCheckedAt).toISOString()}>{new Date(vm.lastCheckedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</time></>}</p>
                </div>
                <div className="following-page__tools">
                    {topics.length > 0 && <button type="button" className="following-button following-button--main" aria-expanded={adding} onClick={() => setAdding(value => !value)}>＋ Add topic</button>}
                    {topics.length > 0 && <button type="button" className="following-button" aria-pressed={catching} onClick={() => setCatching(value => !value)}>Catch me up</button>}
                    <button type="button" className="following-button" onClick={vm.refresh} disabled={vm.newsLoading}>{vm.newsLoading ? 'Checking your news…' : 'Refresh updates'}</button>
                </div>
            </header>
            {vm.topicMessage && <div className="following-page__message" role="status">
                <span>{vm.topicMessage}</span>
                <button type="button" onClick={vm.clearTopicMessage} aria-label="Dismiss topic message">×</button>
            </div>}
            <main className="following-page__content">
                <div className="following-page__desk">
                    {(adding || prefill || !topics.length) && <section className="following-panel">
                        <h2>{topics.length ? 'Follow a new topic' : 'No topics followed yet'}</h2>
                        <TopicSearch key={wanted || 'new'} prefill={prefill} onAddTopic={follow} onCancel={topics.length || prefill ? closeSetup : undefined} {...setup} />
                        {vm.suggestions.length > 0 && !prefill && <>
                            <h3>Starter topics</h3>
                            <div className="following-chips">{vm.suggestions.map(suggestion => (
                                <button type="button" key={suggestion.query} onClick={() => vm.handleSuggestionClick(suggestion)}>＋ {suggestion.name}</button>))}</div>
                        </>}
                    </section>}
                    {vm.autoSearch && topics.length > 0 && !vm.searchState.informed && <SearchNotice onChoose={vm.confirmSearch} />}
                    <DataStateBoundary envelope={vm.envelope} loading={false} label="Following" treatEmptyAsReady={true} showBanner={false}>
                        {() => catching && topics.length ? <CatchUp vm={vm} /> : topics.length > 0 && <>
                            <label className="following-check"><input type="checkbox" checked={unreadOnly} onChange={event => setUnreadOnly(event.target.checked)} /> Unread only</label>
                            {ordered.map(topic => <TopicBlock key={topic.id} topic={topic} desk={vm.desks[topic.id]} status={vm.remoteState[topic.id]} unreadOnly={unreadOnly} vm={vm} />)}
                        </>}
                    </DataStateBoundary>
                </div>
                {topics.length > 0 && <aside className="following-page__rail" aria-label="Manage followed topics">
                    <section className="following-panel">
                        <h2>Your Topics</h2>
                        <ul className="following-topic-list">
                            {topics.map(topic => (
                                <li key={topic.id}>
                                    <div className="following-topic-item">
                                        <strong>{topic.name}</strong>
                                        <small>{`Last ${followingWindowLabel(topic.options?.timeRange)}`}</small>
                                    </div>
                                    <div className="following-topic-item">
                                        <TopicLookup topic={topic} status={vm.remoteState[topic.id]} onLookup={vm.refreshTopic} count={vm.desks[topic.id]?.reportCount || 0} />
                                        <button type="button" className="following-link" aria-label={`Edit ${topic.name}`} aria-expanded={editing === topic.id} onClick={() => setEditing(value => (value === topic.id ? null : topic.id))}>Edit</button>
                                        <button type="button" className="following-link" aria-label={`${topic.options?.paused ? 'Resume' : 'Pause'} ${topic.name}`}
                                            onClick={() => vm.updateTopic(topic.id, { options: { paused: !topic.options?.paused } })}>{topic.options?.paused ? 'Resume' : 'Pause'}</button>
                                        <button type="button" className="following-link" aria-label={`Unfollow ${topic.name}`} onClick={() => vm.removeTopic(topic.id)}>Unfollow</button>
                                    </div>
                                    {editing === topic.id && <TopicSearch topic={topic} onSave={vm.updateTopic} onCancel={() => setEditing(null)} {...setup} />}
                                </li>
                            ))}
                        </ul>
                    </section>
                    {vm.searchList && <SearchList list={vm.searchList} topics={topics} />}
                    <AlertSettings vm={vm} />
                </aside>}
            </main>
        </div>
    );
}
