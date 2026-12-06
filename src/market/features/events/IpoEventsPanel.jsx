/**
 * NewsnWeather Market Desk R2.1 - WP-07 IPO, NFO & Finance Events Desk Workspace Panel
 * Comprehensive Primary Issues, Mutual Fund NFOs, Market Calendar & Finance News Briefing.
 *
 * Conforms to:
 * - Direct official issue links to NSE, BSE, SEBI with false-zero prevention (WP00-020).
 * - Mutual fund NFO lifecycle classifier with custody preservation and AMFI fallback.
 * - Evidence-backed market calendar (RBI MPC range, confirmed holidays, tentative windows).
 * - Finance news reuse from sectionsDataset envelope under user-local custody.
 * - Component-level failure isolation (MKT-032).
 */

import React, { useState } from 'react';
import { useEventsStore } from './eventsStore.js';
import {
  REGISTERED_ISSUE_SOURCES,
  ADDITIONAL_OFFICIAL_LINKS
} from './ipoData.js';
import { EventTimeline } from './EventTimeline.jsx';
import { MultiTierDeck } from '../../components/MultiTierDeck.jsx';
import { ObservationCadenceBadge } from '../../components/ObservationCadenceBadge.jsx';
import { CADENCE_TYPES } from '../../services/fallbackChain.js';
import { getPlenitudeWidgetUrl } from '../indices/headlineIndexResolution.js';
import '../../components/marketBento.css';
import { EconomyNews } from '../overview/EconomyNews.jsx';
import './events.css';

export function IpoEventsPanel({ onNavigateWorkspace = null, now = null }) {
  const [defaultNow] = useState(() => Date.now());
  const effectiveNow = now ?? defaultNow;
  const { state, actions } = useEventsStore();
  const [activeTab, setActiveTab] = useState(state.activeTab || 'ipo');

  const handleTabChange = (tab) => {
    setActiveTab(tab);
    actions.setActiveTab(tab);
  };

  return (
    <div className="events-workspace">
      {/* Top Header Bar */}
      <div className="events-header">
        <div className="events-title-group">
          <div className="events-title-row">
            {onNavigateWorkspace && (
              <button
                type="button"
                className="portfolio-btn portfolio-btn-secondary btn-xs"
                onClick={() => onNavigateWorkspace('overview')}
                title="Return to Market Overview"
              >
                ← Overview
              </button>
            )}
            <h2 className="events-title">IPO, NFO &amp; Financial Events</h2>
          </div>
          <span className="events-subtitle">
            Official exchange public issue trackers, mutual fund NFO announcements, economic calendar milestones, and finance news briefing.
          </span>
        </div>
      </div>

      {/* Statutory / Regulatory Disclaimer Banner */}
      <div className="events-disclaimer-banner" role="note">
        <strong>Official Exchange Issue Desks:</strong> Primary equity public issue bidding, subscription books, and allotment allocations are administered directly by the National Stock Exchange of India (NSE) and BSE Limited.
      </div>

      {/* Main Workspace Navigation Tabs */}
      <div className="events-tabs-nav" role="tablist" aria-label="Event desk views">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'ipo'}
          className={`events-nav-tab ${activeTab === 'ipo' ? 'active' : ''}`}
          onClick={() => handleTabChange('ipo')}
        >
          Official Public Issues (IPO/FPO)
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'nfo'}
          className={`events-nav-tab ${activeTab === 'nfo' ? 'active' : ''}`}
          onClick={() => handleTabChange('nfo')}
        >
          Mutual Fund NFOs
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'calendar'}
          className={`events-nav-tab ${activeTab === 'calendar' ? 'active' : ''}`}
          onClick={() => handleTabChange('calendar')}
        >
          Market Calendar &amp; Holidays
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'news'}
          className={`events-nav-tab ${activeTab === 'news' ? 'active' : ''}`}
          onClick={() => handleTabChange('news')}
        >
          Finance News Briefing
        </button>
      </div>

      {/* TAB 1: OFFICIAL PUBLIC ISSUES (IPO/FPO) */}
      {activeTab === 'ipo' && (
        <>
          <MultiTierDeck
            title="IPO Desk & Public Issues · Sources"
            subtitle="Plenitude Live IPO & GMP → NSE Public Issues → BSE IPO Book → SEBI DRHP Archive"
            tiers={[
              {
                id: 'ipo-plenitude-live',
                sourceId: 'plenitude-nse-indices',
                label: 'Plenitude Live IPO & GMP',
                shortLabel: 'Plenitude IPO',
                publisher: 'Plenitude Connect',
                kind: 'plenitude',
                cadence: CADENCE_TYPES.LIVE,
                exchangeSessionSensitive: true,
                frameHeight: 380,
                frameTitle: 'India IPO & SME Public Issues from Plenitude Connect',
                disclaimer: 'Free live IPO watch widget (requires Live Feeds on)',
                instrument: {
                  type: 'EVENT',
                  instrumentId: 'EVENT:IPO',
                  currency: 'INR',
                  displayName: 'India IPO Desk',
                },
                buildUrl: (look) =>
                  getPlenitudeWidgetUrl('ipo', {}, look, {
                    type: 'EVENT',
                    instrumentId: 'EVENT:IPO',
                    currency: 'INR',
                    displayName: 'India IPO Desk',
                  }),
              },
              {
                id: 'ipo-nse-issues',
                label: 'NSE Public Issues Directory',
                shortLabel: 'NSE IPOs',
                publisher: 'NSE India',
                kind: 'links',
                cadence: CADENCE_TYPES.EOD,
                description: 'Verify open mainboard and SME public issues directly on NSE.',
                links: [{ label: 'NSE Current Public Issues', href: 'https://www.nseindia.com/market-data/all-upcoming-issues-ipo' }],
              },
              {
                id: 'ipo-bse-issues',
                label: 'BSE IPO & Offer Book',
                shortLabel: 'BSE IPOs',
                publisher: 'BSE India',
                kind: 'links',
                cadence: CADENCE_TYPES.EOD,
                description: 'Verify live subscription status and BSE public issue book directly on BSE.',
                links: [{ label: 'BSE Public Issues Portal', href: 'https://www.bseindia.com/publicissue.html' }],
              },
              {
                id: 'ipo-sebi-drhp',
                label: 'SEBI Offer Documents (DRHP / RHP)',
                shortLabel: 'SEBI DRHP',
                publisher: 'SEBI',
                kind: 'links',
                cadence: CADENCE_TYPES.LAST_TRADED,
                description: 'Statutory draft red herring prospectuses and offer filings on SEBI.',
                links: [{ label: 'SEBI Public Issues & Offer Documents', href: 'https://www.sebi.gov.in/sebiweb/home/HomeAction.do?doListing=yes&sid=3&ssid=15&smid=10' }],
              },
            ]}
          />
          <section className="events-view-section" aria-labelledby="view-heading-ipo">
          <div className="events-section-header">
            <div>
              <h3 id="view-heading-ipo" className="events-section-title">Official Exchange Public Issue Desks</h3>
              <span className="events-section-desc">Direct statutory portals for mainboard IPOs, SME issues, corporate advertisements, and SEBI draft prospectuses</span>
            </div>
          </div>

          {/* Primary Market & Exchange Issue Gateway */}
          <div className="statutory-gateway-card">
            <div className="statutory-gateway-card__head">
              <div>
                <h4 className="statutory-gateway-card__title">
                  Primary Market &amp; Exchange Issue Gateway
                </h4>
                <p className="statutory-gateway-card__desc">
                  Open the official exchange desk for current issues, subscription status, and price bands.
                </p>
              </div>
              <span className="portfolio-badge badge-source">
                Statutory Portals
              </span>
            </div>
            <div className="statutory-gateway-grid">
              <a
                href="https://www.nseindia.com/market-data/all-upcoming-issues-ipo"
                target="_blank"
                rel="noopener noreferrer"
                className="statutory-gateway-link"
              >
                <span>NSE Current &amp; Upcoming Issues</span>
                <span>↗</span>
              </a>
              <a
                href="https://www.bseindia.com/markets/PublicIssues/IPOIssues_new.aspx"
                target="_blank"
                rel="noopener noreferrer"
                className="statutory-gateway-link"
              >
                <span>BSE Public Issues Register</span>
                <span>↗</span>
              </a>
              <a
                href="https://www.sebi.gov.in/sebiweb/home/HomeAction.do?doListing=yes&amp;sid=3&amp;ssid=15&amp;smid=10"
                target="_blank"
                rel="noopener noreferrer"
                className="statutory-gateway-link"
              >
                <span>SEBI Draft Offer Documents</span>
                <span>↗</span>
              </a>
            </div>
          </div>

          <div className="portals-full-grid">
            {/* WP-00 Registered Exchange Issue Desks */}
            {REGISTERED_ISSUE_SOURCES.filter(s => s.id !== 'amfi-nfo').map(src => (
              <div key={src.id} className="portal-card">
                <div className="portal-card-top">
                  <h4 className="portal-card-title">{src.title}</h4>
                  <span className="portfolio-badge badge-source">{src.publisher}</span>
                </div>
                <p className="portal-card-desc">{src.description}</p>
                <div className="portal-card-footer">
                  <a
                    href={src.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="portal-action-btn"
                  >
                    Open Official Desk ↗
                  </a>
                </div>
              </div>
            ))}

            {/* Additional Verified Official Statutory Links */}
            {ADDITIONAL_OFFICIAL_LINKS.map(link => (
              <div key={link.id} className="portal-card">
                <div className="portal-card-top">
                  <h4 className="portal-card-title">{link.title}</h4>
                  <span className="portfolio-badge badge-external">Official Filing</span>
                </div>
                <p className="portal-card-desc">{link.description}</p>
                <div className="portal-card-footer">
                  <a
                    href={link.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="portal-action-btn"
                  >
                    View Official Filing ↗
                  </a>
                </div>
              </div>
            ))}
          </div>

          <div className="events-callout-box">
            <h4>Bidding &amp; Allotment Verification Rule</h4>
            <p>
              Subscription status, retail bid multipliers, and basis of allotment must be verified directly through your registered broker or the designated Registrar &amp; Share Transfer Agent (RTA) such as Link Intime, KFintech, or Bigshare.
            </p>
          </div>
        </section>
        </>
      )}

      {/* TAB 2: MUTUAL FUND NFOS */}
      {activeTab === 'nfo' && (
        <section className="events-view-section" aria-labelledby="view-heading-nfo">
          <div className="events-section-header">
            <div>
              <h3 id="view-heading-nfo" className="events-section-title">Mutual Fund New Fund Offers (NFO)</h3>
              <span className="events-section-desc">Open subscriptions and upcoming fund launches</span>
            </div>
            <div>
              <a
                href="https://www.amfiindia.com/new-fund-offer"
                target="_blank"
                rel="noopener noreferrer"
                className="portfolio-btn btn-sm portfolio-btn-secondary"
              >
                Official AMFI NFO Portal ↗
              </a>
            </div>
          </div>

          {state.activeNfos && state.activeNfos.length > 0 ? (
            <div className="nfo-cards-grid">
              {state.activeNfos.map((nfo, idx) => (
                <div key={nfo.id || `${nfo.name}-${idx}`} className="nfo-item-card">
                  <div className="nfo-card-header">
                    <h4 className="nfo-scheme-name">{nfo.name}</h4>
                    <span className={`portfolio-badge ${nfo.state === 'OPEN' ? 'badge-open' : nfo.state === 'UPCOMING' ? 'badge-upcoming' : 'badge-tentative'}`}>
                      {nfo.stateLabel}
                    </span>
                  </div>

                  <div className="nfo-dates-row font-mono">
                    <span>
                      {nfo.closeDate || nfo.endDate
                        ? `${nfo.openDate || nfo.startDate} — ${nfo.closeDate || nfo.endDate}`
                        : `Launch: ${nfo.openDate || nfo.startDate} · Closing date pending`}
                    </span>
                  </div>

                  {nfo.fundHouse && <span className="nfo-amc-tag">{nfo.fundHouse}</span>}
                </div>
              ))}
            </div>
          ) : (
            <div className="events-empty-state">
              <span className="portfolio-badge badge-tentative">Unverified</span>
              <p>No verified current NFO schedule in this feed. Check the official source for open and upcoming offers.</p>
              <a
                href="https://www.amfiindia.com/new-fund-offer"
                target="_blank"
                rel="noopener noreferrer"
                className="portfolio-btn portfolio-btn-secondary btn-sm"
              >
                Check AMFI India New Fund Offers ↗
              </a>
            </div>
          )}

          {/* Historical / Closed Offers Inspection (Custody Preservation) */}
          {state.historicalNfos && state.historicalNfos.length > 0 && (
            <details className="nfo-history-accordion">
              <summary className="nfo-history-summary">
                Past / Closed Offers in Custody ({state.historicalNfos.length})
              </summary>
              <div className="nfo-history-list">
                {state.historicalNfos.map((nfo, idx) => (
                  <div key={nfo.id || `past-${idx}`} className="nfo-history-row font-mono">
                    <span className="nfo-hist-name">{nfo.name}</span>
                    <span className="nfo-hist-dates">{nfo.openDate || nfo.startDate} — {nfo.closeDate || nfo.endDate}</span>
                    <span className="portfolio-badge badge-closed">Closed</span>
                  </div>
                ))}
              </div>
            </details>
          )}
        </section>
      )}

      {/* TAB 3: MARKET & ECONOMIC CALENDAR */}
      {activeTab === 'calendar' && (
        <section className="events-view-section" aria-labelledby="view-heading-cal">
          <div className="events-section-header">
            <div>
              <div className="nw-deck__title-row">
                <h3 id="view-heading-cal" className="events-section-title">Market &amp; Economic Calendar</h3>
                <ObservationCadenceBadge cadence={CADENCE_TYPES.EOD} compact sourceLabel="Verified & Results" />
              </div>
              <span className="events-section-desc">RBI Monetary Policy Committee meetings, statutory trading holidays, and corporate earnings windows</span>
            </div>
          </div>

          <MultiTierDeck
            title="Results This Week & Market Calendar"
            subtitle="Plenitude Live Quarterly Results → Verified RBI/SEBI Schedule → NSE & BSE Announcements"
            compact
            tiers={[
              {
                id: 'calendar-plenitude-results',
                sourceId: 'plenitude-nse-indices',
                label: 'Plenitude Results This Week',
                shortLabel: 'Live Results',
                publisher: 'Plenitude Connect',
                kind: 'plenitude',
                cadence: CADENCE_TYPES.LIVE,
                exchangeSessionSensitive: true,
                frameHeight: 360,
                frameTitle: 'India Quarterly Corporate Results from Plenitude Connect',
                disclaimer: 'Free live earnings & results feed (requires Live Feeds on)',
                instrument: {
                  type: 'EVENT',
                  instrumentId: 'EVENT:RESULTS',
                  currency: 'INR',
                  displayName: 'Corporate Results Calendar',
                },
                buildUrl: (look) =>
                  getPlenitudeWidgetUrl('results', {}, look, {
                    type: 'EVENT',
                    instrumentId: 'EVENT:RESULTS',
                    currency: 'INR',
                    displayName: 'Corporate Results Calendar',
                  }),
              },
              {
                id: 'calendar-newsapp-events',
                label: 'NewsnWeather Verified Event Schedule',
                shortLabel: 'Confirmed Dates',
                publisher: 'RBI, SEBI & NSE Releases',
                kind: 'custom',
                cadence: CADENCE_TYPES.EOD,
                render: () => (
                  <div className="nw-deck__links-panel">
                    <p className="nw-deck__note">
                      Official policy meetings, SEBI consultation deadlines, and exchange settlements are listed in the timeline below.
                    </p>
                  </div>
                ),
              },
              {
                id: 'calendar-bse-nse-filings',
                label: 'NSE & BSE Corporate Announcements',
                shortLabel: 'NSE / BSE Filings',
                publisher: 'NSE & BSE India',
                kind: 'links',
                cadence: CADENCE_TYPES.LAST_TRADED,
                description: 'Verify board meeting dates and audited financial results on exchange portals.',
                links: [
                  { label: 'NSE Corporate Filings', href: 'https://www.nseindia.com/companies-listing/corporate-filings-announcements' },
                  { label: 'BSE Corporate Announcements', href: 'https://www.bseindia.com/corporates/ann.html' },
                ],
              },
            ]}
          />

          <EventTimeline
            events={state.events}
            activeCategory={state.activeCategory}
            onSelectCategory={cat => actions.setActiveCategory(cat)}
            now={effectiveNow}
          />
        </section>
      )}

      {/* TAB 4: FINANCE NEWS BRIEFING */}
      {activeTab === 'news' && (
        <section className="events-view-section" aria-labelledby="view-heading-news">
          <div className="events-section-header">
            <div>
              <h3 id="view-heading-news" className="events-section-title">Finance &amp; Business News Briefing</h3>
              <span className="events-section-desc">Curated business, market, and policy headlines adapted from NewsnWeather editorial coverage</span>
            </div>
          </div>

          {state.newsError && (
            <div className="portfolio-alert portfolio-alert-warning" role="alert">
              {state.newsError}
            </div>
          )}

          {state.newsStories && state.newsStories.length > 0 ? (
            <div className="news-briefing-grid">
              {state.newsStories.map(story => (
                <div key={story.id} className="news-story-card">
                  <div className="news-story-meta">
                    <span className="news-publisher-badge font-mono">{story.publisher}</span>
                    {story.publishedAt && (
                      <span className="news-time-badge text-muted">
                        {story.publishedAt.slice(0, 10)}
                      </span>
                    )}
                  </div>
                  <h4 className="news-story-title">
                    <a
                      href={story.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="news-story-link"
                    >
                      {story.title} ↗
                    </a>
                  </h4>
                  {story.summary && <p className="news-story-snippet">{story.summary}</p>}
                </div>
              ))}
            </div>
          ) : (
            <EconomyNews />
          )}

          {state.newsReceipt && (
            <div className="news-provenance-footer font-mono">
              <span>Source: {state.newsReceipt.sourceId} ({state.newsReceipt.accessMode}) · Status: {state.newsReceipt.state}</span>
            </div>
          )}
        </section>
      )}

      {/* Official Footnotes & Regulatory Links */}
      <section className="events-footer-links">
        <h4 className="footer-links-title">Official Primary Market Verification Portals</h4>
        <div className="footer-links-grid">
          <a href="https://www.nseindia.com/" target="_blank" rel="noopener noreferrer" className="macro-ext-link">
            NSE India ↗
          </a>
          <a href="https://www.bseindia.com/" target="_blank" rel="noopener noreferrer" className="macro-ext-link">
            BSE India ↗
          </a>
          <a href="https://www.sebi.gov.in/" target="_blank" rel="noopener noreferrer" className="macro-ext-link">
            SEBI Regulatory Portal ↗
          </a>
          <a href="https://www.amfiindia.com/" target="_blank" rel="noopener noreferrer" className="macro-ext-link">
            AMFI India ↗
          </a>
          <a href="https://www.rbi.org.in/" target="_blank" rel="noopener noreferrer" className="macro-ext-link">
            Reserve Bank of India ↗
          </a>
        </div>
      </section>
    </div>
  );
}
