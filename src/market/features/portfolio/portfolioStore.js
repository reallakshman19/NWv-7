import {validLocalSourceMark,hasVerifiedLocalSourceMark} from './localSourceMark.js';
import { validateSourceReceipt } from '../../contracts/sourceReceipt.js';
/**
 * NewsnWeather Market Desk R2.1 - WP-04 Portfolio Store & Persistence
 * Manages portfolio state, transactions ledger, manual price marks,
 * and JSON/CSV import/export with strict formula-injection protection.
 *
 * Conforms to storage key: newsapp.market-portfolio.v1
 * Supports React useSyncExternalStore with stable snapshot caching.
 */

import { useSyncExternalStore } from 'react';
import { DEMO_PORTFOLIO_ID, isDemoSamplePortfolio } from './demoSamplePortfolio.js';
import { reconcilePortfolioRecords, retainMarketConflict, listMarketConflicts, sameRecord, runMarketWrite } from '../../contracts/localRecordReconciliation.js';
import { MARKET_R21_STORAGE_KEYS } from '../../contracts/storagePolicy.js';
import { isInrCurrency, validateTransactionInputs, validateManualPriceMark, replayPortfolio, sortTransactions } from './portfolioAccounting.js';
import { findNewOversell } from './portfolioEvents.js';
import { readEvents } from './portfolioEventStore.js';
import { readWorkspaceRoot, workspaceGeneration } from '../../contracts/marketWorkspaceState.js';

export const PORTFOLIO_STORAGE_KEY = MARKET_R21_STORAGE_KEYS.portfolio; // 'newsapp.market-portfolio.v1'
export const MAX_PORTFOLIOS = 5;

// Formula injection regex: characters that can initiate formulas or command execution in Excel/Calc
const FORMULA_START_REGEX = /^[=+@\t\r|-]/;

/**
 * Creates default initial state structure.
 * @returns {object}
 */
export function createDefaultPortfolioState() {
  const now = new Date().toISOString();
  return {
    version: 1,
    revision: 1,
    lastModified: now,
    activePortfolioId: 'default',
    storageWarning: null,
    portfolios: [
      {
        id: 'default',
        name: 'Primary Portfolio',
        createdAt: now,
        updatedAt: now,
        transactions: [],
        manualPriceMarks: {}
      }
    ]
  };
}

/**
 * Sanitizes CSV cell against formula injection.
 * Escapes quotes and prefixes formula characters with a single quote.
 * @param {string|number} value 
 * @returns {string}
 */
export function sanitizeCsvCell(value) {
  if (value === null || value === undefined) return '""';
  const str = String(value);

  let safeStr = str;
  if (FORMULA_START_REGEX.test(safeStr)) {
    safeStr = "'" + safeStr;
  }

  // Quote if contains commas, quotes, newlines, or leading single quote
  if (/[",\n\r]/.test(safeStr) || safeStr.startsWith("'")) {
    return `"${safeStr.replace(/"/g, '""')}"`;
  }
  return safeStr;
}

/**
 * Unescapes CSV cell value and removes leading formula escape quote if present.
 * @param {string} cell 
 * @returns {string}
 */
export function desanitizeCsvCell(cell) {
  if (cell === null || cell === undefined) return '';
  let str = String(cell).trim();

  // Strip enclosing quotes if present
  if (str.startsWith('"') && str.endsWith('"') && str.length >= 2) {
    str = str.slice(1, -1).replace(/""/g, '"');
  }

  // Strip formula escape quote if present
  if (str.startsWith("'") && FORMULA_START_REGEX.test(str.slice(1))) {
    str = str.slice(1);
  }

  return str.trim();
}

export function prepareImportedPortfolios(incomingPortfolios) {
  const validatedPortfolios = [];
  for (const p of incomingPortfolios) {
    if (!p?.name || typeof p.name !== 'string') {
      return { ok: false, errors: ['Portfolio missing valid name'] };
    }
    if (!isInrCurrency(p.currency)) return { ok: false, errors: ['Portfolio imports support INR only'] };
    const validTxList = [];
    if (Array.isArray(p.transactions)) {
      for (let i = 0; i < p.transactions.length; i++) {
        const res = validateTransactionInputs(p.transactions[i]);
        if (!res.ok) {
          return { ok: false, errors: [`Portfolio "${p.name}" transaction #${i + 1} invalid: ${res.errors.join(', ')}`] };
        }
        if(validTxList.some(t=>t.id===res.sanitized.id))return {ok:false,errors:['Repeated transaction ID in JSON import']};
        validTxList.push(res.sanitized);
      }
    }

    const validatedMarks = {};
    if (p.manualPriceMarks != null) {
      if (typeof p.manualPriceMarks !== 'object' || Array.isArray(p.manualPriceMarks)) {
        return { ok: false, errors: [`Portfolio "${p.name}" manual marks must be an object`] };
      }
      for (const [key, mark] of Object.entries(p.manualPriceMarks)) {
        const res = validateManualPriceMark(key, mark?.price, mark?.asOfDate, mark?.recordedAt);
        if (!res.ok) {
          return { ok: false, errors: [`Portfolio "${p.name}" invalid price mark (${key}): ${res.error}`] };
        }
        const receipt=mark.sourceReceipt;
        if(receipt){
          if(!validateSourceReceipt(receipt).ok||receipt.sourceId!=='mfapi'||receipt.state!=='READY'||receipt.providerAsOf!==mark.asOfDate||!key.startsWith('FUND:')||
            !new RegExp('^/mf/'+key.slice(5)+'(?:/latest)?$').test(new URL(receipt.originalUrl).pathname))return {ok:false,errors:['Invalid reported NAV receipt for '+key]};
          res.sanitized.sourceReceipt=receipt;
          res.sanitized.sourceReceiptRestored=true;
        }
        if(mark.localSource){
          if(validLocalSourceMark(mark.localSource,key,res.sanitized.price,res.sanitized.asOfDate,validTxList))res.sanitized.localSource={...mark.localSource,restoredReceipt:true};
          else return {ok:false,errors:['Invalid local source mark receipt for '+key]};
        }
        validatedMarks[key] = res.sanitized;
      }
    }

    validatedPortfolios.push({
      id: p.id || `p_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      name: p.name,
      ...(isDemoSamplePortfolio(p) ? { purpose: DEMO_PORTFOLIO_ID } : {}),
      createdAt: p.createdAt || new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      transactions: sortTransactions(validTxList),
      manualPriceMarks: validatedMarks
    });
  }

  return { ok: true, portfolios: validatedPortfolios };
}

class PortfolioStore {
  constructor() {
    this.listeners = new Set();
    this.state = null;
    this.cachedSnapshot = null;
    this.init();
  }

  init() {
    this.state = this.loadFromStorage();
    this.pendingRecovery = new Map();
    this.recoverySequence = 0;
    this.cachedSnapshot = Object.freeze({ ...this.state });

    // Listen to cross-tab storage changes
    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function' && !this.storageListener) {
      this.storageListener = (event) => {
        if (event.key === PORTFOLIO_STORAGE_KEY && event.newValue) {
          try {
            const externalState = readWorkspaceRoot(event.newValue);
            if (externalState.revision >= this.state.revision) {
              if(externalState.revision===this.state.revision&&!sameRecord(externalState.portfolios,this.state.portfolios)){
                this.preserveConflict(this.state);
                externalState.storageWarning='Another tab saved a different ledger revision. Your prior ledger is available in recovery.';
              }
              this.state = externalState;
              this.updateSnapshot();
            }
          } catch {
            // Ignore unparseable external changes
          }
        }
      };
      window.addEventListener('storage',this.storageListener);
    }
  }

  loadFromStorage() {
    if (typeof window === 'undefined') {
      return createDefaultPortfolioState();
    }

    try {
      const raw = window.localStorage.getItem(PORTFOLIO_STORAGE_KEY);
      if (!raw) {
        const defaultState = createDefaultPortfolioState();
        const saved = this.saveToStorage(defaultState);
        if (!saved.ok) defaultState.storageWarning = saved.error;
        return defaultState;
      }

      const parsed = readWorkspaceRoot(raw);

      return {
        ...parsed,
        storageWarning: null
      };
    } catch (err) {
      // Preserve corrupt record non-destructively where storage is accessible.
      let preserved=false;
      try {
        const raw = window.localStorage.getItem(PORTFOLIO_STORAGE_KEY);
        if (raw) {
          const corruptBackupKey = `${PORTFOLIO_STORAGE_KEY}.corrupt.${Date.now()}`;
          window.localStorage.setItem(corruptBackupKey, raw);
          preserved=window.localStorage.getItem(corruptBackupKey)===raw;
        }
      } catch {
        // Fall through
      }

      const fallback = createDefaultPortfolioState();
      fallback.storageWarning = `Portfolio storage was unreadable. ${preserved?'A recovery copy was saved.':'Existing data was not overwritten; storage may be unavailable.'} Error: ${err.message}`;
      return fallback;
    }
  }

  runOwnedMutation(task, accountIds = []) {
    const base=this.state;
    const execute = events => {
      this.mutationBase = base;
      this.mutationEvents = events;
      try { return task(); }
      finally { this.mutationBase = null; this.mutationEvents = null; }
    };
    return runMarketWrite(PORTFOLIO_STORAGE_KEY,()=>{
      if(workspaceGeneration()!==(base.archiveGeneration??null))return {ok:false,error:'Workspace was restored in another tab. Review the current account and retry.'};
      if (!accountIds.length || !globalThis.indexedDB) return execute(null);
      return Promise.all([...new Set(accountIds)].map(async id => [id, await readEvents(id)]))
        .then(entries => execute(new Map(entries)), error => ({
          ok: false, error: 'Could not check account events: ' + error.message
        }));
    });
  }

  preserveConflict(state) {
    const raw=JSON.stringify(state);
    let key=null;
    try{key=retainMarketConflict(window.localStorage,PORTFOLIO_STORAGE_KEY,raw);}catch{/* storage denied */}
    // Keep only undurable proposals in session memory, each with independent identity.
    if(!key)this.pendingRecovery.set('session-'+(++this.recoverySequence),raw);
    return key;
  }

  recoveryRecords(){
    let stored=[];
    try{if(typeof window!=='undefined')stored=listMarketConflicts(window.localStorage,PORTFOLIO_STORAGE_KEY);}catch{/* session recovery is still available */}
    return [...stored,...Array.from(this.pendingRecovery,([key,raw])=>({key,raw}))];
  }

  saveToStorage(stateToSave, expectedRaw=undefined) {
    if (typeof window === 'undefined') {
      return { ok: false, error: 'Browser local storage is unavailable; portfolio changes were not saved' };
    }
    try {
      const payload = JSON.stringify({
        version: stateToSave.version,
        revision: stateToSave.revision,
        lastModified: stateToSave.lastModified,
        activePortfolioId: stateToSave.activePortfolioId,
        portfolios: stateToSave.portfolios,
        ...(stateToSave.archiveGeneration?{archiveGeneration:stateToSave.archiveGeneration}:{})
      });
      if(expectedRaw!==undefined && window.localStorage.getItem(PORTFOLIO_STORAGE_KEY)!==expectedRaw)return {ok:false,error:'Another tab changed the portfolio during saving'};
      window.localStorage.setItem(PORTFOLIO_STORAGE_KEY, payload);
      if(window.localStorage.getItem(PORTFOLIO_STORAGE_KEY)!==payload)return {ok:false,error:'Another tab changed the portfolio during saving'};
      return { ok: true };
    } catch (err) {
      return { ok: false, error: `Unable to save portfolio changes: ${err.message}` };
    }
  }

  updateSnapshot() {
    this.cachedSnapshot = Object.freeze({ ...this.state });
    for (const listener of this.listeners) {
      listener();
    }
  }

  // Caller owns the workspace lock and has committed all referenced staging.
  publishRestoredWorkspace(portfolios,activePortfolioId,generation,expectedRaw) {
    const current=readWorkspaceRoot(expectedRaw);
    if(!portfolios.length||portfolios.length>MAX_PORTFOLIOS||!portfolios.some(p=>p.id===activePortfolioId))throw new Error('Invalid restored workspace accounts');
    const next={version:generation?2:1,revision:Math.max(Number(current?.revision)||0,Number(this.state.revision)||0)+1,
      lastModified:new Date().toISOString(),portfolios,activePortfolioId,archiveGeneration:generation??undefined,storageWarning:null};
    const result=this.saveToStorage(next,expectedRaw);
    if(!result.ok)throw new Error(result.error);
    this.state=next;this.updateSnapshot();
  }

  mutate(updater) {
    const baseState=this.mutationBase||this.state;
    const nextPortfolios = JSON.parse(JSON.stringify(baseState.portfolios));
    let nextState = {
      ...baseState,
      revision: (baseState.revision || 0) + 1,
      lastModified: new Date().toISOString(),
      portfolios: nextPortfolios,
      storageWarning: null
    };

    updater(nextState);
    // Commit only after a durable browser write. A failed write must not
    // look like success or silently replace the last persisted ledger.
    let expectedRaw;
    let persistedState = baseState;
    try{
      expectedRaw=window.localStorage.getItem(PORTFOLIO_STORAGE_KEY);
      if(expectedRaw!==null){
        const remote=readWorkspaceRoot(expectedRaw);
        if((remote.archiveGeneration??null)!==(baseState.archiveGeneration??null))throw new Error('Workspace was restored in another tab');
        persistedState = remote;
        const base=baseState;
        if(!sameRecord(remote.portfolios,base.portfolios)||remote.revision!==base.revision||remote.activePortfolioId!==base.activePortfolioId){
          nextState=reconcilePortfolioRecords(base,nextState,remote,MAX_PORTFOLIOS);
          nextState.portfolios=nextState.portfolios.map(p=>({...p,transactions:sortTransactions(p.transactions)}));
        }
      }
    }catch(error){
      const recovered=this.preserveConflict(nextState);
      const message='Portfolio edit retained '+(recovered?'in local recovery':'for this session')+': '+error.message;
      this.state={...this.state,storageWarning:message};
      this.updateSnapshot();
      return {ok:false,error:message};
    }
    const priorById = new Map(persistedState.portfolios.map(p => [p.id, p.transactions]));
    for (const portfolio of nextState.portfolios) {
      const before = priorById.get(portfolio.id) ?? [];
      if (sameRecord(before, portfolio.transactions)) continue;
      const events = this.mutationEvents?.get(portfolio.id) ?? [];
      const problem = findNewOversell(before, portfolio.transactions, events);
      if (problem) return { ok: false, error: problem.message };
    }
    const saved = this.saveToStorage(nextState,expectedRaw);
    if (!saved.ok) {
      const recovery=this.preserveConflict(nextState);
      this.state = { ...this.state, storageWarning: saved.error+(recovery?' · Local recovery copy saved.':' · Proposed changes retained for this session.') };
      this.updateSnapshot();
      return saved;
    }
    this.state = nextState;
    this.updateSnapshot();
    return { ok: true };
  }

  subscribe = (listener) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getSnapshot = () => {
    return this.cachedSnapshot;
  };

  getServerSnapshot = () => {
    return this.cachedSnapshot;
  };

  // Helper getters
  getActivePortfolio() {
    const portfolio = this.state.portfolios.find(p => p.id === this.state.activePortfolioId);
    return portfolio || this.state.portfolios[0];
  }

  getReplayedPortfolio(portfolioId = null) {
    const targetId = portfolioId || this.state.activePortfolioId;
    const portfolio = this.state.portfolios.find(p => p.id === targetId) || this.state.portfolios[0];
    return replayPortfolio(portfolio.transactions || [], portfolio.manualPriceMarks || {});
  }

  // Portfolio Management Actions
  createPortfolio(name) {
    if (this.state.portfolios.length >= MAX_PORTFOLIOS) {
      return { ok: false, error: `Maximum limit of ${MAX_PORTFOLIOS} portfolios reached` };
    }
    const cleanName = (name || '').trim();
    if (!cleanName) {
      return { ok: false, error: 'Portfolio name cannot be empty' };
    }

    const newId = `p_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
    const now = new Date().toISOString();

    const saveResult = this.mutate(state => {
      state.portfolios.push({
        id: newId,
        name: cleanName,
        createdAt: now,
        updatedAt: now,
        transactions: [],
        manualPriceMarks: {}
      });
      state.activePortfolioId = newId;
    });
    if (!saveResult.ok) return { ok: false, error: saveResult.error, errors: [saveResult.error] };

    return { ok: true, portfolioId: newId };
  }

  switchPortfolio(portfolioId) {
    if (!this.state.portfolios.some(p => p.id === portfolioId)) {
      return { ok: false, error: 'Portfolio not found' };
    }
    const saveResult = this.mutate(state => {
      state.activePortfolioId = portfolioId;
    });
    if (!saveResult.ok) return { ok: false, error: saveResult.error, errors: [saveResult.error] };
    return { ok: true };
  }

  renamePortfolio(portfolioId, newName) {
    const cleanName = (newName || '').trim();
    if (!cleanName) return { ok: false, error: 'Portfolio name cannot be empty' };

    let found = false;
    const saveResult = this.mutate(state => {
      const p = state.portfolios.find(item => item.id === portfolioId);
      if (p) {
        p.name = cleanName;
        p.updatedAt = new Date().toISOString();
        found = true;
      }
    });
    if (!saveResult.ok) return { ok: false, error: saveResult.error, errors: [saveResult.error] };

    return found ? { ok: true } : { ok: false, error: 'Portfolio not found' };
  }

  deletePortfolio(portfolioId) {
    if (this.state.portfolios.length <= 1) {
      return { ok: false, error: 'Cannot delete the only remaining portfolio' };
    }

    let deleted = false;
    const saveResult = this.mutate(state => {
      const index = state.portfolios.findIndex(p => p.id === portfolioId);
      if (index !== -1) {
        state.portfolios.splice(index, 1);
        if (state.activePortfolioId === portfolioId) {
          state.activePortfolioId = state.portfolios[0].id;
        }
        deleted = true;
      }
    });
    if (!saveResult.ok) return { ok: false, error: saveResult.error, errors: [saveResult.error] };

    return deleted ? { ok: true } : { ok: false, error: 'Portfolio not found' };
  }

  // Transaction Ledger Actions
  addTransaction(portfolioId, txInput) {
    const validation = validateTransactionInputs(txInput);
    if (!validation.ok) {
      return { ok: false, errors: validation.errors };
    }

    const targetId = portfolioId || this.state.activePortfolioId;
    let added = false;
    if((this.mutationBase||this.state).portfolios.find(p=>p.id===targetId)?.transactions.some(t=>t.id===validation.sanitized.id))return {ok:false,errors:['Repeated transaction ID']};

    const saveResult = this.mutate(state => {
      const p = state.portfolios.find(item => item.id === targetId);
      if (p) {
        p.transactions.push(validation.sanitized);
        p.transactions = sortTransactions(p.transactions);
        p.updatedAt = new Date().toISOString();
        added = true;
      }
    });
    if (!saveResult.ok) return { ok: false, error: saveResult.error, errors: [saveResult.error] };

    return added
      ? { ok: true, transaction: validation.sanitized }
      : { ok: false, errors: ['Portfolio not found'] };
  }

  updateTransaction(portfolioId, txId, txInput, expectedTransaction=null) {
    const validation = validateTransactionInputs({ ...txInput, id: txId });
    if (!validation.ok) {
      return { ok: false, errors: validation.errors };
    }

    const targetId = portfolioId || this.state.activePortfolioId;
    let updated = false;

    const base=this.mutationBase||this.state;
    const existing=base.portfolios.find(p=>p.id===targetId)?.transactions.find(t=>t.id===txId);
    if(expectedTransaction&&!sameRecord(existing,expectedTransaction)){
      const proposal={...base,portfolios:base.portfolios.map(p=>p.id===targetId?{...p,transactions:sortTransactions([...p.transactions.filter(t=>t.id!==txId),validation.sanitized])}:p)};
      const recovered=this.preserveConflict(proposal);
      const error='This transaction changed in another tab. Your edit was retained '+(recovered?'in local recovery.':'for this session.');
      this.state={...this.state,storageWarning:error};this.updateSnapshot();return {ok:false,error,errors:[error]};
    }
    const saveResult = this.mutate(state => {
      const p = state.portfolios.find(item => item.id === targetId);
      if (p) {
        const index = p.transactions.findIndex(t => t.id === txId);
        if (index !== -1) {
          p.transactions[index] = validation.sanitized;
          p.transactions = sortTransactions(p.transactions);
          p.updatedAt = new Date().toISOString();
          updated = true;
        }
      }
    });
    if (!saveResult.ok) return { ok: false, error: saveResult.error, errors: [saveResult.error] };

    return updated
      ? { ok: true, transaction: validation.sanitized }
      : { ok: false, errors: ['Transaction or portfolio not found'] };
  }

  deleteTransaction(portfolioId, txId, expectedTransaction=undefined) {
    const targetId = portfolioId || this.state.activePortfolioId;
    let deleted = false;
    const actual=(this.mutationBase||this.state).portfolios.find(p=>p.id===targetId)?.transactions.find(t=>t.id===txId);
    if(expectedTransaction!==undefined&&!sameRecord(actual,expectedTransaction))return {ok:false,error:'Transaction changed in another tab; review before deleting.'};

    const saveResult = this.mutate(state => {
      const p = state.portfolios.find(item => item.id === targetId);
      if (p) {
        const index = p.transactions.findIndex(t => t.id === txId);
        if (index !== -1) {
          p.transactions.splice(index, 1);
          p.updatedAt = new Date().toISOString();
          deleted = true;
        }
      }
    });
    if (!saveResult.ok) return { ok: false, error: saveResult.error, errors: [saveResult.error] };

    return deleted ? { ok: true } : { ok: false, error: 'Transaction or portfolio not found' };
  }

  // Manual Price Mark Actions
  setManualPriceMark(portfolioId, instrumentKey, price, asOfDate, expectedMark=undefined,sourceReceipt=null,localSource=null) {
    const validation = validateManualPriceMark(instrumentKey, price, asOfDate);
    if (!validation.ok) return { ok: false, error: validation.error };
    if(sourceReceipt){
      if(!validateSourceReceipt(sourceReceipt).ok||sourceReceipt.sourceId!=='mfapi'||sourceReceipt.state!=='READY'||sourceReceipt.providerAsOf!==asOfDate||
        !instrumentKey.startsWith('FUND:')||!new RegExp('^/mf/'+instrumentKey.slice(5)+'(?:/latest)?$').test(new URL(sourceReceipt.originalUrl).pathname))
        return {ok:false,error:'NAV source receipt does not match the dated mark'};
      validation.sanitized.sourceReceipt=sourceReceipt;
    }

    const targetId = portfolioId || this.state.activePortfolioId;
    const portfolio=(this.mutationBase||this.state).portfolios.find(p=>p.id===targetId);
    if(localSource){
      if(!portfolio||!hasVerifiedLocalSourceMark(localSource)||!validLocalSourceMark(localSource,instrumentKey,price,asOfDate,portfolio.transactions))return {ok:false,error:'Local report receipt does not match the exact holding/date'};
      validation.sanitized.localSource=localSource;
    }
    let setMark = false;
    const actual=(this.mutationBase||this.state).portfolios.find(p=>p.id===targetId)?.manualPriceMarks?.[instrumentKey]||null;
    if(expectedMark!==undefined&&!sameRecord(actual,expectedMark)){
      const base=this.mutationBase||this.state;
      const proposal={...base,portfolios:base.portfolios.map(p=>p.id===targetId?{...p,manualPriceMarks:{...p.manualPriceMarks,[instrumentKey]:validation.sanitized}}:p)};
      const recovered=this.preserveConflict(proposal),error='Price mark changed in another tab; proposed edit retained '+(recovered?'in local recovery.':'for this session.');
      this.state={...this.state,storageWarning:error};this.updateSnapshot();return {ok:false,error};
    }

    const saveResult = this.mutate(state => {
      const p = state.portfolios.find(item => item.id === targetId);
      if (p) {
        if (!p.manualPriceMarks) p.manualPriceMarks = {};
        p.manualPriceMarks[instrumentKey] = validation.sanitized;
        p.updatedAt = new Date().toISOString();
        setMark = true;
      }
    });
    if (!saveResult.ok) return { ok: false, error: saveResult.error, errors: [saveResult.error] };

    return setMark ? { ok: true } : { ok: false, error: 'Portfolio not found' };
  }

  deleteManualPriceMark(portfolioId, instrumentKey, expectedMark=undefined) {
    const targetId = portfolioId || this.state.activePortfolioId;
    let deleted = false;
    const actual=(this.mutationBase||this.state).portfolios.find(p=>p.id===targetId)?.manualPriceMarks?.[instrumentKey]||null;
    if(expectedMark!==undefined&&!sameRecord(actual,expectedMark))return {ok:false,error:'Price mark changed in another tab; review before deleting.'};

    const saveResult = this.mutate(state => {
      const p = state.portfolios.find(item => item.id === targetId);
      if (p && p.manualPriceMarks && p.manualPriceMarks[instrumentKey]) {
        delete p.manualPriceMarks[instrumentKey];
        p.updatedAt = new Date().toISOString();
        deleted = true;
      }
    });
    if (!saveResult.ok) return { ok: false, error: saveResult.error, errors: [saveResult.error] };

    return deleted ? { ok: true } : { ok: false, error: 'Mark or portfolio not found' };
  }

  // JSON Export / Import
  exportJson(portfolioId = null) {
    if (portfolioId) {
      const p = this.state.portfolios.find(item => item.id === portfolioId);
      if (!p) return null;
      return JSON.stringify({
        version: 1,
        exportedAt: new Date().toISOString(),
        portfolio: p
      }, null, 2);
    }

    return JSON.stringify({
      version: 1,
      revision: this.state.revision,
      exportedAt: new Date().toISOString(),
      activePortfolioId: this.state.activePortfolioId,
      portfolios: this.state.portfolios
    }, null, 2);
  }

  importJson(jsonString, mode = 'REPLACE_ACTIVE') {
    let parsed;
    try {
      parsed = JSON.parse(jsonString);
    } catch (e) {
      return { ok: false, errors: [`JSON Parse error: ${e.message}`] };
    }

    if (!parsed || parsed.version !== 1) {
      return { ok: false, errors: ['Unsupported schema version. Expected version 1.'] };
    }
    if (!isInrCurrency(parsed.currency)) return { ok: false, errors: ['Portfolio imports support INR only'] };

    // Determine payload type: single portfolio or full workspace
    const incomingPortfolios = Array.isArray(parsed.portfolios)
      ? parsed.portfolios
      : (parsed.portfolio ? [parsed.portfolio] : []);

    if (incomingPortfolios.length === 0) {
      return { ok: false, errors: ['No portfolio data found in JSON payload'] };
    }

    if (!['REPLACE_ACTIVE', 'NEW_PORTFOLIO', 'MERGE'].includes(mode)) {
      return { ok: false, errors: [`Unsupported import mode: ${mode}`] };
    }

    if (mode === 'NEW_PORTFOLIO' && this.state.portfolios.length + incomingPortfolios.length > MAX_PORTFOLIOS) {
      return { ok: false, errors: [`Import would exceed the ${MAX_PORTFOLIOS}-portfolio limit`] };
    }
    if (mode !== 'NEW_PORTFOLIO' && !this.state.portfolios.some(p => p.id === this.state.activePortfolioId)) {
      return { ok: false, errors: ['Active portfolio not found'] };
    }

    const prepared = prepareImportedPortfolios(incomingPortfolios);
    if (!prepared.ok) return prepared;
    const validatedPortfolios = prepared.portfolios;

    // Commit changes according to mode
    const saveResult = this.mutate(state => {
      if (mode === 'REPLACE_ACTIVE') {
        const active = state.portfolios.find(p => p.id === state.activePortfolioId);
        const source = validatedPortfolios[0];
        if (active && source) {
          active.transactions = source.transactions;
          active.manualPriceMarks = source.manualPriceMarks;
          active.updatedAt = new Date().toISOString();
        }
      } else if (mode === 'NEW_PORTFOLIO') {
        const usedIds = new Set(state.portfolios.map(portfolio => portfolio.id));
        for (const portfolio of validatedPortfolios) {
          let id = portfolio.id;
          for (let suffix = 2; usedIds.has(id); suffix += 1) {
            id = `${portfolio.id}-${suffix}`;
          }
          usedIds.add(id);
          state.portfolios.push({ ...portfolio, id });
          state.activePortfolioId = id;
        }
      } else if (mode === 'MERGE') {
        const active = state.portfolios.find(p => p.id === state.activePortfolioId);
        const source = validatedPortfolios[0];
        if (active && source) {
          const existingIds = new Set(active.transactions.map(t => t.id));
          for (const tx of source.transactions) {
            if (!existingIds.has(tx.id)) {
              active.transactions.push(tx);
            }
          }
          active.transactions = sortTransactions(active.transactions);
          active.manualPriceMarks = { ...active.manualPriceMarks, ...source.manualPriceMarks };
          active.updatedAt = new Date().toISOString();
        }
      }
    });
    if (!saveResult.ok) return { ok: false, error: saveResult.error, errors: [saveResult.error] };

    const importedCount = mode === 'NEW_PORTFOLIO' ? validatedPortfolios.length : 1;
    return { ok: true, importedCount };
  }

  // CSV Export / Import (Transactions only, with formula injection protection)
  exportCsv(portfolioId = null) {
    const targetId = portfolioId || this.state.activePortfolioId;
    const portfolio = this.state.portfolios.find(p => p.id === targetId) || this.state.portfolios[0];

    const lines = [
      '# NewsnWeather Portfolio Transactions Export - Manual price marks not included in CSV',
      'Type,Exchange,Symbol,Date,SequenceIndex,Quantity,Price,Fee,Notes,TransactionId,ListingId,ListingSeries,ListingSecurityId,ListingISINs'
    ];

    const sorted = sortTransactions(portfolio.transactions || []);
    for (const tx of sorted) {
      const row = [
        sanitizeCsvCell(tx.type),
        sanitizeCsvCell(tx.exchange),
        sanitizeCsvCell(tx.symbol),
        sanitizeCsvCell(tx.date),
        sanitizeCsvCell(tx.sequenceIndex ?? 0),
        sanitizeCsvCell(tx.quantity),
        sanitizeCsvCell(tx.price),
        sanitizeCsvCell(tx.fee ?? ''),
        sanitizeCsvCell(tx.notes ?? ''),
        sanitizeCsvCell(tx.id ?? ''),
        sanitizeCsvCell(tx.listingIdentity?.id??''),
        sanitizeCsvCell(tx.listingIdentity?.series??''),
        sanitizeCsvCell(tx.listingIdentity?.securityId??''),
        sanitizeCsvCell(tx.listingIdentity?.isins?.join('|')??'')
      ];
      lines.push(row.join(','));
    }

    return lines.join('\n');
  }

  importCsv(portfolioId = null, csvString, mode = 'APPEND') {
    if (!csvString || typeof csvString !== 'string') {
      return { ok: false, errors: ['CSV content is empty'] };
    }

    const lines = csvString.split(/\r?\n/).map(l => l.trim()).filter(l => l.length > 0 && !l.startsWith('#'));
    if (lines.length < 2) {
      return { ok: false, errors: ['CSV must contain a header row and at least one data row'] };
    }

    const headerLine = lines[0];
    const headers = headerLine.split(',').map(h => desanitizeCsvCell(h).toLowerCase());

    const requiredCols = ['type', 'symbol', 'date', 'quantity', 'price'];
    for (const req of requiredCols) {
      if (!headers.includes(req)) {
        return { ok: false, errors: [`Missing required CSV header: ${req}`] };
      }
    }

    const typeIdx = headers.indexOf('type');
    const exchIdx = headers.indexOf('exchange');
    const symIdx = headers.indexOf('symbol');
    const dateIdx = headers.indexOf('date');
    const seqIdx = headers.indexOf('sequenceindex');
    const qtyIdx = headers.indexOf('quantity');
    const priceIdx = headers.indexOf('price');
    const feeIdx = headers.indexOf('fee');
    const currencyIdx = headers.findIndex(header => /^(currency|currencycode)$/.test(header.replace(/[\s_-]/g,'')));
    const notesIdx = headers.indexOf('notes');
    const idIdx = headers.indexOf('transactionid');
    const listingIdx=headers.indexOf('listingid');

    const validatedTxs = [];
    const errors = [];

    for (let i = 1; i < lines.length; i++) {
      const rawLine = lines[i];
      // Basic CSV cell split handling quoted commas
      const cells = [];
      let inQuotes = false;
      let cur = '';
      for (let c = 0; c < rawLine.length; c++) {
        const char = rawLine[c];
        if (char === '"' && (c === 0 || rawLine[c - 1] !== '\\')) {
          inQuotes = !inQuotes;
        } else if (char === ',' && !inQuotes) {
          cells.push(cur);
          cur = '';
          continue;
        }
        cur += char;
      }
      cells.push(cur);

      const type = desanitizeCsvCell(cells[typeIdx]);
      const exchange = exchIdx !== -1 ? desanitizeCsvCell(cells[exchIdx]) : 'NSE';
      const symbol = desanitizeCsvCell(cells[symIdx]);
      const date = desanitizeCsvCell(cells[dateIdx]);
      const sequenceIndex = seqIdx !== -1 ? Number(desanitizeCsvCell(cells[seqIdx])) : 0;
      const quantity = desanitizeCsvCell(cells[qtyIdx]);
      const price = desanitizeCsvCell(cells[priceIdx]);
      const fee = feeIdx !== -1 ? desanitizeCsvCell(cells[feeIdx]) : null;
      const currency = currencyIdx !== -1 ? desanitizeCsvCell(cells[currencyIdx]) : null;
      const notes = notesIdx !== -1 ? desanitizeCsvCell(cells[notesIdx]) : '';

      const importedId=idIdx!==-1?desanitizeCsvCell(cells[idIdx]):'';
      if(importedId.length>128){errors.push('Row '+(i+1)+': TransactionId is too long');continue;}
      const txInput = {
        ...(importedId?{id:importedId}:{}),
        type,
        exchange: exchange || 'NSE',
        symbol,
        date,
        sequenceIndex,
        quantity,
        price,
        fee,
        currency,
        notes
      };

      const listingId=listingIdx>=0?desanitizeCsvCell(cells[listingIdx]):'';
      if(listingId){
        const value=name=>desanitizeCsvCell(cells[headers.indexOf(name)]);
        txInput.listingIdentity={key:(exchange||'NSE')+':'+symbol,id:listingId,series:value('listingseries')||null,
          securityId:value('listingsecurityid')||null,isins:value('listingisins').split('|').filter(Boolean)};
      }
      const res = validateTransactionInputs(txInput);
      if (!res.ok) {
        errors.push(`Row ${i + 1}: ${res.errors.join('; ')}`);
      } else {
        validatedTxs.push(res.sanitized);
      }
    }

    if (errors.length > 0) {
      return { ok: false, errors, rowCount: lines.length - 1, validCount: validatedTxs.length };
    }

    const targetId = portfolioId || this.state.activePortfolioId;
    let committed = false,importedCount=0,duplicates=0,conflicts=0;
    const fields=['instrumentKey','type','date','sequenceIndex','quantity','price','fee','notes','listingIdentity'];

    const saveResult = this.mutate(state => {
      const p = state.portfolios.find(item => item.id === targetId);
      if (p) {
        const retained=mode==='REPLACE'?[]:[...p.transactions];
        const existing=new Map(retained.map(tx=>[tx.id,tx]));
        for(const tx of validatedTxs){
          const prior=existing.get(tx.id);
          if(prior){
            if(fields.every(field=>sameRecord(prior[field]??null,tx[field]??null)))duplicates++;
            else conflicts++;
            continue;
          }
          retained.push(tx);existing.set(tx.id,tx);importedCount++;
        }
        p.transactions=sortTransactions(retained);
        p.updatedAt = new Date().toISOString();
        committed = true;
      }
    });
    if (!saveResult.ok) return { ok: false, error: saveResult.error, errors: [saveResult.error] };

    return committed
      ? { ok: true, importedCount, ...(duplicates||conflicts?{duplicates,conflicts}:{}) }
      : { ok: false, errors: ['Target portfolio not found'] };
  }
}

// Singleton store instance
export const portfolioStore = new PortfolioStore();

/**
 * React hook for consuming portfolio store with useSyncExternalStore.
 * @returns {{ state: object, actions: PortfolioStore }}
 */
export function usePortfolioStore() {
  const state = useSyncExternalStore(
    portfolioStore.subscribe,
    portfolioStore.getSnapshot,
    portfolioStore.getServerSnapshot
  );

  return {
    state,
    actions: portfolioStore
  };
}
