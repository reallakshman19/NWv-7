import React,{useSyncExternalStore} from 'react';
import {topicScopes} from '../data/observability/topicScopes.js';
import {useHealthScope} from '../components/observability/useHealthScope.js';
import { Link, useParams } from 'react-router-dom';
import { FollowingStories, TopicLookup } from '../components/FollowingStories.jsx';
import { useTopicDetailViewModel } from '../viewModels/useTopicDetailViewModel.js';
import { followingWindowLabel } from '../services/followingDesk.js';
import './FollowingPage.css';

export default function TopicDetail() {
    const { topicId } = useParams();
    const { topic, articles, newsLoading, status, isRead, onRead, onLookup } = useTopicDetailViewModel(topicId);
    const activeScope=useSyncExternalStore(topicScopes.subscribe,()=>topicScopes.get(topic?.id),()=>null);
    useHealthScope('following',{filters:{following:activeScope?[activeScope]:[]}});
    return (
        <main className="following-page following-page--pro">
            <div className="following-page__hero">
                <div>
                    <Link to="/following">← Following</Link>
                    <h1>{topic?.name || 'Topic not found'}</h1>
                    {topic && <p>Last {followingWindowLabel(topic.options?.timeRange)} · Your news and any broader search you request.</p>}
                </div>
            </div>
            {topic && <section className="following-page__desk">
                {articles.length ? (
                    <FollowingStories articles={articles} topics={[topic]} isRead={isRead} onRead={onRead} />
                ) : <p>{newsLoading ? 'Checking your news…' : 'No current matches in this topic’s time window.'}</p>}
                <p className="following-topic-note">Search more sources sends this topic’s query to external news providers.</p>
                <TopicLookup topic={topic} status={status} onLookup={onLookup} count={articles.length} />
            </section>}
        </main>
    );
}
