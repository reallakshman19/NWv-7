/**
 * NewsnWeather Market Desk R2.1 - WP-09 Granular Cache Management & Invalidation
 *
 * Implements safe, epoch-guarded cache purging with live store invalidation.
 * Strictly protects user portfolio transactions, holdings, and watchlists.
 */

import React, { useState } from 'react';
import { CACHE_KEYS_BY_TARGET } from './storageManager.js';

export function ClearCacheModal({ onPurgeCaches }) {
  const [selectedTarget, setSelectedTarget] = useState(null);
  const [purgeResult, setPurgeResult] = useState(null);
  const [confirming, setConfirming] = useState(false);

  const targets = [
    {
      id: 'fx',
      label: 'Foreign Exchange Rate Cache',
      desc: 'Clears saved OMR/INR, USD/INR, EUR/INR and GBP/INR reference rates.',
      keys: CACHE_KEYS_BY_TARGET.fx
    },
    {
      id: 'nav',
      label: 'Mutual Fund NAV & History Cache',
      desc: 'Clears cached MFapi scheme NAVs and series histories. Saved fund watchlists remain 100% intact.',
      keys: CACHE_KEYS_BY_TARGET.nav
    },
    {
      id: 'commodities',
      label: 'Precious Metals (Gold / Silver) Cache',
      desc: 'Clears retained XAU/USD and XAG/USD Gold API spot quotes.',
      keys: CACHE_KEYS_BY_TARGET.commodities
    },
    {
      id: 'receipts',
      label: 'Source Activity Receipts Log',
      desc: 'Clears the 100-record local source activity log. Next verifications will rebuild the log.',
      keys: CACHE_KEYS_BY_TARGET.receipts
    },
    {
      id: 'all',
      label: 'Purge All Listed Caches',
      desc: 'Clears the listed rate, fund and activity records.',
      keys: ['All allowlisted cache keys']
    }
  ];

  const handleInitiatePurge = (targetId) => {
    setSelectedTarget(targetId);
    setConfirming(true);
    setPurgeResult(null);
  };

  const handleExecutePurge = () => {
    if (onPurgeCaches && selectedTarget) {
      const result = onPurgeCaches(selectedTarget);
      setPurgeResult(result);
      setConfirming(false);
    }
  };

  return (
    <div className="health-section">
      <div className="health-section-header">
        <div>
          <h3 className="health-section-title">Granular Cache Controls & Concurrency Guard</h3>
          <p className="health-section-desc">
            Safely purge temporary API response caches and invalidate live memory stores.
          </p>
        </div>
      </div>

      <div className="cache-safety-guarantee-banner" role="status">
        <span className="guarantee-icon">🛡️</span>
        <div className="guarantee-text">
          <strong>Permanent Data Inviolability:</strong>
          <span> Personal portfolio transactions, asset holdings, and saved watchlists are strictly protected and will never be deleted by cache operations.</span>
        </div>
      </div>

      <div className="cache-targets-grid">
        {targets.map((tgt) => (
          <div key={tgt.id} className="cache-target-card">
            <div className="target-top">
              <h4 className="target-title">{tgt.label}</h4>
              <button
                type="button"
                className="health-action-btn btn-purge"
                onClick={() => handleInitiatePurge(tgt.id)}
              >
                Purge Cache
              </button>
            </div>
            <p className="target-desc">{tgt.desc}</p>
            <div className="target-keys">
              <small>Target Keys: <code>{tgt.keys.join(', ')}</code></small>
            </div>
          </div>
        ))}
      </div>

      {confirming && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="modal-title">
          <div className="modal-dialog">
            <h4 id="modal-title" className="modal-title">Confirm Cache Invalidation</h4>
            <p className="modal-body">
              Are you sure you want to purge <strong>{selectedTarget.toUpperCase()}</strong> cache?
              This clears the selected records and resets their active cache when applicable.
            </p>
            <div className="modal-footer">
              <button
                type="button"
                className="health-action-btn btn-danger"
                onClick={handleExecutePurge}
              >
                Yes, Purge Now
              </button>
              <button
                type="button"
                className="health-action-btn btn-secondary"
                onClick={() => setConfirming(false)}
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {purgeResult && (
        <div className="status-alert mt-4" role="status">
          <div className="alert-header">
            <strong>{purgeResult.persistentDeleted && purgeResult.memoryInvalidated
              ? '✓ Purge Completed Successfully'
              : 'Cache purge incomplete'}</strong>
            {purgeResult.epoch && <span className="epoch-tag">Epoch: #{purgeResult.epoch}</span>}
          </div>
          <p>
            Deleted keys: <code>{(purgeResult.keysPurged || []).join(', ') || 'None'}</code>
          </p>
          {purgeResult.purgedAt && <small>Cleanup attempted at <time dateTime={purgeResult.purgedAt}>{new Date(purgeResult.purgedAt).toLocaleString()}</time>.</small>}
        </div>
      )}
    </div>
  );
}
