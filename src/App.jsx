/* eslint-disable */
import React, { Suspense, useState, useEffect, useLayoutEffect } from 'react';
import { HashRouter, Routes, Route, useLocation } from 'react-router-dom';
import ErrorBoundary from './components/ErrorBoundary';
import {beginProductionActivity,markProductionStartupSettled,noteProductionInteraction} from './data/observability/runtime.js';
import { loadLazyRoute } from './runtime/routeChunkRecovery.js';
import BottomNav from './components/BottomNav';
import ScrollToTop from './components/ScrollToTop';
import DebugConsole from './components/DebugConsole';
import OnThisDayVisibilityController from './components/settings/OnThisDayVisibilityController.jsx';
import { useOnThisDayVisibilityViewModel } from './viewModels/useOnThisDayVisibilityViewModel';
import { WeatherProvider, useWeather } from './context/WeatherContext';
import { NewsProvider, useNews } from './context/NewsContext';
import { MarketProvider } from './context/MarketContext';
import { needsGlobalSections, homeRouteScope } from './features/home/newsDemand.js';
import {HomeExecutionProvider} from './features/home/HomeExecutionContext.jsx';
import {useHomeExecution} from './features/home/useHomeExecution.js';
import { SettingsProvider, useSettings } from './context/SettingsContext';
import { SegmentProvider } from './context/SegmentContext';
import { TopicProvider } from './context/TopicContext';
import './index.css';
import './styles/desktopRevamp.css';
import './styles/desktopPolish.css';
import './styles/weatherProfessionalTheme.css';

const MainPage = React.lazy(() => loadLazyRoute(() => import('./features/home/HomePage.jsx')));
const UpAheadPage = React.lazy(() => loadLazyRoute(() => import('./pages/UpAheadPage')));
const MyPlannerPage = React.lazy(() => loadLazyRoute(() => import('./pages/MyPlannerPage')));
const WeatherPage = React.lazy(() => loadLazyRoute(() => import('./pages/WeatherPage')));
const MarketPage = React.lazy(() => loadLazyRoute(() => import('./pages/MarketPage')));
const MarketNewPage = React.lazy(() => loadLazyRoute(() => import('./pages/MarketNewPage')));
const MarketSPage = React.lazy(() => loadLazyRoute(() => import('./pages/MarketSPage')));
const MarketBPage = React.lazy(() => loadLazyRoute(() => import('./pages/MarketBPage')));
const TechSocialPage = React.lazy(() => loadLazyRoute(() => import('./pages/TechSocialPage')));
const NewspaperPage = React.lazy(() => loadLazyRoute(() => import('./pages/NewspaperPage')));
const SettingsPage = React.lazy(() => loadLazyRoute(() => import('./pages/SettingsPage')));
const RefreshPage = React.lazy(() => loadLazyRoute(() => import('./pages/RefreshPage')));
const FollowingPage = React.lazy(() => loadLazyRoute(() => import('./pages/FollowingPage')));
const TopicDetail = React.lazy(() => loadLazyRoute(() => import('./pages/TopicDetail')));
const MorePage = React.lazy(() => loadLazyRoute(() => import('./pages/MorePage')));
const InsightPage = React.lazy(() => loadLazyRoute(() => import('./pages/InsightStoryFirstPage.jsx')));
const DataHealthPage = React.lazy(() => loadLazyRoute(() => import('./pages/DataHealthPage')));

/**
 * Global Progress Bar
 * "Deep Architect Mode" - High visibility, smooth animation, top of screen.
 */
const GlobalLoader = () => {
  const { loading: newsLoading } = useNews();
  const { loading: weatherLoading } = useWeather();
  const isLoading = newsLoading || weatherLoading;
  const [progress, setProgress] = useState(0);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    let timer;

    if (isLoading) {
      setTimeout(() => setVisible(true), 0);
      setProgress(10);

      timer = setInterval(() => {
        setProgress(prev => {
          if (prev >= 90) return prev;
          const increment = Math.max(1, (90 - prev) / 10);
          return prev + increment;
        });
      }, 200);
    } else {
      setProgress(100);

      setTimeout(() => {
        setVisible(false);
        setProgress(0);
      }, 400);
    }

    return () => clearInterval(timer);
  }, [isLoading]);

  if (!visible) return null;

  return (
    <div style={{
      position: 'fixed',
      top: 0,
      left: 0,
      right: 0,
      height: '3px',
      zIndex: 100000,
      pointerEvents: 'none'
    }}>
      <div style={{
        height: '100%',
        width: `${progress}%`,
        background: 'linear-gradient(90deg, #00D4AA, #58A6FF, #F0883E)',
        boxShadow: '0 0 10px rgba(0, 212, 170, 0.5)',
        transition: 'width 0.2s ease-out',
        borderRadius: '0 2px 2px 0'
      }} />
    </div>
  );
};

function OnThisDayVisibilityBinding() {
  const {
    onThisDayVisibilityControllerProps,
  } = useOnThisDayVisibilityViewModel();

  return (
    <OnThisDayVisibilityController
      {...onThisDayVisibilityControllerProps}
    />
  );
}

function ScheduledNewsProvider({children,path,settings}){
  const execution=useHomeExecution();
  return <NewsProvider autoSections={needsGlobalSections(path,settings)||execution.enabled.includes('classic')}>{children}</NewsProvider>;
}
// Router location changes still reach route consumers through Router context.
// The global acquisition/provider tree depends on home versus non-home demand,
// not the name or history key of every destination.
const NewsDemandBoundary=React.memo(function NewsDemandBoundary({children,path,settings}){
  return <HomeExecutionProvider path={path} settings={settings}><ScheduledNewsProvider path={path} settings={settings}>{children}</ScheduledNewsProvider></HomeExecutionProvider>;
});
function RouteNewsProvider({ children }) {
  const { pathname }=useLocation();
  const { settings }=useSettings();
  return <NewsDemandBoundary path={homeRouteScope(pathname)} settings={settings}>{children}</NewsDemandBoundary>;
}

function RouteLoadingFallback(){
  useLayoutEffect(()=>beginProductionActivity('route-suspense','navigation'),[]);
  return <div className="route-loader" role="status" aria-label="Loading page" />;
}
function RouteCommitSignal(){
  const {key}=useLocation();
  useLayoutEffect(()=>{noteProductionInteraction();markProductionStartupSettled();},[key]);
  return null;
}
import {startPublicationReconciliation} from './services/publicationReconciliation.js';
function PublicationReconciliation(){
  React.useEffect(()=>startPublicationReconciliation(),[]);
  return null;
}
function App() {
  console.log('[App] Rendering root component...');

  return (
    <SettingsProvider>
      <PublicationReconciliation />
      <SegmentProvider>
        <WeatherProvider lazy={true}>
          <HashRouter>
            <RouteNewsProvider>
              <MarketProvider>
                <TopicProvider>
                  <ScrollToTop />
                  <GlobalLoader />
                  <DebugConsole />
                  <OnThisDayVisibilityBinding />

                  <div className="app app-shell">
                    <Suspense fallback={<RouteLoadingFallback />}>
                      <Routes>
                        <Route
                          path="/"
                          element={
                            <ErrorBoundary label="Main">
                              <MainPage />
                            </ErrorBoundary>
                          }
                        />

                        <Route
                          path="/insight"
                          element={
                            <ErrorBoundary label="Insight">
                              <InsightPage />
                            </ErrorBoundary>
                          }
                        />

                        <Route
                          path="/markets"
                          element={
                            <ErrorBoundary label="Markets">
                              <MarketPage />
                            </ErrorBoundary>
                          }
                        />

                        <Route
                          path="/market-new"
                          element={
                            <ErrorBoundary label="Market_NEW">
                              <MarketNewPage />
                            </ErrorBoundary>
                          }
                        />

                        {/* The old pages keep their own address until Market_B replaces their report tools. */}
                        <Route
                          path="/market-old"
                          element={
                            <ErrorBoundary label="Market_NEW">
                              <MarketNewPage />
                            </ErrorBoundary>
                          }
                        />

                        <Route
                          path="/market-classic"
                          element={
                            <ErrorBoundary label="Market classic">
                              <MarketPage />
                            </ErrorBoundary>
                          }
                        />

                        <Route
                          path="/market-s"
                          element={
                            <ErrorBoundary label="Market_S">
                              <MarketSPage />
                            </ErrorBoundary>
                          }
                        />

                        <Route
                          path="/market-b"
                          element={
                            <ErrorBoundary label="Market_B">
                              <MarketBPage />
                            </ErrorBoundary>
                          }
                        />

                        <Route
                          path="/up-ahead"
                          element={
                            <ErrorBoundary label="Up Ahead">
                              <UpAheadPage />
                            </ErrorBoundary>
                          }
                        />

                        <Route
                          path="/my-planner"
                          element={
                            <ErrorBoundary label="My Planner">
                              <MyPlannerPage />
                            </ErrorBoundary>
                          }
                        />

                        <Route
                          path="/more"
                          element={
                            <ErrorBoundary label="More">
                              <MorePage />
                            </ErrorBoundary>
                          }
                        />

                        <Route
                          path="/weather"
                          element={
                            <ErrorBoundary label="Weather">
                              <WeatherPage />
                            </ErrorBoundary>
                          }
                        />

                        <Route
                          path="/tech-social"
                          element={
                            <ErrorBoundary label="Hub">
                              <TechSocialPage />
                            </ErrorBoundary>
                          }
                        />

                        <Route
                          path="/newspaper"
                          element={
                            <ErrorBoundary label="Newspaper">
                              <NewspaperPage />
                            </ErrorBoundary>
                          }
                        />

                        <Route
                          path="/settings"
                          element={
                            <ErrorBoundary label="Settings">
                              <SettingsPage />
                            </ErrorBoundary>
                          }
                        />

                        <Route
                          path="/refresh"
                          element={
                            <ErrorBoundary label="Refresh">
                              <RefreshPage />
                            </ErrorBoundary>
                          }
                        />

                        <Route
                          path="/following"
                          element={
                            <ErrorBoundary label="Following">
                              <FollowingPage />
                            </ErrorBoundary>
                          }
                        />

                        <Route
                          path="/following/:topicId"
                          element={
                            <ErrorBoundary label="Topic Detail">
                              <TopicDetail />
                            </ErrorBoundary>
                          }
                        />

                        <Route
                          path="/data-health"
                          element={
                            <ErrorBoundary label="Data Health">
                              <DataHealthPage />
                            </ErrorBoundary>
                          }
                        />
                      </Routes>
                      <RouteCommitSignal />
                    </Suspense>

                    <BottomNav />
                  </div>
                </TopicProvider>
              </MarketProvider>
            </RouteNewsProvider>
          </HashRouter>
        </WeatherProvider>
      </SegmentProvider>
    </SettingsProvider>
  );
}

export default App;
