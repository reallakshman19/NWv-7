import './runtime/migrateStorageIdentity.js';
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App.jsx'
import ErrorBoundary from './components/ErrorBoundary.jsx'
import { registerSW } from './registerSW'
import { publicReactErrorOptions, reportStartupFailure } from './runtime/publicRuntimeErrors.js';
import { getRuntimeCapabilities } from './runtime/runtimeCapabilities.js';

console.log('[Main] Application starting...');
if (import.meta.env.DEV) console.log('[Runtime]', getRuntimeCapabilities());

// Expose scoring test for manual verification
if (import.meta.env.DEV && typeof window !== 'undefined') {
    import('./utils/testScoring.js').then(({runScoringTests}) => { window.runScoringTests = runScoringTests; });
}

if (import.meta.env.PROD) {
    registerSW();
}

// Initialize Price Alert Web Worker
if (window.Worker) {
    let worker;
    try {
      worker = new Worker(new URL('./priceAlertWorker.js', import.meta.url), { type: 'module' });
      worker.onerror = () => { try { worker.terminate(); } catch { /* advisory */ } };
      worker.postMessage({ action: 'start', symbols: ['NIFTY', 'SENSEX'], _thresholds: {} });
      if (import.meta.env.DEV) worker.onmessage = (e) => console.log('[Main] Worker message:', e.data);
    } catch (error) {
      try { worker?.terminate(); } catch { /* advisory */ }
      console.warn('[Main] Optional price alerts unavailable', error?.name || 'Worker error');
    }
}

try {
  const rootElement = document.getElementById('root');
  if (!rootElement) throw new Error("Root element not found");

  createRoot(rootElement, import.meta.env.PROD ? publicReactErrorOptions() : undefined).render(
    <StrictMode>
      <ErrorBoundary>
        <App />
      </ErrorBoundary>
    </StrictMode>,
  );
} catch (e) {
  reportStartupFailure(e, import.meta.env.PROD);
  const root = document.getElementById('root');
  if (root) {
    const notice = document.createElement('p');
    notice.textContent = 'Application failed to start. Please reload.';
    root.replaceChildren(notice);
  }
}
