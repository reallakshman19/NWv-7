import React, { lazy, Suspense } from 'react';
import { useSettings } from '../../context/SettingsContext.jsx';
import { loadLazyRoute } from '../../runtime/routeChunkRecovery.js';
import ErrorBoundary from '../../components/ErrorBoundary.jsx';
import {useHealthScope} from '../../components/observability/useHealthScope.js';
import { normalizeHomeMode } from './homeSettings.js';

const Classic = lazy(() => loadLazyRoute(() => import('../../pages/MainPage.jsx')));
const Timeline = lazy(() => loadLazyRoute(() => import('./timeline/TimelinePage.jsx')));
const Newspaper = lazy(() => loadLazyRoute(() => import('./newspaper/NewspaperHomePage.jsx')));
const pages = { classic: Classic, timeline: Timeline, newspaper: Newspaper };

export default function HomePage() {
  const { settings } = useSettings();
  const mode = normalizeHomeMode(settings?.uiMode);
  const Page = pages[mode];
  useHealthScope('main',{dependencies:mode==='timeline'?'home-timeline':mode==='newspaper'?'home-newspaper':null});
  return <ErrorBoundary key={mode} label="Main">
    <Suspense fallback={<div className="route-loader" role="status">Opening {mode}…</div>}>
      <Page />
    </Suspense>
  </ErrorBoundary>;
}
