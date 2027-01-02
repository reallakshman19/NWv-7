import React, { useState, useCallback, useSyncExternalStore } from 'react';
import { FiCloudOff, FiLayers, FiRadio } from 'react-icons/fi';
import {
    getFetchMode, getPreferredFetchMode, isCloudflareSectionsUnavailable,
    setFetchMode, subscribeFetchMode, FETCH_MODES,
} from '../utils/fetchMode.js';
import Maintenance from './Maintenance.jsx';
import { clearEnvelopeCache } from '../data/orchestrator/useDataset.js';

export default function FetchModeToggle() {
    return <Maintenance><FetchModeButtons /></Maintenance>;
}

function FetchModeButtons() {
    const mode = useSyncExternalStore(subscribeFetchMode, getFetchMode);
    const cloudflareUnavailable = useSyncExternalStore(subscribeFetchMode, isCloudflareSectionsUnavailable);
    const [saveFailed, setSaveFailed] = useState(false);

    const toggle = useCallback((next) => {
        if (next === getPreferredFetchMode()) return;
        if (!setFetchMode(next)) {
            setSaveFailed(true);
            return;
        }
        setSaveFailed(false);
        clearEnvelopeCache();
        // Reload the page so all contexts and services re-initialise with the new mode.
        window.location.reload();
    }, []);

    const isLive = mode === FETCH_MODES.LIVE;

    return (
        <div className="fetch-mode-toggle" role="group" aria-label="Data fetch mode (runtime and page restrictions apply)">
            <button
                type="button"
                className={`fmt-btn${!isLive ? ' fmt-btn--active' : ''}`}
                onClick={() => toggle(FETCH_MODES.HYBRID)}
                title="Hybrid: prefer published data; eligible pages may refresh feeds. Up Ahead has its own Worker-first source policy."
                aria-pressed={!isLive}
            >
                {!isLive && <FiLayers className="fmt-active-icon" aria-hidden="true" focusable="false" />}
                Hybrid
            </button>
            <button
                type="button"
                className={`fmt-btn${isLive ? ' fmt-btn--active' : ''}`}
                onClick={() => toggle(FETCH_MODES.LIVE)}
                title="Live: request fresh sources only where runtime permits; static hosts use published snapshots. Up Ahead follows its separate Worker-first policy."
                aria-pressed={isLive}
            >
                {isLive && <FiRadio className="fmt-active-icon" aria-hidden="true" focusable="false" />}
                Live
            </button>
            {cloudflareUnavailable && (
                <span className="fmt-cloud-warning" role="status"
                    aria-label="Cloudflare Sections unavailable. Live fallback mode."
                    title="Cloudflare Sections unavailable. Live mode checks alternate news sources.">
                    <FiCloudOff aria-hidden="true" />
                </span>
            )}
            {saveFailed && <span role="status">Could not save the data mode on this device.</span>}
        </div>
    );
}
