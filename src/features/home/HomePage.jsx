import React, { lazy, Suspense } from 'react';
import { useSettings } from '../../context/SettingsContext.jsx';
import { loadLazyRoute } from '../../runtime/routeChunkRecovery.js';
import ErrorBoundary from '../../components/ErrorBoundary.jsx';
import {useHealthScope} from '../../components/observability/useHealthScope.js';
import { normalizeHomeMode } from './homeSettings.js';
import {useHomeExecution} from './useHomeExecution.js';
import {useProductionReadiness} from '../../hooks/useProductionReadiness.js';

const Classic = lazy(() => loadLazyRoute(() => import('../../pages/MainPage.jsx')));
const Timeline = lazy(() => loadLazyRoute(() => import('./timeline/TimelinePage.jsx')));
const Newspaper = lazy(() => loadLazyRoute(() => import('./newspaper/NewspaperHomePage.jsx')));
const pages = { classic: Classic, timeline: Timeline, newspaper: Newspaper };

function HomeOpening({name}){
  useProductionReadiness('home-route-'+name,true);
  return <div className="route-loader" role="status">Opening {name}…</div>;
}

export default function HomePage() {
  const { settings } = useSettings();
  const mode = normalizeHomeMode(settings?.uiMode);
  const execution=useHomeExecution();
  const enabled=execution?.enabled||[mode];
  useHealthScope('main',{dependencies:mode==='timeline'?'home-timeline':mode==='newspaper'?'home-newspaper':null});
  // Classic's existing NewsProvider is its background engine. Only the active
  // reading surface mounts. Alternative hosts keep their sessions across swaps.
  return <>{Object.entries(pages).filter(([name])=>name===mode||name!=='classic'&&enabled.includes(name)).map(([name])=>{
    const Page=pages[name];
    const active=name===mode;
    return <ErrorBoundary key={name} label={active?'Main':name+' background'} silent={!active} resetKeys={[active]}>
      <Suspense fallback={active?<HomeOpening name={name}/>:null}>
        <Page active={active} executionPolicy={execution?.policy||'on-demand'}/>
      </Suspense>
    </ErrorBoundary>;
  })}</>;
}
