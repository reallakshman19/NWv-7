import React, {lazy,Suspense,useState} from 'react';
import { loadLazyRoute } from '../runtime/routeChunkRecovery.js';
import HealthInspector from '../components/observability/HealthInspector.jsx';

const DataHealthPanel=lazy(()=>loadLazyRoute(()=>import('../components/DataHealthPanel.jsx')));

export default function DataHealthPage() {
  const [legacyOpen,setLegacyOpen]=useState(false);
  const [investigate,setInvestigate]=useState({revision:0,target:null});
  return (
    <div className="page-container obs-health-page">
      <main id="operations-console-page" className="main-content obs-health-main" tabIndex={-1}>
        <h1>Data Health — Operations Console</h1>
        <HealthInspector key={investigate.revision} page="data-health" embedded initialInvestigation={investigate.target} />
        <details onToggle={e=>setLegacyOpen(e.currentTarget.open)}><summary>Existing dataset provenance and quality diagnostics</summary>{legacyOpen&&<Suspense fallback={<p role="status">Loading existing provenance…</p>}><DataHealthPanel onInvestigateSections={trace=>setInvestigate(old=>({revision:old.revision+1,target:trace?{dimension:"trace",value:trace}:{dimension:"module",value:"sections"}}))} /></Suspense>}</details>
      </main>
    </div>
  );
}
