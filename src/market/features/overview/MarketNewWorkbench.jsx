import React from 'react';
import { canonicalFundCode, parseInstrumentKey, parsePortfolioInstrumentKey } from '../../contracts/instrumentIdentity.js';
import MarketDataWorkbench from '../catalog/MarketDataWorkbench.jsx';
import { EquityResearchPanel } from '../equity/EquityResearchPanel.jsx';
import { IpoEventsPanel } from '../events/IpoEventsPanel.jsx';
import { FundsPanel } from '../funds/FundsPanel.jsx';
import { HealthPanel } from '../health/HealthPanel.jsx';
import { LabPanel } from '../lab/LabPanel.jsx';
import { CurrencyMacroPanel } from '../macro/CurrencyMacroPanel.jsx';
import { PortfolioPanel } from '../portfolio/PortfolioPanel.jsx';
import { MarketProviderBoard } from '../providers/MarketProviderBoard.jsx';
import { BSE_CATALOG, getBseTradingViewUrl } from '../providers/bseCoverage.js';
import { FundQuickSearch } from './FundQuickSearch.jsx';
import { CurrencyQuoteBoard } from './MarketOverviewQuotes.jsx';
import '../health/health.css';
import './overview.css';
import '../../../pages/MarketPage.workspaces.css';

const USD_HISTORY_HREF = '#/market-old?' + new URLSearchParams({
  view: 'currency-macro',
  mode: 'workbench',
  key: 'USD/INR',
});

export default function MarketNewWorkbench({ view, detailKey, pair, onNavigate }) {
  const navigateWorkspace = (next, options) => {
    onNavigate(next, next === 'funds' ? { mode: 'workbench', ...options } : options);
  };

  switch (view) {
    case 'equity': {
      const listing = parseInstrumentKey(detailKey);
      if (detailKey && !listing) {
        return <section className="market-board" aria-label="Equity research">
          <h2>Equity research</h2>
          <p role="status">This link does not identify an NSE or BSE listing.</p>
          <button type="button" className="market-board-button" onClick={() => onNavigate('equity')}>Open watchlist</button>
        </section>;
      }
      if (listing?.exchange === 'BSE') {
        const provider = BSE_CATALOG[listing.key];
        const supported = provider?.group === 'equities' && provider.widgetVerified;
        return <section className="market-board" aria-label="BSE equity research">
          <header className="market-board-heading">
            <h2>{listing.key}</h2>
            <button type="button" className="market-board-button" onClick={() => onNavigate('portfolio', { key: listing.key })}>Record a transaction</button>
          </header>
          {supported
            ? <MarketProviderBoard key={listing.key} group="equities" providerSymbol={listing.key} compact />
            : <p role="status">No supported quote display for this BSE listing.</p>}
          <a href={getBseTradingViewUrl(listing.key)} target="_blank" rel="noreferrer">TradingView reference ↗</a>
        </section>;
      }
      return <EquityResearchPanel
        initialKey={listing?.key ?? null}
        onNavigate={navigateWorkspace}
        onOpenHolding={key => onNavigate('portfolio', { key })}
        onFindNews={() => onNavigate('ipo-events', { key: 'news' })}
      />;
    }
    case 'portfolio':
      return <PortfolioPanel initialKey={parsePortfolioInstrumentKey(detailKey)?.key ?? null} onNavigateWorkspace={navigateWorkspace} />;
    case 'funds': {
      const instrument = parsePortfolioInstrumentKey(detailKey);
      const code = instrument?.type === 'FUND' ? instrument.symbol : canonicalFundCode(detailKey);
      return <>
        <FundsPanel initialCode={code} onNavigateWorkspace={navigateWorkspace} />
        <details className="market-board">
          <summary>Quick NAV lookup</summary>
          <FundQuickSearch />
        </details>
      </>;
    }
    case 'currency-macro': {
      const initialPair = (detailKey ?? pair) === 'USD/INR' ? 'USD/INR' : 'OMR/INR';
      return <CurrencyMacroPanel
        key={initialPair}
        initialPair={initialPair}
        onNavigateWorkspace={navigateWorkspace}
        providerQuotes={<CurrencyQuoteBoard />}
        usdHistoryHref={USD_HISTORY_HREF}
      />;
    }
    case 'ipo-events':
      return <IpoEventsPanel onNavigateWorkspace={navigateWorkspace} />;
    case 'catalog':
      return <div className="market-workspace"><MarketDataWorkbench initiallyOpen onNavigate={navigateWorkspace} /></div>;
    case 'lab':
      return <LabPanel />;
    case 'health':
      return <HealthPanel />;
    default:
      return null;
  }
}
