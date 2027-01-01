import React, { useEffect, useRef, useState } from 'react';
import Header from '../components/Header';
import PullIndicator from '../components/PullIndicator.jsx';
import { usePullToRefresh } from '../hooks/usePullToRefresh.js';
import { useFirstFill } from '../hooks/useFirstFill.js';
import { useSwipeTabs } from '../hooks/useSwipeTabs.js';
import SectionNavigator from '../components/SectionNavigator';
import ProgressBar from '../components/ProgressBar';
import DataStateBoundary from '../components/DataStateBoundary.jsx';
import HubStoryCard from '../components/hub/HubStoryCard.jsx';
import HubCustomise from '../components/hub/HubCustomise.jsx';
import { useShellRuntimeProps } from '../viewModels/useShellRuntimeProps';
import { useTechSocialPageViewModel } from '../viewModels/useTechSocialPageViewModel';
import { buzzArticleRenderKey } from '../services/buzzArticleDedupe.js';
import '../components/hub/hub.css';

const PAGE_SIZE = 24;

function StoryGrid({ category, stories, withSub = false }) {
    const label = card => withSub ? category.subs.find(sub => sub.id === card.hubSub)?.label || '' : '';
    return (
        <div className="hub-grid">
            {stories.map((card, index) => (
                <HubStoryCard key={buzzArticleRenderKey(card, index)} card={card} lead={index === 0} subLabel={label(card)} />
            ))}
        </div>
    );
}

function CategoryView({ category, activeSub, selectCategory }) {
    const [limit, setLimit] = useState(PAGE_SIZE);
    const stories = activeSub ? category.stories.filter(card => card.hubSub === activeSub) : category.stories;
    const subs = category.subs.filter(sub => !sub.off && sub.count > 0);
    return (
        <section id={`hub-${category.id}`} className="hub-section" aria-label={category.label}>
            {subs.length > 1 && (
                <div className="hub-chips" role="group" aria-label={`${category.label} topics`}>
                    <button type="button" aria-pressed={!activeSub} onClick={() => selectCategory(category.id)}><span>All</span> {category.stories.length}</button>
                    {subs.map(sub => (
                        <button type="button" key={sub.id} aria-pressed={activeSub === sub.id} onClick={() => selectCategory(category.id, sub.id)}><span>{sub.label}</span> {sub.count}</button>
                    ))}
                </div>
            )}
            {stories.length > 0 && stories.length < 8 && <p className="hub-note">Only {stories.length} current {stories.length === 1 ? 'story' : 'stories'} here right now.</p>}
            <StoryGrid category={category} stories={stories.slice(0, limit)} withSub={!activeSub} />
            {stories.length === 0 && <p className="hub-note" role="status">No current stories here. Try refreshing, or choose more topics in Customise.</p>}
            {stories.length > limit && <button type="button" className="hub-more" onClick={() => setLimit(value => value + PAGE_SIZE)}>Show {Math.min(PAGE_SIZE, stories.length - limit)} more</button>}
        </section>
    );
}

function CustomiseSheet({ hubSettings, updateHubSettings, feed, language, onClose }) {
    const panel = useRef(null);
    useEffect(() => {
        const opener = document.activeElement;
        const onKey = event => {
            if (event.key === 'Escape') onClose();
            if (event.key !== 'Tab') return;
            const items = [...(panel.current?.querySelectorAll('button:not(:disabled), input, a[href]') || [])];
            const edge = event.shiftKey ? items[0] : items.at(-1);
            if (document.activeElement === edge) { event.preventDefault(); (event.shiftKey ? items.at(-1) : items[0])?.focus(); }
        };
        panel.current?.querySelector('button')?.focus();
        document.addEventListener('keydown', onKey);
        document.body.style.overflow = 'hidden';
        return () => {
            document.removeEventListener('keydown', onKey);
            document.body.style.overflow = '';
            opener?.focus?.();
        };
    }, [onClose]);
    return (
        <div className="hub-sheet hub" onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
            <div className="hub-sheet__panel" role="dialog" aria-modal="true" aria-label="Customise Hub" ref={panel}>
                <div className="hub-sheet__head"><h2>Customise Hub</h2><button type="button" onClick={onClose}>Done</button></div>
                <HubCustomise value={hubSettings} onChange={updateHubSettings} feed={feed} language={language} />
            </div>
        </div>
    );
}

/** Hub: ranked, grouped stories by category. The ViewModel owns data, cache and settings. */
function TechSocialPage() {
    const shellRuntimeProps = useShellRuntimeProps();
    const {
        feed, activeCategory, activeSub, selectCategory, overviewCount, hubSettings, updateHubSettings, language,
        contextLoading, buzzDatasetLoading, loadingPhase,
        navSections, showBackToTop, scrollToTop, handleRefresh,
        error: vmError, envelope,
    } = useTechSocialPageViewModel();
    const [customising, setCustomising] = useState(false);
    const closeSheet = React.useCallback(() => setCustomising(false), []);
    const error = vmError || null;
    const filled = useFirstFill(!contextLoading && !buzzDatasetLoading);
    const pull = usePullToRefresh(handleRefresh);
    // "For you" comes first, then the categories in the reader's order.
    const tabs = [null, ...feed.visible.map(row => row.id)];
    const swipe = useSwipeTabs({ count: tabs.length, index: Math.max(0, tabs.indexOf(activeCategory?.id ?? null)),
        onSelect: next => { selectCategory(tabs[next]); window.scrollTo(0, 0); } });

    return (
        <div className="page-container" {...swipe}>
            <PullIndicator distance={pull.pullDistance} refreshing={pull.refreshing} />
            <Header
                title="Hub"
                icon="🎭"
                onRefresh={handleRefresh}
                loadingPhase={loadingPhase || (contextLoading ? 3 : 0)}
                shellRuntimeProps={shellRuntimeProps}
            />

            <main className="main-content">
                <DataStateBoundary
                    envelope={filled ? envelope : null}
                    loading={!filled || contextLoading || buzzDatasetLoading}
                    error={error}
                    onRetry={handleRefresh}
                    label="Hub"
                    emptyTitle="No current stories"
                    emptyMessage="Nothing current has loaded for the Hub yet. Try refreshing."
                    errorTitle="Hub unavailable"
                    errorMessage={error || 'Unable to load Buzz Hub.'}
                    allowDegraded={true}
                    treatEmptyAsReady={false}
                    showMeta={true}
                    showBanner={false}
                >
                    {() => (
                        <div className="hub">
                            <nav className="hub-bar" aria-label="Hub categories">
                                <div className="hub-bar__scroll">
                                    <button type="button" aria-pressed={!activeCategory} onClick={() => selectCategory(null)}>For you</button>
                                    {feed.visible.map(row => (
                                        <button type="button" key={row.id} aria-pressed={activeCategory?.id === row.id} onClick={() => selectCategory(row.id)}>
                                            <span aria-hidden="true">{row.icon}</span> {row.label}
                                        </button>
                                    ))}
                                </div>
                                <button type="button" onClick={() => setCustomising(true)} aria-label="Customise Hub"><span aria-hidden="true">⚙</span></button>
                            </nav>
                            <ProgressBar active={contextLoading && loadingPhase >= 1} />

                            {activeCategory ? (
                                <CategoryView key={`${activeCategory.id}:${activeSub}`} category={activeCategory} activeSub={activeSub} selectCategory={selectCategory} />
                            ) : (
                                <>
                                    {feed.favourites.length > 0 && (
                                        <section className="hub-section" aria-label="Your favourites">
                                            <div className="hub-section__head"><h2>★ Your favourites</h2></div>
                                            <StoryGrid category={{ subs: [] }} stories={feed.favourites.slice(0, 6)} />
                                        </section>
                                    )}
                                    {feed.visible.map(row => (
                                        <section key={row.id} id={`hub-${row.id}`} className="hub-section" aria-label={row.label}>
                                            <div className="hub-section__head">
                                                <h2><span aria-hidden="true">{row.icon}</span> {row.label}</h2>
                                                {row.stories.length > overviewCount(row.id) && <button type="button" onClick={() => { selectCategory(row.id); scrollToTop(); }}>See all {row.stories.length} ›</button>}
                                            </div>
                                            {row.stories.length > 0
                                                ? <StoryGrid category={row} stories={row.stories.slice(0, overviewCount(row.id))} withSub />
                                                : <p className="hub-note">No current stories.</p>}
                                        </section>
                                    ))}
                                    {feed.visible.length === 0 && <p className="hub-note">Every category is switched off. Open Customise to turn some on.</p>}
                                </>
                            )}
                        </div>
                    )}
                </DataStateBoundary>
            </main>

            {!activeCategory && <SectionNavigator sections={navSections} />}
            {customising && <CustomiseSheet hubSettings={hubSettings} updateHubSettings={updateHubSettings} feed={feed} language={language} onClose={closeSheet} />}

            <button
                type="button"
                aria-label="Back to top"
                onClick={scrollToTop}
                style={{
                    position: 'fixed', bottom: '90px', left: '50%', transform: 'translateX(-50%)', width: '44px', height: '44px',
                    borderRadius: '50%', background: 'rgba(0,0,0,0.6)', color: '#fff', border: '1px solid rgba(255,255,255,0.2)',
                    fontSize: 'var(--type-title)', cursor: 'pointer', opacity: showBackToTop ? 1 : 0, visibility: showBackToTop ? 'visible' : 'hidden',
                    transition: 'opacity 0.3s ease', zIndex: 900,
                }}
            >
                ↑
            </button>
        </div>
    );
}

export default TechSocialPage;
