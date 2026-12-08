import { FiLink2, FiMessageSquare } from 'react-icons/fi';
import { buildStoryCritique } from '../services/storyCritique.js';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { recordObservation } from '../data/diagnosticsStore.js';
import { newId } from '../data/observability/contracts.js';
import { breakingBannerEvidence } from '../data/observability/breakingEvidence.js';
import './BreakingNews.css';
import StoryCritique from './StoryCritique.jsx';

function StoryEvidenceActions({ item, onReview }) {
    const hasViews = useMemo(() => Boolean(buildStoryCritique(item)?.views.length), [item]);
    return (
        <span className="breaking-news-banner__evidence">
            <button type="button" className="breaking-news-banner__toggle breaking-news-banner__icon"
                aria-label="Sources" aria-haspopup="dialog" title="Sources" onClick={() => onReview(item, 'sources')}>
                <FiLink2 aria-hidden="true" focusable="false" />
            </button>
            <button type="button" className="breaking-news-banner__toggle breaking-news-banner__icon"
                aria-label="Other views" aria-haspopup="dialog" title={hasViews ? 'Other views' : 'Other views: none found'}
                data-empty={!hasViews} onClick={() => onReview(item, 'views')}>
                <FiMessageSquare aria-hidden="true" focusable="false" />
            </button>
        </span>
    );
}

function BreakingHeadline({ item }) {
    const href = item.link || item.url;
    const metadata = [item.source, item.time].filter(Boolean).join(' · ');

    return (
        <div className="breaking-news-banner__story">
            {href ? (
                <a href={href} target="_blank" rel="noopener noreferrer" className="breaking-news-banner__headline">
                    {item.title}
                </a>
            ) : <span className="breaking-news-banner__headline">{item.title}</span>}
            {metadata && <span className="breaking-news-banner__meta">{metadata}</span>}
        </div>
    );
}

function BreakingBanner({ items }) {
    const [expanded, setExpanded] = useState(false);
    const listId = useId();
    const [review, setReview] = useState(null);
    const reviewKeyFor = item => item.id || item.url || item.link || item.title;
    const reviewStory = review ? items.find(item => reviewKeyFor(item) === review.key) : null;
    const openReview = (item, panel) => setReview({key: reviewKeyFor(item), panel});
    const dialogRef = useRef(null);
    useEffect(() => {
        const dialog = dialogRef.current;
        if (reviewStory && dialog && !dialog.open) dialog.showModal();
    }, [reviewStory]);
    const extraCount = items.length - 1;

    return (
        <section className="breaking-news-banner" aria-label="Breaking news" data-expanded={expanded}>
            <div className="breaking-news-banner__header">
                <span className="breaking-news-banner__badge"><span aria-hidden="true">⚡ </span>Breaking</span>
                <StoryEvidenceActions item={items[0]} onReview={openReview} />
            </div>
            <div id={listId} className="breaking-news-banner__lead"><BreakingHeadline item={items[0]} /></div>
            <div className="breaking-news-banner__controls">
                <button
                    type="button"
                    className={`breaking-news-banner__toggle${extraCount ? '' : ' breaking-news-banner__toggle--details'}`}
                    aria-expanded={expanded}
                    aria-controls={extraCount ? `${listId} ${listId}-updates` : listId}
                    onClick={() => setExpanded(value => !value)}
                >
                    {expanded ? 'Show less' : (extraCount ? `+${extraCount} more` : 'Details')}
                    <span aria-hidden="true" className="breaking-news-banner__chevron" />
                </button>
            </div>
            {extraCount > 0 && (
                <ul id={`${listId}-updates`} className="breaking-news-banner__list" hidden={!expanded}>
                    {items.slice(1).map(item => (
                        <li key={reviewKeyFor(item)}>
                            <BreakingHeadline item={item} />
                            {expanded && <StoryEvidenceActions item={item} onReview={openReview} />}
                        </li>
                    ))}
                </ul>
            )}
            {reviewStory && (
                <dialog ref={dialogRef} className="story-critique-dialog" aria-label={review.panel === "views" ? "Other views" : "Sources"} onClose={() => setReview(null)}>
                    <form method="dialog"><button className="story-critique-dialog__close">Close review</button></form>
                    <StoryCritique story={reviewStory} panel={review.panel} />
                </dialog>
            )}
        </section>
    );
}

export default function BreakingNews({ items }) {
    const count = items?.length || 0;
    const {identity,receipt}=useMemo(()=>breakingBannerEvidence(items),[items]);
    const lastRecorded=useRef(null);

    useEffect(() => {
        if(lastRecorded.current===identity)return;
        lastRecorded.current=identity;
        const id = newId('breaking-render');
        recordObservation({moduleId:'breaking',operation:'banner-render',stage:'render',scopeId:'main',runId:id,traceId:id,spanId:id,...receipt});
    }, [identity,receipt]);

    return count ? <div className="breaking-news-frame"><BreakingBanner items={items} /></div> : null;
}