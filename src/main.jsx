import './runtime/migrateStorageIdentity.js';
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App.jsx'
import ErrorBoundary from './components/ErrorBoundary.jsx'
import { registerSW } from './registerSW'
import { getSettings } from './utils/storage.js';
import { prepareLanguage } from './i18n/language.js';
import { publicReactErrorOptions, reportStartupFailure } from './runtime/publicRuntimeErrors.js';
import { resumePlannerAccount } from './services/plannerAccount/accountOption.js';
import { markProductionStartupSettled } from './data/observability/runtime.js';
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

// Price alerts are not simulated by a startup polling worker. The previous
// CHECK_COMPLETE timer never acquired prices or delivered a user alert.

function start() {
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
    markProductionStartupSettled(); // terminal startup failure, not a success claim
    const root = document.getElementById('root');
    if (root) {
      const notice = document.createElement('p');
      notice.textContent = 'Application failed to start. Please reload.';
      root.replaceChildren(notice);
    }
  }
}

let language = 'en';
try { language = getSettings()?.language; } catch { /* The app itself reports storage it cannot read. */ }
if (language === 'ta') void prepareLanguage(language).then(start);
else start();
void resumePlannerAccount();
