import React, {lazy,Suspense,useState} from 'react';
import HealthInspector from '../components/observability/HealthInspector.jsx';

const DataHealthPanel=lazy(()=>import('../components/DataHealthPanel.jsx'));

export default function DataHealthPage() {
  const [legacyOpen,setLegacyOpen]=useState(false);
  return (
    <div className="page-container">
      <main className="main-content">
        <h1>Data Health — Operations Console</h1>
        <HealthInspector page="data-health" embedded />
        <details onToggle={e=>setLegacyOpen(e.currentTarget.open)}><summary>Existing dataset provenance and quality diagnostics</summary>{legacyOpen&&<Suspense fallback={<p role="status">Loading existing provenance…</p>}><DataHealthPanel /></Suspense>}</details>
      </main>
    </div>
  );
}
