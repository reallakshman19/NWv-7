import {portfolioPositionKey,positionKeyLabel,tradesForPosition} from './listingIdentity.js';
import {lookupLocalSourceMark,markSourceIsVerified} from './localSourceMark.js';
import {useVerifiedPortfolioMarks} from './useVerifiedPortfolioMarks.js';
import {legacyMarkReview} from './legacyMarkReview.js';
/**
 * NewsnWeather Market Desk R2.1 - WP-04 Portfolio Panel Workspace
 * Full portfolio management workspace featuring:
 * - Deterministic transaction ledger
 * - FIFO accounting and oversell validation before posting
 * - Manual price mark valuation
 * - Cash-flow XIRR calculation with 365.25 annualization
 * - Full JSON backup & CSV ledger export/import with formula injection protection
 */

import React, { useState, useMemo } from 'react';
import { usePortfolioStore } from './portfolioStore.js';
import { finishMarketWrite } from '../../contracts/localRecordReconciliation.js';
import { describePortfolioValuation, POSITION_MARK_LABELS } from './portfolioValuation.js';
import { usePortfolioMarketDay } from './usePortfolioMarketDay.js';
import { buildPortfolioCashFlows } from './portfolioCashFlows.js';
import { computePortfolioXirr } from './portfolioXirrAdapter.js';
import { TransactionModal } from './TransactionModal.jsx';
import { PriceMarkModal } from './PriceMarkModal.jsx';
import { ObservationCadenceBadge } from '../../components/ObservationCadenceBadge.jsx';
import { CADENCE_TYPES } from '../../services/fallbackChain.js';
import '../../components/marketBento.css';
import { PortfolioImportModal } from './PortfolioImportModal.jsx';
import { CashFlowPlan } from './CashFlowPlan.jsx';
import { UnifiedAccountBackup } from './UnifiedAccountBackup.jsx';
import { PortfolioEventPanel } from './PortfolioEventPanel.jsx';
import { PortfolioResearchPanel,NavMarkPreview } from './PortfolioResearchPanel.jsx';
import { qualifiedNavMark } from './portfolioResearch.js';
import { PortfolioDatedView } from './PortfolioDatedView.jsx';
import { useFundStore } from '../funds/fundStore.js';
import {
  isDemoSamplePortfolio,
  DEMO_PORTFOLIO_NAME,
  DEMO_INSTRUMENT_LABELS,
  buildDemoSamplePortfolioPayload,
  summarizePortfolioByAssetClass
} from './demoSamplePortfolio.js';
import './portfolio.css';

export function PortfolioPanel({ initialKey = null, onNavigateWorkspace = null }) {
  const { state, actions } = usePortfolioStore();
  const owned=task=>actions.runOwnedMutation(task);
  const ledgerWrite=(id, task)=>actions.runOwnedMutation(task,[id]);
  const { state: fundState, actions: fundActions } = useFundStore();

  const [accountView,setAccountView]=useState(false);
  const [activeTab, setActiveTab] = useState('HOLDINGS');
  const [assetFilter, setAssetFilter] = useState('ALL');
  const [planOpened, setPlanOpened] = useState(false);
  const [filterSymbol, setFilterSymbol] = useState('');
  const [filterType, setFilterType] = useState('ALL');
  const [demoNotice, setDemoNotice] = useState(null);
  const [syncBusy, setSyncBusy] = useState(false);
  const [navPreview,setNavPreview]=useState(null);

  // Modals state
  const [isTxModalOpen, setIsTxModalOpen] = useState(() => Boolean(initialKey));
  const [editingTx, setEditingTx] = useState(() => initialKey ? { instrumentKey: initialKey } : null);
  const [isMarkModalOpen, setIsMarkModalOpen] = useState(false);
  const [activeMarkKey, setActiveMarkKey] = useState(null);
  const [markAtOpen,setMarkAtOpen]=useState(null);
  const [deleteAtOpen,setDeleteAtOpen]=useState(null);
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);
  const [isNewPortfolioOpen, setIsNewPortfolioOpen] = useState(false);
  const [newPortfolioName, setNewPortfolioName] = useState('');
  const [deleteConfirmTxId, setDeleteConfirmTxId] = useState(null);

  // Sync initialKey prop changes during render without cascading useEffect
  const [prevInitialKey, setPrevInitialKey] = useState(initialKey);
  if (initialKey && initialKey !== prevInitialKey) {
    setPrevInitialKey(initialKey);
    setEditingTx({ instrumentKey: initialKey });
    setIsTxModalOpen(true);
  }

  const activePortfolio = useMemo(() => {
    return state.portfolios.find(p => p.id === state.activePortfolioId) || state.portfolios[0];
  }, [state.portfolios, state.activePortfolioId]);

  const marketDay = usePortfolioMarketDay();
  const verifiedMarks=useVerifiedPortfolioMarks(activePortfolio);

  // Replay active portfolio and resolve dated valuation separately.
  const replayed = useMemo(() => {
    return describePortfolioValuation(
      activePortfolio?.transactions || [],
      verifiedMarks,
      marketDay
    );
  }, [activePortfolio, marketDay, verifiedMarks]);

  // Compute XIRR
  const xirrResult = useMemo(() => {
    if (replayed.futureTrade) return { ok: false, message: replayed.note };
    const cfOutcome = buildPortfolioCashFlows(
      activePortfolio?.transactions || [],
      replayed.usableMarks
    );

    if (!cfOutcome.ok) {
      return { ok: false, message: cfOutcome.message, errorCode: cfOutcome.errorCode };
    }

    return { ...computePortfolioXirr(cfOutcome.cashFlows), terminalDate: cfOutcome.terminalDate };
  }, [activePortfolio, replayed]);

  // Helper formatting
  const formatCurrency = (val, prefix = '₹') => {
    if (val === null || val === undefined) return 'Unavailable';
    const num = Number(val);
    const sign = num < 0 ? '-' : '';
    return `${sign}${prefix}${Math.abs(num).toLocaleString('en-IN', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    })}`;
  };

  const handleSaveTx = (txPayload) => {
    if (editingTx && editingTx.id) {
      return ledgerWrite(activePortfolio.id,()=>actions.updateTransaction(activePortfolio.id, editingTx.id, txPayload, editingTx));
    } else {
      return ledgerWrite(activePortfolio.id,()=>actions.addTransaction(activePortfolio.id, txPayload));
    }
  };

  const handleDeleteTx = (txId) => {
    finishMarketWrite(ledgerWrite(activePortfolio.id,()=>actions.deleteTransaction(activePortfolio.id, txId, deleteAtOpen)),res=>{if(res.ok)setDeleteConfirmTxId(null);else setDemoNotice({ok:false,message:res.error||'Could not delete transaction.'});});
  };

  const handleSaveMark = (key, price, asOfDate,localSource=null) => {
    if(!localSource)return owned(()=>actions.setManualPriceMark(activePortfolio.id,key,price,asOfDate,markAtOpen));
    return lookupLocalSourceMark(activePortfolio.transactions,key,asOfDate,localSource.kind).then(actual=>{
      if(JSON.stringify(actual)!==JSON.stringify(localSource)||actual.price!==price)return {ok:false,error:'Source observation changed; reload and review before saving'};
      return owned(()=>actions.setManualPriceMark(activePortfolio.id,key,price,asOfDate,markAtOpen,null,actual));
    }).catch(error=>({ok:false,error:error.message}));
  };

  const handleDeleteMark = (key) => {
    return owned(()=>actions.deleteManualPriceMark(activePortfolio.id, key,markAtOpen));
  };

  const handleCreatePortfolio = (e) => {
    e.preventDefault();
    if (!newPortfolioName.trim()) return;
    finishMarketWrite(owned(()=>actions.createPortfolio(newPortfolioName.trim())),res=>{
      if(res.ok){setNewPortfolioName('');setIsNewPortfolioOpen(false);}
    });
  };

  const handleExportJson = () => {
    const jsonStr = actions.exportJson(activePortfolio.id);
    if (!jsonStr) return;
    const blob = new Blob([jsonStr], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${activePortfolio.name.toLowerCase().replace(/\s+/g, '_')}_backup.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportCsv = () => {
    const csvStr = actions.exportCsv(activePortfolio.id);
    const blob = new Blob([csvStr], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${activePortfolio.name.toLowerCase().replace(/\s+/g, '_')}_transactions.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const assetSummary = useMemo(
    () => summarizePortfolioByAssetClass(replayed.positions || []),
    [replayed.positions]
  );

  const handleLoadDemoSample = () => {
    setDemoNotice(null);
    const existingDemo = state.portfolios.find(isDemoSamplePortfolio);

    if (existingDemo) {
      finishMarketWrite(owned(()=>actions.switchPortfolio(existingDemo.id)),res=>setDemoNotice({ok:res.ok,message:res.ok?'Opened the existing demo. Its transactions and marks were not changed.':res.error||'Could not open demo.'}));
      return;
    }

    const payload = buildDemoSamplePortfolioPayload(marketDay);
    finishMarketWrite(owned(()=>actions.importJson(JSON.stringify(payload), 'NEW_PORTFOLIO')),res=>{
    if (res.ok) {
      setDemoNotice({
        ok: true,
        message: `Loaded "${DEMO_PORTFOLIO_NAME}" (3 active equities, 1 closed equity, 2 AMFI mutual funds with fractional units).`,
      });
    } else {
      setDemoNotice({
        ok: false,
        message: (res.errors || ['Could not add demo portfolio']).join('; '),
      });
    }
    });
  };

  const handleSyncFundNavs = async () => {
    if (syncBusy) return;
    const activeFunds = (replayed.positions || []).filter(
      (p) => (p.assetType === 'FUND' || p.exchange === 'FUND') && p.currentQty > 0
    );
    if (activeFunds.length === 0) return;

    setSyncBusy(true);
    setDemoNotice(null);
    const rows=[];
    try {
      for(const pos of activeFunds){
        const previous=activePortfolio.manualPriceMarks?.[pos.positionKey]??null;
        const latestTrade=tradesForPosition(activePortfolio.transactions||[],pos.positionKey).map(t=>t.date).sort().at(-1);
        try{
          const obs=await fundActions.fetchSchemeNav(pos.symbol,{force:true});
          rows.push(qualifiedNavMark(pos,obs,previous,marketDay,latestTrade));
        }catch(error){rows.push({key:pos.positionKey,previous,ok:false,reason:error.message+' — mark unchanged'});}
      }
      setNavPreview({portfolioId:activePortfolio.id,rows});
    } finally {setSyncBusy(false);}

  };
  const applyNavPreview=async()=>{
    if(!navPreview||navPreview.portfolioId!==activePortfolio.id)return;
    setSyncBusy(true);let applied=0,failed=[];
    try{
      for(const row of navPreview.rows.filter(r=>r.ok)){
        const latestTrade=tradesForPosition(activePortfolio.transactions,row.key).map(t=>t.date).sort().at(-1);
        if(latestTrade&&row.date<latestTrade){failed.push(row.key);continue;}
        const saved=await owned(()=>actions.setManualPriceMark(navPreview.portfolioId,row.key,row.price,row.date,row.previous,row.receipt));
        if(saved?.ok)applied++;else failed.push(row.key);
      }
      setDemoNotice({ok:applied>0,message:applied+' dated NAV mark(s) applied.'+(failed.length?' Not changed: '+failed.join(', '):'')});
      setNavPreview(null);
    }finally{setSyncBusy(false);}
  };


  const formatUnits = (qty, isFund) => {
    const num = Number(qty || 0);
    if (!isFund) return String(num);
    return num.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 4 });
  };

  const filteredPositions = useMemo(() => {
    const list = replayed.positions || [];
    if (assetFilter === 'ALL') return list;
    return list.filter((p) => {
      const isFund = p.assetType === 'FUND' || p.exchange === 'FUND';
      return assetFilter === 'FUND' ? isFund : !isFund;
    });
  }, [replayed.positions, assetFilter]);

  // Filter transactions for ledger table
  const filteredTransactions = useMemo(() => {
    return (replayed.sortedTransactions || []).filter(tx => {
      if (filterType !== 'ALL' && tx.type !== filterType) return false;
      if (filterSymbol.trim()) {
        const query = filterSymbol.trim().toUpperCase();
        if (!tx.symbol.includes(query) && !tx.instrumentKey.includes(query)) return false;
      }
      return true;
    });
  }, [replayed.sortedTransactions, filterType, filterSymbol]);

  return (
    <div className="portfolio-workspace">
      {/* Top Header & Actions Bar */}
      <div className="portfolio-header">
        <div className="portfolio-title-group">
          <div className="portfolio-portfolio-picker">
            <label htmlFor="portfolio-select" className="sr-only">Select Portfolio</label>
            <select
              id="portfolio-select"
              className="portfolio-select-dropdown"
              value={activePortfolio.id}
              onChange={(e) => {const id=e.target.value;owned(()=>actions.switchPortfolio(id));}}
            >
              {state.portfolios.map(p => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
            <button
              type="button"
              className="portfolio-btn portfolio-btn-secondary btn-sm"
              onClick={() => setIsNewPortfolioOpen(true)}
              title="Create another portfolio"
            >
              + New
            </button>
          </div>
          <span className="portfolio-updated-meta">
            Last modified: {new Date(activePortfolio.updatedAt || activePortfolio.createdAt).toLocaleString()}
          </span>
        </div>

        <div className="portfolio-header-actions">
          <button
            type="button"
            className="portfolio-btn portfolio-btn-secondary"
            onClick={handleLoadDemoSample}
            title="Create or open a validated sample portfolio with NSE/BSE stocks and AMFI mutual funds"
          >
            Open Demo Portfolio
          </button>

          {assetSummary.funds.activeCount > 0 && (
            <button
              type="button"
              className="portfolio-btn portfolio-btn-secondary"
              disabled={syncBusy}
              onClick={handleSyncFundNavs}
              title="Review reported MFapi NAVs before applying dated price marks"
            >
              {syncBusy ? 'Checking MF NAVs…' : 'Review MF NAVs'}
            </button>
          )}

          <button
            type="button"
            className="portfolio-btn portfolio-btn-secondary"
            onClick={() => setIsImportModalOpen(true)}
          >
            Import File
          </button>

          <div className="portfolio-dropdown-wrap">
            <button
              type="button"
              className="portfolio-btn portfolio-btn-secondary"
              onClick={handleExportJson}
              title="Export full JSON backup including marks"
            >
              Backup JSON
            </button>
            <button
              type="button"
              className="portfolio-btn portfolio-btn-secondary"
              onClick={handleExportCsv}
              title="Export transactions CSV"
            >
              Export CSV
            </button>
          </div>

          <button
            type="button"
            className="portfolio-btn portfolio-btn-primary"
            onClick={() => {
              setEditingTx(null);
              setIsTxModalOpen(true);
            }}
          >
            + Add Transaction
          </button>
        </div>
      </div>

      {/* New Portfolio Inline Dialog */}
      {isNewPortfolioOpen && (
        <div className="portfolio-inline-form-card">
          <form onSubmit={handleCreatePortfolio} className="portfolio-inline-form">
            <label htmlFor="new-portfolio-name" className="portfolio-form-label">
              Portfolio Name:
            </label>
            <input
              id="new-portfolio-name"
              type="text"
              className="portfolio-input"
              placeholder="e.g. Retirement Core, High-Growth SIP"
              value={newPortfolioName}
              onChange={(e) => setNewPortfolioName(e.target.value)}
              autoFocus
              required
            />
            <button type="submit" className="portfolio-btn portfolio-btn-primary btn-sm">
              Create
            </button>
            <button
              type="button"
              className="portfolio-btn portfolio-btn-secondary btn-sm"
              onClick={() => setIsNewPortfolioOpen(false)}
            >
              Cancel
            </button>
          </form>
        </div>
      )}

      {/* Mandatory Analytical & IT Act Disclaimer */}
      <div className="portfolio-disclaimer-banner" role="note">
        <strong>Analytical P&L Notice:</strong> Values use first-in, first-out (FIFO) cost basis for portfolio tracking.
        This does <em>not</em> constitute tax-calculated capital gains (the Indian Income Tax Act Sec 45(2A) requires FIFO accounting for capital gains reporting).
        Prices are entered via dated manual or exact local report marks. Exact listings use separate marks and lots; older code-only marks are retained but do not price a qualified holding. Re-enter the exact listing mark if needed.
      </div>

      {/* Storage warning if any */}
      {(state.storageWarning||actions.recoveryRecords().length>0) && (
        <div className="portfolio-alert portfolio-alert-warning" role="alert">
          {state.storageWarning||'Local portfolio recovery copies are available. Review before importing.'}
          {actions.recoveryRecords().map((record,index)=><button key={record.key} type="button" onClick={()=>{
            const blob=new Blob([record.raw],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='portfolio-recovery-'+(index+1)+'.json';a.click();URL.revokeObjectURL(url);
          }}>Download recovery copy {index+1}</button>)}
        </div>
      )}

      {isDemoSamplePortfolio(activePortfolio) && (
        <p className="portfolio-alert portfolio-alert-info">Demo portfolio: sample transactions and synthetic marks, not market quotes.</p>
      )}
      {demoNotice && (
        <div
          className={`portfolio-alert ${demoNotice.ok ? 'portfolio-alert-info' : 'portfolio-alert-warning'}`}
          role="status"
        >
          {demoNotice.message}
        </div>
      )}

      {activeTab==='HOLDINGS'&&<div className="market-data-controls"><label>Holdings accounting view<select aria-label="Holdings accounting view" value={accountView?'ACCOUNT':'TRADE'} onChange={e=>setAccountView(e.target.value==='ACCOUNT')}><option value="TRADE">Trade ledger only (excludes account events)</option><option value="ACCOUNT">Account including cash and share events</option></select></label></div>}
      {activeTab==='HOLDINGS'&&activePortfolio&&<UnifiedAccountBackup portfolio={activePortfolio}/>}
      {replayed.hasUnknownFees&&<p role="status">Unknown transaction fees: net cost, P&amp;L and XIRR unavailable until reconciled.</p>}
      {/* Fail-Closed Oversell Alert Banner */}
      {(!accountView||activeTab!=='HOLDINGS')&&replayed.hasInvalidLedger && (
        <div className="portfolio-alert portfolio-alert-error" role="alert">
          <strong>Accounting Replay Suspended (invalid ledger):</strong>
          <p>
            Review duplicate IDs, contradictory listing identities or oversold positions in the ledger.
            Portfolio valuation, unrealized P&L, and XIRR are unavailable until the invalid transactions are corrected.
          </p>
          <div className="portfolio-invalid-list">
            {replayed.positions
              .filter(p => p.status === 'INVALID_LEDGER')
              .map(p => (
                <div key={p.positionKey} className="portfolio-invalid-item">
                  <span><strong>{positionKeyLabel(p.positionKey)}:</strong> {p.invalidReason||'Invalid ledger'}</span>
                  <button
                    type="button"
                    className="portfolio-btn portfolio-btn-outline btn-xs"
                    onClick={() => {
                      setActiveTab('TRANSACTIONS');
                      setFilterSymbol(p.symbol);
                    }}
                  >
                    Inspect Ledger for {p.symbol}
                  </button>
                </div>
              ))}
          </div>
        </div>
      )}

      {/* High-Level Financial Metrics Grid */}
      {activeTab !== 'PLAN' && (!accountView||activeTab!=='HOLDINGS') && <div className="portfolio-metrics-grid">
        <div className="portfolio-metric-card">
          <span className="metric-title" title="Sum of cost basis across remaining open shares">
            Remaining Cost Basis
          </span>
          <span className="metric-value">
            {formatCurrency(replayed.totalRemainingCostBasis)}
          </span>
          <span className="metric-subtext">FIFO remaining basis</span>
        </div>

        <div className="portfolio-metric-card">
          <span className="metric-title">Current Portfolio Value</span>
          <span className={`metric-value ${replayed.totalCurrentValue === null ? 'unavailable' : ''}`}>
            {formatCurrency(replayed.totalCurrentValue)}
          </span>
          <span className="metric-subtext">{replayed.note}</span>
          {replayed.historicalValue !== null && <span className="metric-subtext">
            Historical value as of <time dateTime={replayed.date}>{replayed.date}</time>: {formatCurrency(replayed.historicalValue)}
          </span>}
        </div>

        <div className="portfolio-metric-card">
          <span className="metric-title">Unrealized P&L</span>
          <span className={`metric-value ${replayed.totalUnrealizedPnL === null ? 'unavailable' : (replayed.totalUnrealizedPnL >= 0 ? 'profit' : 'loss')}`}>
            {replayed.totalUnrealizedPnL !== null ? (
              `${replayed.totalUnrealizedPnL >= 0 ? '+' : ''}${formatCurrency(replayed.totalUnrealizedPnL)} (${replayed.totalUnrealizedPnLPercent > 0 ? '+' : ''}${replayed.totalUnrealizedPnLPercent}%)`
            ) : 'Unavailable'}
          </span>
          <span className="metric-subtext">Dated value vs remaining basis</span>
        </div>

        <div className="portfolio-metric-card">
          <span className="metric-title">Realized P&L</span>
          <span className={`metric-value ${replayed.totalRealizedPnL >= 0 ? 'profit' : 'loss'}`}>
            {replayed.totalRealizedPnL!=null && replayed.totalRealizedPnL >= 0 ? '+' : ''}{formatCurrency(replayed.totalRealizedPnL)}
          </span>
          <span className="metric-subtext">Total net of transaction fees</span>
        </div>

        <div className="portfolio-metric-card">
          <span className="metric-title" title="Money-weighted annualized return using 365.25 day calendar convention">
            Portfolio XIRR
          </span>
          <span className={`metric-value ${xirrResult.ok ? (xirrResult.annualizedPercent >= 0 ? 'profit' : 'loss') : 'unavailable'}`}>
            {xirrResult.ok ? `${xirrResult.annualizedPercent > 0 ? '+' : ''}${xirrResult.annualizedPercent}%` : 'Unavailable'}
          </span>
          <span className="metric-subtext">
            {xirrResult.ok ? xirrResult.terminalDate ? 'Annualized return through ' + xirrResult.terminalDate
              : 'Annualized return on closed positions' : (xirrResult.message || 'Complete marks required')}
          </span>
        </div>

        <div className="portfolio-metric-card">
          <span className="metric-title">Total Fees Paid</span>
          <span className="metric-value">
            {formatCurrency(replayed.totalFeesPaid)}
          </span>
          <span className="metric-subtext">STT, brokerage, stamp duty</span>
        </div>
      </div>}

      {navPreview?.portfolioId===activePortfolio.id&&<NavMarkPreview preview={navPreview} busy={syncBusy} onApply={applyNavPreview} onCancel={()=>setNavPreview(null)} formatCurrency={formatCurrency}/>}
      {activeTab==='HOLDINGS'&&!accountView&&activePortfolio.transactions?.length>0&&<PortfolioResearchPanel valuation={replayed} transactions={activePortfolio.transactions} asOf={marketDay} formatCurrency={formatCurrency}/>}
      {activeTab==='HOLDINGS'&&activePortfolio&&<PortfolioEventPanel key={state.archiveGeneration??'local'} expanded={accountView} onMark={key=>{setActiveMarkKey(key);setMarkAtOpen(activePortfolio.manualPriceMarks?.[key]||null);setIsMarkModalOpen(true);}} portfolio={activePortfolio} marks={verifiedMarks} asOf={marketDay} formatCurrency={formatCurrency}/>}
      {/* Stocks vs Mutual Funds Asset Breakdown */}
      {activeTab !== 'PLAN' && (!accountView||activeTab!=='HOLDINGS') && replayed.positions.length > 0 && (
        <div className="portfolio-allocation-strip" aria-label="Asset class breakdown">
          <div className="portfolio-allocation-card">
            <div className="portfolio-allocation-head">
              <strong>Stocks (NSE / BSE)</strong>
              <span className="portfolio-asset-pill portfolio-asset-pill--equity">
                {assetSummary.stocks.activeCount} Active
                {assetSummary.stocks.closedCount > 0 ? ` · ${assetSummary.stocks.closedCount} Closed` : ''}
              </span>
            </div>
            <div className="portfolio-allocation-stats">
              <span>Basis: {formatCurrency(assetSummary.stocks.costBasis)}</span>
              <span>
                Value:{' '}
                {assetSummary.stocks.currentValue !== null
                  ? formatCurrency(assetSummary.stocks.currentValue)
                  : 'Marks needed'}
              </span>
              {assetSummary.stocks.realizedPnL !== 0 && (
                <span>
                  Realized: {assetSummary.stocks.realizedPnL!=null&&assetSummary.stocks.realizedPnL >= 0 ? '+' : ''}
                  {formatCurrency(assetSummary.stocks.realizedPnL)}
                </span>
              )}
            </div>
          </div>

          <div className="portfolio-allocation-card">
            <div className="portfolio-allocation-head">
              <strong>Mutual Funds (AMFI)</strong>
              <span className="portfolio-asset-pill portfolio-asset-pill--fund">
                {assetSummary.funds.activeCount} Active
                {assetSummary.funds.closedCount > 0 ? ` · ${assetSummary.funds.closedCount} Closed` : ''}
              </span>
            </div>
            <div className="portfolio-allocation-stats">
              <span>Basis: {formatCurrency(assetSummary.funds.costBasis)}</span>
              <span>
                Value:{' '}
                {assetSummary.funds.currentValue !== null
                  ? formatCurrency(assetSummary.funds.currentValue)
                  : 'Marks needed'}
              </span>
              {assetSummary.funds.realizedPnL !== 0 && (
                <span>
                  Realized: {assetSummary.funds.realizedPnL!=null&&assetSummary.funds.realizedPnL >= 0 ? '+' : ''}
                  {formatCurrency(assetSummary.funds.realizedPnL)}
                </span>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Tabs Bar */}
      <div className="portfolio-tabs-bar">
        <button
          type="button"
          className={`portfolio-tab-btn ${activeTab === 'HOLDINGS' ? 'active' : ''}`}
          aria-pressed={activeTab === 'HOLDINGS'}
          onClick={() => setActiveTab('HOLDINGS')}
        >
          Holdings {accountView?'':'('+replayed.activeHoldingsCount+')'}
        </button>
        <button
          type="button"
          className={`portfolio-tab-btn ${activeTab === 'TRANSACTIONS' ? 'active' : ''}`}
          aria-pressed={activeTab === 'TRANSACTIONS'}
          onClick={() => setActiveTab('TRANSACTIONS')}
        >
          Transaction Ledger ({replayed.transactionsCount})
        </button>
        <button
          type="button"
          className={`portfolio-tab-btn ${activeTab === 'PLAN' ? 'active' : ''}`}
          aria-pressed={activeTab === 'PLAN'}
          onClick={() => { setPlanOpened(true); setActiveTab('PLAN'); }}
        >
          Cash Flow Plan
        </button>
      </div>

      {planOpened && <div hidden={activeTab !== 'PLAN'}><CashFlowPlan /></div>}

      {/* Tab 1: Holdings View */}
      {activeTab === 'HOLDINGS' && !accountView && (
        <div className="portfolio-tab-content">
          {activePortfolio?.transactions?.length > 0 && <PortfolioDatedView key={activePortfolio.id} portfolio={activePortfolio} today={marketDay} />}
          {replayed.positions.length === 0 ? (
            <div className="portfolio-empty-state">
              <h4>No holdings yet</h4>
              <p>Record your first BUY transaction (stock or mutual fund) or load the demo sample portfolio.</p>
              <div className="portfolio-empty-actions">
                <button
                  type="button"
                  className="portfolio-btn portfolio-btn-primary"
                  onClick={() => {
                    setEditingTx(null);
                    setIsTxModalOpen(true);
                  }}
                >
                  + Record Transaction
                </button>
                <button
                  type="button"
                  className="portfolio-btn portfolio-btn-secondary"
                  onClick={handleLoadDemoSample}
                >
                  Load Demo Sample (Stocks &amp; MF)
                </button>
              </div>
            </div>
          ) : (
            <>
              <div className="portfolio-filter-pills" role="group" aria-label="Filter holdings by asset type">
                <button
                  type="button"
                  className={`portfolio-btn btn-xs ${assetFilter === 'ALL' ? 'portfolio-btn-primary' : 'portfolio-btn-secondary'}`}
                  aria-pressed={assetFilter === 'ALL'}
                  onClick={() => setAssetFilter('ALL')}
                >
                  All ({replayed.positions.length})
                </button>
                <button
                  type="button"
                  className={`portfolio-btn btn-xs ${assetFilter === 'EQUITY' ? 'portfolio-btn-primary' : 'portfolio-btn-secondary'}`}
                  aria-pressed={assetFilter === 'EQUITY'}
                  onClick={() => setAssetFilter('EQUITY')}
                >
                  Stocks ({assetSummary.stocks.activeCount + assetSummary.stocks.closedCount})
                </button>
                <button
                  type="button"
                  className={`portfolio-btn btn-xs ${assetFilter === 'FUND' ? 'portfolio-btn-primary' : 'portfolio-btn-secondary'}`}
                  aria-pressed={assetFilter === 'FUND'}
                  onClick={() => setAssetFilter('FUND')}
                >
                  Mutual Funds ({assetSummary.funds.activeCount + assetSummary.funds.closedCount})
                </button>
              </div>
              <div className="portfolio-table-container">
              <table className="portfolio-table" aria-label="Holdings table">
                <thead>
                  <tr>
                    <th>Instrument</th>
                    <th className="num">Qty / Units</th>
                    <th className="num">Avg Cost</th>
                    <th className="num">Remaining Basis</th>
                    <th className="num">Manual Mark</th>
                    <th className="num">Marked Value</th>
                    <th className="num">Unrealized P&L</th>
                    <th className="num">Realized P&L</th>
                    <th className="actions">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredPositions.map((pos) => {
                    const isClosed = pos.currentQty === 0;
                    const isFund = pos.assetType === 'FUND' || pos.exchange === 'FUND';
                    const displaySubtitle = isFund
                      ? fundState?.navByCode?.[pos.symbol]?.value?.schemeName ||
                        DEMO_INSTRUMENT_LABELS[pos.instrumentKey] ||
                        'AMFI Mutual Fund'
                      : DEMO_INSTRUMENT_LABELS[pos.instrumentKey] || pos.exchange;
                    return (
                      <tr key={pos.positionKey} className={isClosed ? 'row-closed' : ''}>
                        <td>
                          <div className="instrument-cell">
                            <span
                              className={`portfolio-asset-pill ${isFund ? 'portfolio-asset-pill--fund' : 'portfolio-asset-pill--equity'}`}
                            >
                              {isFund ? 'MF' : 'STOCK'}
                            </span>
                            {onNavigateWorkspace ? (
                              <button
                                type="button"
                                className="instrument-key-badge instrument-key-badge--btn"
                                onClick={() =>
                                  onNavigateWorkspace(isFund ? 'funds' : 'equity', { key: pos.instrumentKey })
                                }
                                title={`Open ${pos.instrumentKey} in ${isFund ? 'Mutual Funds' : 'Equity Research'}`}
                              >
                                {positionKeyLabel(pos.positionKey)}
                              </button>
                            ) : (
                              <span className="instrument-key-badge">{positionKeyLabel(pos.positionKey)}</span>
                            )}
                            {isClosed && <span className="closed-badge">Closed</span>}
                          </div>
                          {displaySubtitle && <div className="portfolio-instrument-sub">{displaySubtitle}</div>}
                        </td>
                        <td className="num font-mono">{formatUnits(pos.currentQty, isFund)}</td>
                        <td className="num font-mono">{formatCurrency(pos.averageCost)}</td>
                        <td className="num font-mono">{formatCurrency(pos.remainingCostBasis)}</td>
                        <td className="num">
                          {!isClosed && pos.mark ? (
                            <div className="mark-cell">
                              <span className="font-mono">{formatCurrency(pos.mark.price)}</span>
                              {['DATED', 'HISTORICAL'].includes(pos.markStatus) && (
                                <ObservationCadenceBadge
                                  cadence={
                                    pos.markStatus === 'DATED' && pos.mark?.date === marketDay
                                      ? CADENCE_TYPES.EOD
                                      : CADENCE_TYPES.LAST_TRADED
                                  }
                                  compact
                                />
                              )}
                              {activePortfolio.manualPriceMarks?.[pos.positionKey]?.sourceReceipt&&<small>{markSourceIsVerified(verifiedMarks[pos.positionKey])?'MFapi reported NAV (user applied)':'Restored MFapi receipt · verification unavailable'}</small>}
                              {activePortfolio.manualPriceMarks?.[pos.positionKey]?.localSource&&<small title={activePortfolio.manualPriceMarks[pos.positionKey].localSource.reportDigest}>{markSourceIsVerified(verifiedMarks[pos.positionKey])?'Verified local report mark':'Saved local report receipt · unverified'}</small>}
                              {pos.mark.date && <time className="mark-date" dateTime={pos.mark.date}>{pos.mark.date}</time>}
                              {POSITION_MARK_LABELS[pos.markStatus] && <small>{POSITION_MARK_LABELS[pos.markStatus]}</small>}
                            </div>
                          ) : (
                            <span className="text-muted">{isClosed ? '—' : 'Not marked'}</span>
                          )}
                        </td>
                        <td className="num font-mono">
                          {isClosed ? '₹0.00' : formatCurrency(pos.currentValue)}
                        </td>
                        <td className="num">
                          {pos.unrealizedPnL !== null ? (
                            <span className={`font-mono ${pos.unrealizedPnL >= 0 ? 'profit' : 'loss'}`}>
                              {pos.unrealizedPnL >= 0 ? '+' : ''}{formatCurrency(pos.unrealizedPnL)}
                              <small> ({pos.unrealizedPnLPercent > 0 ? '+' : ''}{pos.unrealizedPnLPercent}%)</small>
                            </span>
                          ) : (
                            <span className="text-muted">—</span>
                          )}
                        </td>
                        <td className="num">
                          <span className={`font-mono ${pos.realizedPnL >= 0 ? 'profit' : 'loss'}`}>
                            {pos.realizedPnL >= 0 ? '+' : ''}{formatCurrency(pos.realizedPnL)}
                          </span>
                        </td>
                        <td className="actions">
                          <div className="action-buttons-wrap">
                            <button
                              type="button"
                              className="portfolio-btn portfolio-btn-secondary btn-xs"
                              onClick={() => {
                                setActiveMarkKey(pos.positionKey);
                                setMarkAtOpen(activePortfolio.manualPriceMarks?.[pos.positionKey]||null);
                                setIsMarkModalOpen(true);
                              }}
                              title="Update manual price mark"
                            >
                              Mark Price
                            </button>
                            <button
                              type="button"
                              className="portfolio-btn portfolio-btn-secondary btn-xs"
                              onClick={() => {
                                setEditingTx({
                                  instrumentKey: pos.instrumentKey,listingIdentity:pos.listingIdentity,
                                  exchange: pos.exchange,
                                  symbol: pos.symbol
                                });
                                setIsTxModalOpen(true);
                              }}
                              title="Add transaction for this instrument"
                            >
                              + Trade
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            </>
          )}
        </div>
      )}

      {/* Tab 2: Transactions Ledger View */}
      {activeTab === 'TRANSACTIONS' && (
        <div className="portfolio-tab-content">
          <div className="portfolio-ledger-toolbar">
            <div className="toolbar-filter-group">
              <input
                type="text"
                className="portfolio-input input-sm uppercase"
                placeholder="Filter by symbol..."
                value={filterSymbol}
                onChange={(e) => setFilterSymbol(e.target.value)}
              />
              <select
                className="portfolio-input input-sm"
                value={filterType}
                onChange={(e) => setFilterType(e.target.value)}
              >
                <option value="ALL">All Types</option>
                <option value="BUY">BUY only</option>
                <option value="SELL">SELL only</option>
              </select>
            </div>
            <span className="toolbar-count">
              Showing {filteredTransactions.length} of {replayed.transactionsCount} transaction(s)
            </span>
          </div>

          {filteredTransactions.length === 0 ? (
            <div className="portfolio-empty-state">
              <p>No transactions match the selected filter.</p>
            </div>
          ) : (
            <div className="portfolio-table-container">
              <table className="portfolio-table" aria-label="Transactions ledger table">
                <thead>
                  <tr>
                    <th>Date (Seq)</th>
                    <th>Type</th>
                    <th>Instrument</th>
                    <th className="num">Qty</th>
                    <th className="num">Price (₹)</th>
                    <th className="num">Fee (₹)</th>
                    <th className="num">Cash Flow</th>
                    <th>Notes</th>
                    <th className="actions">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredTransactions.map((tx) => {
                    const isBuy = tx.type === 'BUY';
                    const flow = tx.fee==null?null:isBuy
                      ? -(tx.quantity * tx.price + tx.fee)
                      : (tx.quantity * tx.price - tx.fee);

                    return (
                      <tr key={tx.id}>
                        <td className="font-mono">
                          {tx.date} <small className="text-muted">({tx.sequenceIndex ?? 0})</small>
                        </td>
                        <td>
                          <span className={`portfolio-badge ${isBuy ? 'badge-buy' : 'badge-sell'}`}>
                            {tx.type}
                          </span>
                        </td>
                        <td>
                          <span className="instrument-key-badge">{positionKeyLabel(portfolioPositionKey(tx))}</span>
                        </td>
                        <td className="num font-mono">{tx.exchange === 'FUND' ? formatUnits(tx.quantity, true) : tx.quantity}</td>
                        <td className="num font-mono">{Number(tx.price).toFixed(2)}</td>
                        <td className="num font-mono">{tx.fee==null?'Unknown':Number(tx.fee).toFixed(2)}</td>
                        <td className={`num font-mono ${flow >= 0 ? 'profit' : 'loss'}`}>
                          {flow!==null && flow >= 0 ? '+' : ''}{formatCurrency(flow)}
                        </td>
                        <td className="notes-cell" title={tx.notes || ''}>
                          {tx.notes ? tx.notes : <span className="text-muted">—</span>}
                        </td>
                        <td className="actions">
                          <div className="action-buttons-wrap">
                            <button
                              type="button"
                              className="portfolio-btn portfolio-btn-secondary btn-xs"
                              onClick={() => {
                                setEditingTx(tx);
                                setIsTxModalOpen(true);
                              }}
                              title="Edit transaction"
                            >
                              Edit
                            </button>
                            {deleteConfirmTxId === tx.id ? (
                              <div className="confirm-delete-group">
                                <button
                                  type="button"
                                  className="portfolio-btn portfolio-btn-danger btn-xs"
                                  onClick={() => handleDeleteTx(tx.id)}
                                >
                                  Confirm
                                </button>
                                <button
                                  type="button"
                                  className="portfolio-btn portfolio-btn-secondary btn-xs"
                                  onClick={() => setDeleteConfirmTxId(null)}
                                >
                                  Cancel
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                className="portfolio-btn portfolio-btn-danger btn-xs"
                                onClick={() => {setDeleteAtOpen(tx);setDeleteConfirmTxId(tx.id);}}
                                title="Delete transaction"
                              >
                                Delete
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Modals */}
      <TransactionModal
        isOpen={isTxModalOpen}
        onClose={() => {
          setIsTxModalOpen(false);
          setEditingTx(null);
        }}
        onSave={handleSaveTx}
        initialData={editingTx}
      />

      <PriceMarkModal
        isOpen={isMarkModalOpen}
        onClose={() => {
          setIsMarkModalOpen(false);
          setActiveMarkKey(null);
        }}
        onSave={handleSaveMark}
        onDelete={handleDeleteMark}
        instrumentKey={activeMarkKey}
        currentMark={markAtOpen}
        currentMarkVerified={markAtOpen===activePortfolio?.manualPriceMarks?.[activeMarkKey]&&markSourceIsVerified(verifiedMarks[activeMarkKey])}
        legacyMark={legacyMarkReview(activeMarkKey,activePortfolio?.manualPriceMarks,marketDay)}
        transactions={activePortfolio?.transactions??[]}
      />

      <PortfolioImportModal
        isOpen={isImportModalOpen}
        onClose={() => setIsImportModalOpen(false)}
        onImportJson={(content, mode) => ledgerWrite(activePortfolio.id,()=>actions.importJson(content, mode))}
        onImportCsv={(content, mode) => ledgerWrite(activePortfolio.id,()=>actions.importCsv(activePortfolio.id, content, mode))}
      />
    </div>
  );
}
