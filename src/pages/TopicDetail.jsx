import React,{useEffect,useState,useSyncExternalStore} from 'react';
import {topicScopes} from '../data/observability/topicScopes.js';
import {useHealthScope} from '../components/observability/useHealthScope.js';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { FollowingStories, TopicLookup } from '../components/FollowingStories.jsx';
import { plural } from '../components/following/followingLabels.js';
import StoryView from '../components/following/StoryView.jsx';
import { TopicSearch } from '../components/TopicSearch.jsx';
import { useTopicDetailViewModel } from '../viewModels/useTopicDetailViewModel.js';
import { followingWindowLabel } from '../services/followingDesk.js';
import './FollowingPage.css';

const EARLIER = 12;

export default function TopicDetail() {
    const { topicId } = useParams();
    const [params, setParams] = useSearchParams();
    const [editing, setEditing] = useState(false);
    const [everything, setEverything] = useState(false);
    const vm = useTopicDetailViewModel(topicId);
    const { topic, desk, status, visit, mark, onRead } = vm;
    const activeScope=useSyncExternalStore(topicScopes.subscribe,()=>topicScopes.get(topic?.id),()=>null);
    useHealthScope('following',{filters:{following:activeScope?[activeScope]:[]}});
    const known = Boolean(topic);
    useEffect(() => { if (known) visit([topicId]); }, [known, topicId, visit]);

    const wanted = params.get('story');
    const every = desk ? [...desk.all, ...desk.loose, ...desk.muted] : [];
    const story = wanted ? every.find(row => row.id === wanted) || every.find(row => row.keys.includes(wanted)) : null;
    const list = { topicId, onRead, onMark: mark, actions: true, activeId: story?.id };
    const section = (title, note, stories, leadFirst = false) => stories.length > 0 && <section className="following-section">
        <h2>{title} <small>{note}</small></h2>
        <FollowingStories stories={stories} leadFirst={leadFirst} {...list} />
    </section>;
    return (
        <main className="following-page following-page--pro">
            <div className="following-page__hero">
                <div>
                    <Link to="/following">← Following</Link>
                    <h1>{topic?.name || 'Topic not found'}</h1>
                    {topic && <p>{desk ? `${plural(desk.all.length, 'story', 'stories')} from ${plural(desk.reportCount, 'report')} · ` : ''}last {followingWindowLabel(topic.options?.timeRange)}{topic.options?.paused ? ' · paused' : ''}</p>}
                </div>
                {topic && <div className="following-page__tools">
                    <button type="button" className="following-button" aria-expanded={editing} onClick={() => setEditing(value => !value)}>Edit topic</button>
                    <TopicLookup topic={topic} status={status} onLookup={vm.onLookup} count={desk?.reportCount || 0} />
                </div>}
            </div>
            {topic && <div className={`following-topic${story ? ' has-story' : ''}`}>
                <div className="following-topic__list">
                    {editing && <TopicSearch topic={topic} onSave={vm.updateTopic} onCancel={() => setEditing(false)}
                        previewStories={vm.previewStories} searchDraft={vm.autoSearch ? vm.searchDraft : null} />}
                    {!vm.autoSearch && <p className="following-note">Search more sources sends this topic’s words to Google News through public relay services.</p>}
                    {!desk && <p role="status">Sorting reports into stories…</p>}
                    {desk && !desk.all.length && <p className="following-page__empty">{vm.newsLoading || status?.status === 'checking' ? 'Checking for news…' : 'No current matches in this topic’s time window.'}</p>}
                    {desk && <>
                        {section('Developing', 'fresh reports on a running story', desk.developing, true)}
                        {section('New', desk.firstVisit ? 'started in the last 24 hours' : 'started since your last visit', desk.new, !desk.developing.length)}
                        {section('Earlier', '', everything ? desk.earlier : desk.earlier.slice(0, EARLIER))}
                        {!everything && desk.earlier.length > EARLIER && <button type="button" className="following-button" onClick={() => setEverything(true)}>Show all {desk.earlier.length} earlier stories</button>}
                        {desk.loose.length > 0 && <details className="following-aside"><summary>Loosely related ({desk.loose.length})</summary>
                            <FollowingStories stories={desk.loose} {...list} /></details>}
                        {desk.muted.length > 0 && <details className="following-aside"><summary>Muted stories ({desk.muted.length})</summary>
                            <FollowingStories stories={desk.muted} {...list} /></details>}
                    </>}
                </div>
                {story && <div className="following-topic__story">
                    <StoryView key={wanted} story={story} topicId={topicId} isRead={vm.isRead} onRead={onRead} onMark={mark} onClose={() => setParams({})} />
                </div>}
            </div>}
        </main>
    );
}
