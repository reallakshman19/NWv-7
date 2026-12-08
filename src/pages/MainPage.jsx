import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {useProductionReadiness} from '../hooks/useProductionReadiness.js';

import Header from '../components/Header';
import {mainDisplayEnvelope} from '../data/observability/mainDisplayStatus.js';
import NewsSection from '../components/NewsSection';
import DailyDigestSection from '../components/DailyDigestSection.jsx';
import SectionNavigator from '../components/SectionNavigator';
import BreakingNews from '../components/BreakingNews';
import QuickWeather from '../components/QuickWeather';
import DataStateBoundary from '../components/DataStateBoundary.jsx';
import { useMediaQuery } from '../hooks/useMediaQuery';
import GradeBadge from '../components/audit/GradeBadge.jsx';
import '../components/audit/AuditDetailModal.css';
import { usePullToRefresh } from '../hooks/usePullToRefresh';
import TravelLocationBanner from '../components/travel/TravelLocationBanner.jsx';
import TravelLocalStories from '../components/travel/TravelLocalStories.jsx';
import { useMainTabViewModel } from '../viewModels/useMainTabViewModel.js';
import { useDailyDigestSectionViewModel } from '../viewModels/useDailyDigestSectionViewModel.js';
import SectionsDataSourceToggle from '../components/SectionsDataSourceToggle.jsx';
import SectionsReadingFallback from '../features/home/SectionsReadingFallback.jsx';

const MainPage = () => {
    const { isWebView } = useMediaQuery();
    const {
        envelope,
        settings,
        sections,
        sectionHealthSummaries,
        uiMode,
        currentSegment,
        notifPermission,
        newsData,
        breakingNews,
        travelLocationProfile,
        prioritizedNewsData,
        latestStories,
        topStoriesPresentation,
        setTopStoriesPresentation,
        toplineContent,
        fallbackTopline,
        mainTabAudit,
        navSections,
        refreshAll,
        isLoading,
        loadingPhase,
        isUrgentMode,
        error,
        marketTickerProps,
        themeToggleProps,
        shellRuntimeProps,
    } = useMainTabViewModel({ isWebView });
    useProductionReadiness('main-content',isLoading);
    const dailyDigest = useDailyDigestSectionViewModel();
    const { refresh: refreshDailyDigest } = dailyDigest;

    const refreshPage = useCallback(async () => {
        const [mainResult] = await Promise.allSettled([refreshAll()]);
        // A swipe can queue behind boot. Refresh the derived digest after that
        // canonical Sections cycle so it reads the new epoch, not boot's data.
        await Promise.allSettled([refreshDailyDigest()]);
        if (mainResult.status === 'fulfilled') return mainResult.value;
        return { ok: false, error: mainResult.reason?.message || String(mainResult.reason) };
    }, [refreshAll, refreshDailyDigest]);
    const { pullDistance, refreshing } = usePullToRefresh(refreshPage);

    const [showBackToTop, setShowBackToTop] = useState(false);

    const getHealthSummary = (...keys) => {
        for (const key of keys) {
            if (sectionHealthSummaries?.[key]) return sectionHealthSummaries[key];
        }
        return null;
    };

    const chennaiSectionNews = prioritizedNewsData.chennai || newsData.chennai;
    const localSectionNews = prioritizedNewsData.local || newsData.local;
    const showDailyDigestSection = dailyDigest.hasCards
        || dailyDigest.loading
        || dailyDigest.availability !== 'UNKNOWN'
        || Boolean(dailyDigest.error);
    const pageNavSections = showDailyDigestSection
        ? [...navSections.slice(0, 2), { id: 'daily-digest', icon: '🗞️', label: 'Digest' }, ...navSections.slice(2)].filter(Boolean)
        : navSections;

    useEffect(() => {
        const handleScroll = () => {
            setShowBackToTop(window.scrollY > 400);
        };

        window.addEventListener('scroll', handleScroll);

        return () => window.removeEventListener('scroll', handleScroll);
    }, []);

    const scrollToTop = () => {
        window.scrollTo({ top: 0, behavior: 'smooth' });
    };

    const headerActions = (
        <div className="header__actions">
            <Link to="/refresh" className="header__action-btn">🔄</Link>
            <Link to="/settings" className="header__action-btn">⚙️</Link>
        </div>
    );

    const dailyDigestSection = showDailyDigestSection ? (
        <DailyDigestSection
            cards={dailyDigest.cards}
            digestDate={dailyDigest.digestDate}
            frozenAt={dailyDigest.frozenAt}
            compositionState={dailyDigest.compositionState}
            deliveryMode={dailyDigest.deliveryMode}
            availability={dailyDigest.availability}
            loading={dailyDigest.loading}
            error={dailyDigest.error}
            onRefresh={refreshDailyDigest}
        />
    ) : null;

    const worldNewsSection = (
        <NewsSection
            id="world-news"
            title="World"
            icon="🌍"
            colorClass="news-section__title--world"
            news={newsData.world}
            maxDisplay={sections.world?.count || 5}
            healthSummary={getHealthSummary('world', 'world-news')}
        />
    );

    return (
        <div className={`page-container mode-${uiMode} ${isWebView ? 'page-container--desktop' : ''}`}>


            <div style={{
                height: `${refreshing ? 36 : pullDistance}px`,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                overflow: 'hidden',
                background: 'var(--bg-secondary)',
                color: 'var(--accent-primary)',
                fontSize: '0.8rem',
                transition: pullDistance === 0 ? 'height 0.3s ease' : 'none'
            }}>
                <span style={{ transform: `rotate(${pullDistance * 2}deg)` }}>↻</span>
                <span role="status" style={{ marginLeft: '8px' }}>
                    {refreshing ? 'Refreshing…' : pullDistance >= 60 ? 'Release to refresh' : 'Pull to refresh'}
                </span>
            </div>

            <Header
                title=""
                icon=""
                actions={headerActions}
                loadingPhase={loadingPhase}
                showMarket
                marketTickerProps={marketTickerProps}
                themeToggleProps={themeToggleProps}
                shellRuntimeProps={shellRuntimeProps}
            />

            <SectionsDataSourceToggle />

            <main className={`main-content ${isWebView ? 'main-content--desktop' : ''}`}>
                <details className="obs-legacy-audit"><summary>Detailed quality audit</summary><GradeBadge audit={mainTabAudit} label="Main tab quality grade" position="inline" compact /></details>
                <BreakingNews items={breakingNews} />
                <DataStateBoundary
                    envelope={mainDisplayEnvelope(envelope)}
                    loading={isLoading}
                    error={error}
                    onRetry={refreshPage}
                    label="Main"
                    emptyTitle="No updates available"
                    emptyMessage="Main feed is empty. Try refreshing or checking source health."
                    errorTitle="Main feed unavailable"
                    errorMessage={error || 'Unable to load the main feed.'}
                    allowDegraded={true}
                    treatEmptyAsReady={false}
                    showMeta={false}
                    showBanner={true}
                >
                    {() => (
                        <>
                            {isLoading && (
                                <div className="loading" style={{ padding: '40px' }}>
                                    <div className="loading__spinner"></div>
                                    <span>Loading Updates...</span>
                                </div>
                            )}

                            {isWebView ? (
                                <div className="main-page-grid">
                                    <div className="left-col">
                                        <QuickWeather />

                                        <TravelLocationBanner profile={travelLocationProfile} />
                                        <TravelLocalStories newsData={prioritizedNewsData} profile={travelLocationProfile} />

                                    </div>

                                    <div className="right-col">
                                        <div className="news-sections">
                                            {latestStories.length > 0 && (
                                                <NewsSection
                                                    id="top-stories"
                                                    title="Top Stories"
                                                    icon="⭐"
                                                    colorClass="news-section__title--world"
                                                    news={latestStories}
                                                    maxDisplay={10}
                                                    presentation={topStoriesPresentation}
                                                    onPresentationChange={setTopStoriesPresentation}
                                                    healthSummary={getHealthSummary('topStories', 'top-stories', 'topstories', 'frontPage')}
                                                />
                                            )}

                                            {newsData.world?.length ? worldNewsSection : null}
                                            <SectionsReadingFallback top={!latestStories.length} world={!newsData.world?.length && sections.world?.enabled !== false} loading={isLoading} retry={refreshPage}/>
                                            {dailyDigestSection}

                                            {sections.india?.enabled && (
                                                <NewsSection
                                                    id="india-news"
                                                    title="India News"
                                                    icon="🇮🇳"
                                                    colorClass="news-section__title--india"
                                                    news={newsData.india}
                                                    maxDisplay={sections.india.count || 5}
                                                    healthSummary={getHealthSummary('india', 'india-news')}
                                                />
                                            )}

                                            {sections.chennai?.enabled && (
                                                <NewsSection
                                                    id="chennai-news"
                                                    title="Tamil Nadu"
                                                    icon="🏛️"
                                                    colorClass="news-section__title--chennai"
                                                    news={chennaiSectionNews}
                                                    maxDisplay={sections.chennai.count || 5}
                                                    healthSummary={getHealthSummary('chennai', 'chennai-news', 'tn', 'tamilNadu')}
                                                />
                                            )}

                                            {sections.local?.enabled && (
                                                <NewsSection
                                                    id="local-news"
                                                    title="Muscat / Local"
                                                    icon="📍"
                                                    colorClass="news-section__title--local"
                                                    news={localSectionNews}
                                                    maxDisplay={sections.local.count || 5}
                                                    healthSummary={getHealthSummary('local', 'local-news', 'muscat', 'muscat-news')}
                                                />
                                            )}
                                        </div>
                                    </div>
                                </div>
                            ) : (
                                <div className="content-wrapper">
                                    <>
                                            <div className="topline">
                                                <div
                                                    className="topline__label"
                                                    style={{ display: 'flex', alignItems: 'center', gap: '6px' }}
                                                >
                                                    <span>{toplineContent?.icon || '📰'}</span>
                                                    <span>{toplineContent?.type || 'TOPLINE'}</span>
                                                </div>
                                                <div className="topline__text">
                                                    {toplineContent?.text || fallbackTopline}
                                                </div>
                                            </div>

                                    </>
                                    <QuickWeather />

                                    <TravelLocalStories newsData={prioritizedNewsData} profile={travelLocationProfile} />

                                    <div className="news-sections">
                                        {(!isUrgentMode || breakingNews.length === 0) && (
                                            <>
                                                {latestStories.length > 0 && (
                                                    <NewsSection
                                                        id="top-stories"
                                                        title="Top Stories"
                                                        icon="⭐"
                                                        colorClass="news-section__title--world"
                                                        news={latestStories}
                                                        maxDisplay={10}
                                                        presentation={topStoriesPresentation}
                                                        onPresentationChange={setTopStoriesPresentation}
                                                        healthSummary={getHealthSummary('topStories', 'top-stories', 'topstories', 'frontPage')}
                                                    />
                                                )}

                                                {newsData.world?.length ? worldNewsSection : null}
                                            <SectionsReadingFallback top={!latestStories.length} world={!newsData.world?.length && sections.world?.enabled !== false} loading={isLoading} retry={refreshPage}/>
                                                {dailyDigestSection}

                                                {sections.india?.enabled && (
                                                    <NewsSection
                                                        id="india-news"
                                                        title="India"
                                                        icon="🇮🇳"
                                                        colorClass="news-section__title--india"
                                                        news={newsData.india}
                                                        maxDisplay={sections.india.count || 5}
                                                        healthSummary={getHealthSummary('india', 'india-news')}
                                                    />
                                                )}

                                                {sections.chennai?.enabled && (
                                                    <NewsSection
                                                        id="chennai-news"
                                                        title="Tamil Nadu"
                                                        icon="🏛️"
                                                        colorClass="news-section__title--chennai"
                                                        news={chennaiSectionNews}
                                                        maxDisplay={sections.chennai.count || 5}
                                                        healthSummary={getHealthSummary('chennai', 'chennai-news', 'tn', 'tamilNadu')}
                                                    />
                                                )}

                                                {sections.local?.enabled && (
                                                    <NewsSection
                                                        id="local-news"
                                                        title="Muscat"
                                                        icon="📍"
                                                        colorClass="news-section__title--local"
                                                        news={localSectionNews}
                                                        maxDisplay={sections.local.count || 5}
                                                        healthSummary={getHealthSummary('local', 'local-news', 'muscat', 'muscat-news')}
                                                    />
                                                )}

                                            </>
                                        )}
                                    </div>
                                </div>
                            )}

                            {settings.debugLogs && (
                                <div style={{
                                    display: 'flex',
                                    alignItems: 'center',
                                    gap: '10px',
                                    marginTop: 'var(--spacing-md)',
                                    padding: '8px 12px',
                                    background: 'var(--bg-secondary)',
                                    borderRadius: 'var(--radius-sm)',
                                    fontSize: '0.7rem',
                                    color: 'var(--text-muted)',
                                    flexWrap: 'wrap'
                                }}>
                                    <span title="Segment">{currentSegment.icon} {currentSegment.label}</span>
                                    <span title="Notifications">{notifPermission === 'granted' ? '🔔' : '🔕'}</span>
                                    <span title="UI Mode">📱 {uiMode}</span>
                                    <span title="Source">{envelope?.source || 'context'}</span>
                                    <span title="Freshness">{envelope?.freshness || 'unknown'}</span>
                                </div>
                            )}
                        </>
                    )}
                </DataStateBoundary>
            </main>

            {pageNavSections.length > 0 && (
                <SectionNavigator sections={pageNavSections} />
            )}

            {showBackToTop && (
                <button
                    type="button"
                    onClick={scrollToTop}
                    className="back-to-top"
                    aria-label="Back to top"
                >
                    ↑
                </button>
            )}
        </div>
    );
};

export default MainPage;
