import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import plannerStorage, {
  getPlannerStorageError,
  isPlannerStorageSuccess,
  getSavedPlanIdentity,
} from '../utils/plannerStorage';
import { useCivicNotices } from '../features/civic/useCivicNotices.js';
import { findCivicPlanUpdate, savedCivicCities } from '../features/civic/civicPlannerLinks.js';
import { useSettings } from '../context/SettingsContext';
import { load as loadUpAhead } from '../data/datasets/upAheadDataset';
import { useUpAheadExpiry } from '../hooks/useUpAheadExpiry';
import {
  CACHE_KEY, UP_AHEAD_REFRESH_MAX_AGE_MS, UP_AHEAD_UPDATED_EVENT, isUpAheadDataFresh, loadFromCache, sanitizeUpAheadData,
} from '../services/upAheadService';
import { getUpAheadPlannerSuggestions } from '../services/upAheadPlannerSuggestions';
import { downloadCalendarEvent, downloadCalendarEvents } from '../utils/calendar';
import { toPlannerCalendarInput } from '../services/plannerCalendarExport.js';
import { getPlannerEvidence } from '../services/plannerEvidence';
import { getPlannerViewModel } from '../services/plannerViewModel';
import { getPlannerBulkActionSummary, makePlannerSelectionKey } from '../services/plannerBulkActions';
import { getPlannerItemInspector } from '../services/plannerItemInspector';
import {
  buildPlannerAgendaJson,
  buildPlannerAgendaText,
  downloadPlannerAgendaFile,
  getPlannerAgendaExport,
  makePlannerAgendaFilename,
} from '../services/plannerAgendaExport';
import { getPlannerInteractionQuality } from '../services/plannerInteractionQuality';
import { getPlannerStateHygiene, reconcilePlannerSelection } from '../services/plannerStateHygiene';
import { recoverLegacyPlannerSeed, getPlannerSeedRecovery, restorePlannerSeedRecovery, exportPlannerSeedRecovery } from '../utils/plannerSeedRecovery.js';
import { useMountedRef } from '../hooks/useMountedRef.js';
import { plannerDayInText } from '../services/plannerWeek.js';
import { upAheadOccurrenceKey } from '../services/upAheadLifecycle.js';
import { buildPlannerTransfer, countPlanItems, decodePlannerLink, encodePlannerLink, parsePlannerTransfer, plannerTransferFilename, readPlannerLinkPayload } from '../services/plannerTransfer.js';

const DEFAULT_PLANNER_CONTROLS = Object.freeze({
  query: '',
  category: 'all',
  dateWindow: 'all',
  sortMode: 'date',
});

const UNDO_VISIBLE_MS = 5000;
const COPY_STATUS_VISIBLE_MS = 1800;
const PLANNER_KEY = 'upAhead_planner';

function clearPlannerLinkFromAddress() {
  if (typeof window !== 'undefined') window.history.replaceState(window.history.state, '', `${window.location.pathname}${window.location.search}#/my-planner`);
}

function safeGetPlan() {
  try {
    if (typeof plannerStorage.getPlan === 'function') {
      return plannerStorage.getPlan() || {};
    }
  } catch (error) {
    console.warn('[useMyPlannerPageViewModel] Failed to read planner data', {
      message: error?.message || String(error),
    });
  }

  return {};
}

async function copyTextToClipboard(text) {
  if (typeof navigator !== 'undefined' && navigator?.clipboard?.writeText) {
    await navigator.clipboard.writeText(text);
    return true;
  }

  if (typeof document === 'undefined') {
    return false;
  }

  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.setAttribute('readonly', 'readonly');
  textarea.style.position = 'fixed';
  textarea.style.left = '-9999px';
  document.body.appendChild(textarea);
  textarea.select();

  try {
    document.execCommand('copy');
    return true;
  } finally {
    document.body.removeChild(textarea);
  }
}

function safePrint() {
  if (typeof window !== 'undefined' && typeof window.print === 'function') {
    window.print();
  }
}

function clearTimer(timerRef) {
  if (timerRef?.current) {
    clearTimeout(timerRef.current);
    timerRef.current = null;
  }
}

function getPlannerItemId(item, dateKey) {
  return getSavedPlanIdentity(item?.raw || item, item?.storageDateKey || dateKey || item?.dateKey);
}

function buildPlannerGroups(groupedDates, selectedKeys, noticeUpdates = []) {
  const selectedSet = new Set(Array.isArray(selectedKeys) ? selectedKeys : []);

  return (Array.isArray(groupedDates) ? groupedDates : []).map(group => ({
    ...group,
    items: (Array.isArray(group.items) ? group.items : []).map(item => {
      const selectionKey = makePlannerSelectionKey(item);

      return {
        ...item,
        plannerSelectionKey: selectionKey,
        plannerSelected: selectedSet.has(selectionKey),
        civicUpdate: findCivicPlanUpdate(item, noticeUpdates),
      };
    }),
  }));
}

function getRawPlannerItem(item) {
  return item?.raw || item;
}

export function useMyPlannerPageViewModel() {
  const { settings } = useSettings();
  const [planData, setPlanData] = useState({});
  const civicCities = savedCivicCities(planData);
  const { plannerUpdates } = useCivicNotices({locations:civicCities,enabled:civicCities.length>0});
  const [upAheadData, setUpAheadData] = useState(null);
  const [undoItem, setUndoItem] = useState(null);
  const [dismissedIds, setDismissedIds] = useState(() => plannerStorage.getBlacklist?.() || new Set());
  const [plannerImport, setPlannerImport] = useState(null);
  const [plannerControls, setPlannerControls] = useState(() => ({ ...DEFAULT_PLANNER_CONTROLS }));
  const [selectedPlannerIds, setSelectedPlannerIds] = useState([]);
  const [inspectedPlannerItem, setInspectedPlannerItem] = useState(null);
  const [plannerAgendaCopyStatus, setPlannerAgendaCopyStatus] = useState('');
  const [showDiagnostics, setShowDiagnostics] = useState(false);
  const [plannerRecovery,setPlannerRecovery] = useState({archivedCount:0});
  const [plannerRecoveryError,setPlannerRecoveryError] = useState('');
  const mountedRef=useMountedRef();

  const plannerInspectorRef = useRef(null);
  const undoTimerRef = useRef(null);
  const copyStatusTimerRef = useRef(null);

  const loadPlan = useCallback(() => {
    setPlanData(safeGetPlan());
    setDismissedIds(plannerStorage.getBlacklist?.() || new Set());
  }, []);

  const recoverOldPlannerEntries=useCallback(async()=>{
    const result=await recoverLegacyPlannerSeed();
    if(!mountedRef.current)return;
    setPlannerRecoveryError(result.ok?'':result.error);
    setPlannerRecovery(getPlannerSeedRecovery());
    loadPlan();
  },[loadPlan,mountedRef]);

  const restoreRecoveredPlannerEntries=useCallback(async()=>{
    const result=await restorePlannerSeedRecovery();
    if(!mountedRef.current)return;
    setPlannerRecoveryError(result.ok?'':result.error);
    setPlannerRecovery(getPlannerSeedRecovery());loadPlan();
  },[loadPlan,mountedRef]);

  const downloadPlannerRecovery=useCallback(()=>{
    try{downloadPlannerAgendaFile('newsnweather_planner_recovery.json',exportPlannerSeedRecovery(),'application/json');}
    catch(error){setPlannerRecoveryError(error.message||'The recovery copy could not be downloaded.');}
  },[]);

  useEffect(() => {
    queueMicrotask(() => {
      recoverOldPlannerEntries();
    });

    return () => {
      clearTimer(undoTimerRef);
      clearTimer(copyStatusTimerRef);
    };
  }, [recoverOldPlannerEntries]);

  useEffect(() => {
    let active = true;
    const readFeed = () => setUpAheadData(loadFromCache(settings?.upAhead));
    const onStorage = event => {
      if (event.key === CACHE_KEY || event.key === null) readFeed();
      if (event.key === PLANNER_KEY || event.key === null) loadPlan();
    };
    queueMicrotask(() => {
      if (!active) return;
      const retained = loadFromCache(settings?.upAhead);
      setUpAheadData(retained);
      if (isUpAheadDataFresh(retained, UP_AHEAD_REFRESH_MAX_AGE_MS)) return;
      loadUpAhead({ policy: 'published', settings, syncPlanner: false })
        .then(envelope => { if (active) setUpAheadData(envelope.data.raw); })
        .catch(() => { if (active) readFeed(); });
    });
    window.addEventListener(UP_AHEAD_UPDATED_EVENT, readFeed);
    window.addEventListener('storage', onStorage);
    window.addEventListener('focus', readFeed);
    return () => {
      active = false;
      window.removeEventListener(UP_AHEAD_UPDATED_EVENT, readFeed);
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('focus', readFeed);
    };
  }, [settings, loadPlan]);

  const pruneUpAhead = useCallback(() => {
    setUpAheadData(current => sanitizeUpAheadData(current));
  }, []);
  useUpAheadExpiry(upAheadData, pruneUpAhead);

  const upAheadSuggestions = useMemo(() => getUpAheadPlannerSuggestions(
    upAheadData, planData, dismissedIds, settings?.upAhead
  ), [upAheadData, planData, dismissedIds, settings?.upAhead]);

  const plannerEvidence = useMemo(() => (
    getPlannerEvidence(planData)
  ), [planData]);

  const plannerViewModel = useMemo(() => (
    getPlannerViewModel(planData, plannerControls)
  ), [planData, plannerControls]);

  const plannerBulkSummary = useMemo(() => (
    getPlannerBulkActionSummary(plannerViewModel.filteredItems, selectedPlannerIds)
  ), [plannerViewModel.filteredItems, selectedPlannerIds]);

  const inspectedPlannerDetail = useMemo(() => (
    inspectedPlannerItem
      ? getPlannerItemInspector(inspectedPlannerItem.item, inspectedPlannerItem.dateKey)
      : null
  ), [inspectedPlannerItem]);
  const inspectedCivicUpdate = findCivicPlanUpdate(inspectedPlannerItem?.item, plannerUpdates);

  const plannerAgendaExport = useMemo(() => (
    getPlannerAgendaExport({
      viewModel: plannerViewModel,
      controls: plannerControls,
    })
  ), [plannerViewModel, plannerControls]);

  const plannerInteractionQuality = useMemo(() => (
    getPlannerInteractionQuality({
      totalCount: plannerViewModel.totalCount,
      filteredCount: plannerViewModel.filteredCount,
      selectedCount: plannerBulkSummary.selectedCount,
      inspectorOpen: Boolean(inspectedPlannerDetail),
      agendaEmpty: plannerAgendaExport.empty,
      copyStatus: plannerAgendaCopyStatus,
    })
  ), [
    plannerViewModel.totalCount,
    plannerViewModel.filteredCount,
    plannerBulkSummary.selectedCount,
    inspectedPlannerDetail,
    plannerAgendaExport.empty,
    plannerAgendaCopyStatus,
  ]);

  const plannerStateHygiene = useMemo(() => (
    getPlannerStateHygiene({
      filteredItems: plannerViewModel.filteredItems,
      selectedKeys: selectedPlannerIds,
      inspectedPlannerItem,
    })
  ), [plannerViewModel.filteredItems, selectedPlannerIds, inspectedPlannerItem]);

  useEffect(() => {
    if (!inspectedPlannerItem) return undefined;
    if (typeof window === 'undefined') return undefined;

    const handlePlannerEscape = (event) => {
      if (event.key === 'Escape') {
        setInspectedPlannerItem(null);
      }
    };

    window.addEventListener('keydown', handlePlannerEscape);

    return () => {
      window.removeEventListener('keydown', handlePlannerEscape);
    };
  }, [inspectedPlannerItem]);

  useEffect(() => {
    const reconciliation = reconcilePlannerSelection(
      plannerViewModel.filteredItems,
      selectedPlannerIds
    );

    if (reconciliation.changed) {
      queueMicrotask(() => setSelectedPlannerIds(reconciliation.selectedKeys));
    }
  }, [plannerViewModel.filteredItems, selectedPlannerIds]);

  useEffect(() => {
    if (!inspectedPlannerItem) return;

    if (!plannerStateHygiene.inspectorValid) {
      queueMicrotask(() => setInspectedPlannerItem(null));
    }
  }, [inspectedPlannerItem, plannerStateHygiene.inspectorValid]);

  useEffect(() => {
    if (inspectedPlannerDetail && plannerInspectorRef.current) {
      plannerInspectorRef.current.focus();
    }
  }, [inspectedPlannerDetail]);

  // Every change reports here: a short message, with Undo when it applies.
  const setUndoWithTimeout = useCallback((nextUndoItem) => {
    clearTimer(undoTimerRef);
    setUndoItem(nextUndoItem);
    if (!nextUndoItem) return;

    undoTimerRef.current = setTimeout(() => {
      setUndoItem(null);
      undoTimerRef.current = null;
    }, UNDO_VISIBLE_MS);
  }, []);
  const closeUndo = useCallback(() => setUndoWithTimeout(null), [setUndoWithTimeout]);
  const reportFailure = useCallback((result, fallback) => {
    setUndoWithTimeout({ error: true, message: getPlannerStorageError(result, fallback) });
    return result;
  }, [setUndoWithTimeout]);

  const removeWithUndo = useCallback((item, dateKey) => {
    dateKey = item?.storageDateKey || dateKey;
    const id = getPlannerItemId(item, dateKey);

    if (!id) return false;

    const removed = plannerStorage.removeItem(dateKey, id);
    if (!isPlannerStorageSuccess(removed)) {
      reportFailure(removed, 'Planner item was not removed');
      return false;
    }

    const raw = getRawPlannerItem(item);
    setUndoWithTimeout({ message: 'Removed from your plan', undo: () => plannerStorage.addItem(dateKey, raw) });
    loadPlan();
    return true;
  }, [loadPlan, reportFailure, setUndoWithTimeout]);

  const undoLastRemove = useCallback(() => {
    if (!undoItem?.undo) return;
    const restored = undoItem.undo();
    loadPlan();
    if (isPlannerStorageSuccess(restored)) setUndoWithTimeout(null);
    else reportFailure(restored, 'Could not undo');
  }, [loadPlan, reportFailure, setUndoWithTimeout, undoItem]);

  // Edit, move and done share one path. "changes" holds only the user's own
  // fields; a different "toDate" moves the item.
  const changePlannerItem = useCallback((item, changes, toDate, message) => {
    const date = item.storageDateKey || item.dateKey;
    const result = plannerStorage.updateItem(date, getPlannerItemId(item, date), changes, toDate || date);
    if (!isPlannerStorageSuccess(result)) return reportFailure(result, 'The change was not saved');
    loadPlan();
    setUndoWithTimeout({ message, undo: () => plannerStorage.revertItem(result.date, getSavedPlanIdentity(result.item, result.date), result.previous) });
    return result;
  }, [loadPlan, reportFailure, setUndoWithTimeout]);

  const movePlannerItem = useCallback((item, toDate) => (
    changePlannerItem(item, {}, toDate, `Moved to ${plannerDayInText(toDate)}`)
  ), [changePlannerItem]);

  const togglePlannerDone = useCallback(item => (
    changePlannerItem(item, { plannerDoneAt: item.done ? null : new Date().toISOString() }, null, item.done ? 'Marked as not done' : 'Marked as done')
  ), [changePlannerItem]);

  const savePlannerItem = useCallback((item, { date, ...fields }) => {
    if (item) return changePlannerItem(item, fields, date, 'Changes saved');
    const id = globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const values = Object.fromEntries(Object.entries(fields).filter(([, value]) => value));
    const result = plannerStorage.addItem(date, { ...values, id: `manual-${id}`, category: 'personal', type: 'manual',
      source: 'Added by you', sourceMode: 'manual', icon: '📝', eventDateKey: null });
    if (!isPlannerStorageSuccess(result)) return reportFailure(result, 'The item was not saved');
    loadPlan();
    setUndoWithTimeout({ message: `Added to ${plannerDayInText(date)}`, undo: () => plannerStorage.removeItem(date, result.item.savedPlanId) });
    return result;
  }, [changePlannerItem, loadPlan, reportFailure, setUndoWithTimeout]);

  const saveUpAheadSuggestion = useCallback((item, day) => {
    const date = day || item.planDate;
    const chosen = date !== item.planDate;
    const result = plannerStorage.addItem(date, chosen ? { ...item, planDate: date, plannerDayChosen: true } : item);
    if (!isPlannerStorageSuccess(result)) return reportFailure(result, 'Could not save this idea');
    loadPlan();
    setUndoWithTimeout({ message: `Planned for ${plannerDayInText(date)}`, undo: () => plannerStorage.removeItem(date, result.item.savedPlanId) });
    return result;
  }, [loadPlan, reportFailure, setUndoWithTimeout]);

  const dismissUpAheadSuggestion = useCallback(item => {
    const id = item.occurrenceKey || upAheadOccurrenceKey(item);
    const result = plannerStorage.addToBlacklist(id);
    if (!isPlannerStorageSuccess(result)) return reportFailure(result, 'The idea was not hidden');
    loadPlan();
    setUndoWithTimeout({ message: 'Idea hidden', undo: () => plannerStorage.removeFromBlacklist(id) });
    return result;
  }, [loadPlan, reportFailure, setUndoWithTimeout]);

  // --- Move the plan to another device ---
  const plannerItemCount = countPlanItems(planData);

  const exportPlannerFile = useCallback(() => {
    downloadPlannerAgendaFile(plannerTransferFilename(),
      JSON.stringify(buildPlannerTransfer(safeGetPlan(), plannerStorage.getBlacklist())), 'application/json;charset=utf-8');
  }, []);

  const createPlannerShareLink = useCallback(async () => {
    const result = await encodePlannerLink(safeGetPlan(), `${window.location.origin}${window.location.pathname}`);
    if (!result.ok) return result;
    try { return { ...result, copied: await copyTextToClipboard(result.url) }; } catch { return { ...result, copied: false }; }
  }, []);

  const previewPlannerTransfer = useCallback(parsed => {
    if (!parsed.ok) { setPlannerImport({ error: parsed.error }); return; }
    const preview = plannerStorage.previewImport(parsed.plan);
    if (!preview.ok) { setPlannerImport({ error: preview.error }); return; }
    const known = plannerStorage.getBlacklist();
    setPlannerImport({ ...preview, invalid: preview.invalid + parsed.rejected, plan: parsed.plan,
      dismissed: parsed.dismissed.filter(id => !known.has(id)), exportedAt: parsed.exportedAt });
  }, []);

  const previewPlannerFile = useCallback(async file => {
    try { previewPlannerTransfer(parsePlannerTransfer(await file.text())); }
    catch { setPlannerImport({ error: 'This file could not be read.' }); }
  }, [previewPlannerTransfer]);

  const cancelPlannerImport = useCallback(() => setPlannerImport(null), []);

  const applyPlannerImport = useCallback(() => {
    const result = plannerStorage.importPlan(plannerImport.plan);
    if (!isPlannerStorageSuccess(result)) { reportFailure(result, 'The plan was not imported'); return; }
    const hidden = plannerImport.dismissed;
    if (hidden.length) plannerStorage.addToBlacklist(hidden);
    setPlannerImport(null);
    loadPlan();
    setUndoWithTimeout({
      message: `Imported: ${result.added.length} added, ${result.updated.length} updated`,
      undo: () => { if (hidden.length) plannerStorage.removeFromBlacklist(hidden); return plannerStorage.undoImport(result); },
    });
  }, [loadPlan, plannerImport, reportFailure, setUndoWithTimeout]);

  // A share link opens a preview. Nothing is saved until the user agrees.
  useEffect(() => {
    let active = true;
    const openLink = async () => {
      const payload = readPlannerLinkPayload(window.location.hash);
      if (!payload) return;
      clearPlannerLinkFromAddress();
      const parsed = await decodePlannerLink(payload);
      if (active) previewPlannerTransfer(parsed);
    };
    queueMicrotask(() => { if (active) openLink(); });
    window.addEventListener('hashchange', openLink);
    return () => { active = false; window.removeEventListener('hashchange', openLink); };
  }, [previewPlannerTransfer]);

  const copyPlannerAgendaText = useCallback(async () => {
    const text = buildPlannerAgendaText(plannerAgendaExport);

    try {
      await copyTextToClipboard(text);
      setPlannerAgendaCopyStatus('Copied');
    } catch {
      setPlannerAgendaCopyStatus('Copy failed');
    }

    clearTimer(copyStatusTimerRef);
    copyStatusTimerRef.current = setTimeout(() => {
      setPlannerAgendaCopyStatus('');
      copyStatusTimerRef.current = null;
    }, COPY_STATUS_VISIBLE_MS);
  }, [plannerAgendaExport]);

  const downloadPlannerAgendaTextFile = useCallback(() => {
    downloadPlannerAgendaFile(
      makePlannerAgendaFilename('txt'),
      buildPlannerAgendaText(plannerAgendaExport),
      'text/plain;charset=utf-8'
    );
  }, [plannerAgendaExport]);

  const downloadPlannerAgendaJsonFile = useCallback(() => {
    downloadPlannerAgendaFile(
      makePlannerAgendaFilename('json'),
      buildPlannerAgendaJson(plannerAgendaExport),
      'application/json;charset=utf-8'
    );
  }, [plannerAgendaExport]);

  const printPlannerAgenda = useCallback(() => {
    safePrint();
  }, []);

  const inspectPlannerItem = useCallback((item, dateKey) => {
    setInspectedPlannerItem({ item, dateKey });
  }, []);

  const closePlannerInspector = useCallback(() => {
    setInspectedPlannerItem(null);
  }, []);

  const exportInspectedPlannerItem = useCallback((detail) => {
    downloadCalendarEvent(toPlannerCalendarInput(detail));
  }, []);

  const removeInspectedPlannerItem = useCallback((detail) => {
    removeWithUndo(detail, detail?.storageDateKey || detail?.dateKey);
    setInspectedPlannerItem(null);
  }, [removeWithUndo]);

  const togglePlannerSelection = useCallback((item) => {
    const selectionKey = item?.plannerSelectionKey || makePlannerSelectionKey(item);

    setSelectedPlannerIds(prev => (
      prev.includes(selectionKey)
        ? prev.filter(key => key !== selectionKey)
        : [...prev, selectionKey]
    ));
  }, []);

  const selectAllFilteredPlannerItems = useCallback(() => {
    setSelectedPlannerIds(plannerViewModel.filteredItems.map(makePlannerSelectionKey));
  }, [plannerViewModel.filteredItems]);

  const clearPlannerSelection = useCallback(() => {
    setSelectedPlannerIds([]);
  }, []);

  const exportSelectedPlannerItems = useCallback(() => {
    downloadCalendarEvents(
      plannerBulkSummary.selectedItems.map(toPlannerCalendarInput),
      'newsnweather_planner_selection.ics'
    );
  }, [plannerBulkSummary.selectedItems]);

  const removeSelectedPlannerItems = useCallback(() => {
    if (plannerBulkSummary.selectedItems.length === 0) return;

    const removedItems = plannerBulkSummary.selectedItems.flatMap(item => {
      const date = item.storageDateKey || item.dateKey;
      const removed = plannerStorage.removeItem(date, getPlannerItemId(item, date));
      return isPlannerStorageSuccess(removed) ? [{ date, item: getRawPlannerItem(item) }] : [];
    });
    if (!removedItems.length) { reportFailure(null, 'The selected items were not removed'); return; }

    setUndoWithTimeout({
      message: `${removedItems.length} item${removedItems.length === 1 ? '' : 's'} removed`,
      undo: () => removedItems.map(entry => plannerStorage.addItem(entry.date, entry.item))
        .find(result => !isPlannerStorageSuccess(result)) || { ok: true },
    });

    setSelectedPlannerIds([]);
    loadPlan();
  }, [loadPlan, plannerBulkSummary.selectedItems, reportFailure, setUndoWithTimeout]);

  const plannerGroups = useMemo(() => (
    buildPlannerGroups(plannerViewModel.groupedDates, selectedPlannerIds, plannerUpdates)
  ), [plannerViewModel.groupedDates, selectedPlannerIds, plannerUpdates]);

  const sortedDates = useMemo(() => (
    plannerGroups.map(group => group.dateKey)
  ), [plannerGroups]);

  return {
    planData,
    plannerRecovery,
    plannerRecoveryError,
    recoverOldPlannerEntries,
    restoreRecoveredPlannerEntries,
    downloadPlannerRecovery,
    undoItem,
    upAheadSuggestions,
    saveUpAheadSuggestion,

    plannerControls,
    setPlannerControls,

    selectedPlannerIds,
    inspectedPlannerDetail,
    inspectedCivicUpdate,
    plannerInspectorRef,
    plannerAgendaCopyStatus,
    showDiagnostics,
    setShowDiagnostics,

    plannerEvidence,
    plannerViewModel,
    plannerGroups,
    plannerBulkSummary,
    plannerAgendaExport,
    plannerInteractionQuality,
    plannerStateHygiene,

    sortedDates,

    loadPlan,
    removeWithUndo,
    undoLastRemove,
    closeUndo,

    savePlannerItem,
    movePlannerItem,
    togglePlannerDone,
    dismissUpAheadSuggestion,

    plannerItemCount,
    plannerImport,
    exportPlannerFile,
    createPlannerShareLink,
    previewPlannerFile,
    applyPlannerImport,
    cancelPlannerImport,

    copyPlannerAgendaText,
    downloadPlannerAgendaTextFile,
    downloadPlannerAgendaJsonFile,
    printPlannerAgenda,

    inspectPlannerItem,
    closePlannerInspector,
    exportInspectedPlannerItem,
    exportPlannerItem: exportInspectedPlannerItem, // single-item calendar export alias
    removeInspectedPlannerItem,

    togglePlannerSelection,
    selectAllFilteredPlannerItems,
    clearPlannerSelection,
    exportSelectedPlannerItems,
    removeSelectedPlannerItems,
  };
}

export const __myPlannerPageViewModelInternalsForTest = {
  DEFAULT_PLANNER_CONTROLS,
  UNDO_VISIBLE_MS,
  COPY_STATUS_VISIBLE_MS,
  safeGetPlan,
  copyTextToClipboard,
  safePrint,
  clearTimer,
  getPlannerItemId,
  buildPlannerGroups,
  getRawPlannerItem,
};
