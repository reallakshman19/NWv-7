import {useManagedHealth,usePageHealthAction} from '../components/observability/pageHealthActions.js';
import React, { Suspense, useMemo, useState } from 'react';
import Header from '../components/Header';
import { useMediaQuery } from '../hooks/useMediaQuery';
import { useSwipeAction } from '../hooks/useSwipeAction.js';
import { getPlannerWeek, plannerDayName } from '../services/plannerWeek.js';
import ActionToast from '../components/planner/ActionToast.jsx';
import DayPicker from '../components/planner/DayPicker.jsx';
import PlanChoiceSheet from '../components/planner/PlanChoiceSheet.jsx';
import PlannerIdeas from '../components/planner/PlannerIdeas.jsx';
import PlannerTabs from '../components/planner/PlannerTabs.jsx';
import PlannerItemForm from '../components/planner/PlannerItemForm.jsx';
import { PlannerImportPreview, PlannerTransferSheet } from '../components/planner/PlannerTransfer.jsx';
import { PlannerBoard, PlannerDayAgenda, PlannerGroups, PlannerWeekNav, PlannerWeekStrip } from '../components/planner/PlannerWeek.jsx';
import { PlanActionsContext } from '../components/planner/planActions.js';
import { PlannerAccount, PlannerAccountEntry, PlannerAccountIcon, accountTransferHint, hasPlannerAccount } from '../components/planner/plannerAccountOption.js';
import { SharedPlan } from '../components/planner/sharedPlanOption.js';
import { useMyPlannerPageViewModel } from '../viewModels/useMyPlannerPageViewModel';
import { useShellRuntimeProps } from '../viewModels/useShellRuntimeProps';
import './MyPlanner.css';
import { REMINDER_TEXT } from '../utils/calendar.js';
// usePlannerTabViewModel — Planner tab ViewModel pattern; page consumes useMyPlannerPageViewModel
// DataStateBoundary integration: treatEmptyAsReady={true} for non-empty empty-state handling

export function PlannerRecoveryNotice({recovery,error,onRestore,onDownload,onRetry}) {
    const count=recovery?.archivedCount||0;
    if(!count&&!error)return null;
    return <section className="planner-controls" aria-label="Planner recovery">
        {error?<p role="alert">{error}</p>:<>
            <h2>Old app-provided entries moved out of Planner</h2>
            <p>{count} old bundled item(s) are in a recovery archive. Your personal reminders and edited entries were kept.</p>
        </>}
        <div className="planner-bulk__actions">
            {count>0&&<><button type="button" onClick={onRestore}>Restore archived entries</button>
                <button type="button" onClick={onDownload}>Download recovery copy</button></>}
            {error&&<button type="button" onClick={onRetry}>Retry cleanup</button>}
        </div>
    </section>;
}

function PlannerControlsPanel({ viewModel, controls, onControlsChange }) {
    const updateControl = (key, value) => {
        onControlsChange(prev => ({
            ...prev,
            [key]: value
        }));
    };

    return (
        <section className="planner-controls" data-planner-controls="filter-search-sort">
            <div className="planner-controls__header">
                <div>
                    <h2>Search and select</h2>
                    <p>
                        Showing {viewModel.filteredCount} of {viewModel.totalCount} saved items.
                    </p>
                </div>
            </div>

            <div className="planner-controls__grid">
                <label className="planner-controls__field planner-controls__field--search">
                    <span>Search</span>
                    <input
                        type="search"
                        value={controls.query}
                        placeholder="Title, place, note or category"
                        onChange={event => updateControl('query', event.target.value)}
                    />
                </label>

                <label className="planner-controls__field">
                    <span>Category</span>
                    <select
                        value={controls.category}
                        onChange={event => updateControl('category', event.target.value)}
                    >
                        {viewModel.categoryOptions.map(option => (
                            <option key={option} value={option}>
                                {option === 'all' ? 'All categories' : option}
                            </option>
                        ))}
                    </select>
                </label>

                <label className="planner-controls__field">
                    <span>Dates</span>
                    <select
                        value={controls.dateWindow}
                        onChange={event => updateControl('dateWindow', event.target.value)}
                    >
                        <option value="all">All dates</option>
                        <option value="today">Today</option>
                        <option value="next7">Next 7 days</option>
                        <option value="future">Future</option>
                        <option value="overdue">Past</option>
                        <option value="undated">No date</option>
                    </select>
                </label>

                <label className="planner-controls__field">
                    <span>Sort</span>
                    <select
                        value={controls.sortMode}
                        onChange={event => updateControl('sortMode', event.target.value)}
                    >
                        <option value="date">Date</option>
                        <option value="title">Title</option>
                        <option value="category">Category</option>
                    </select>
                </label>

                <button
                    type="button"
                    className="planner-controls__reset"
                    onClick={() => onControlsChange({
                        query: '',
                        category: 'all',
                        dateWindow: 'all',
                        sortMode: 'date'
                    })}
                >
                    Reset
                </button>
            </div>
        </section>
    );
}

function PlannerBulkActionBar({
    summary,
    onSelectAll,
    onClearSelection,
    onExportCalendar,
    onRemoveSelected
}) {
    return (
        <section className={`planner-bulk planner-bulk--${summary.hasSelection ? 'active' : 'idle'}`} data-planner-bulk-actions="select-export-remove">
            <div className="planner-bulk__copy">
                <strong>{summary.title}</strong>
                <span>{summary.filteredCount} shown</span>
            </div>

            <div className="planner-bulk__actions">
                <button type="button" onClick={onSelectAll} disabled={summary.filteredCount === 0 || summary.allFilteredSelected}>
                    Select all shown
                </button>
                <button type="button" onClick={onClearSelection} disabled={!summary.hasSelection}>
                    Clear
                </button>
                <button type="button" onClick={onExportCalendar} disabled={!summary.canExportCalendar}>
                    Export calendar
                </button>
                <button type="button" className="planner-bulk__danger" onClick={onRemoveSelected} disabled={!summary.canRemove}>
                    Remove selected
                </button>
            </div>
        </section>
    );
}

function PlannerStateHygienePanel({ hygiene }) {
    return (
        <section className={`planner-state-hygiene planner-state-hygiene--${hygiene.status}`} data-planner-state-hygiene="selection-inspector-sync">
            <div className="planner-state-hygiene__header">
                <div>
                    <h2>{hygiene.status === 'clean' ? 'Selection is up to date' : 'Updating selection'}</h2>
                    <p>
                        {hygiene.cleanSelectedCount} selected · {hygiene.filteredCount} shown.
                    </p>
                </div>
            </div>

            <ul className="planner-state-hygiene__notes">
                {hygiene.notes.map((note, index) => (
                    <li key={`planner-state-hygiene-note-${index}`}>{note}</li>
                ))}
            </ul>
        </section>
    );
}

function PlannerInteractionQualityPanel({ quality }) {
    return (
        <section className={`planner-interaction-quality planner-interaction-quality--${quality.status}`} data-planner-interaction-quality="accessibility-readiness">
            <div className="planner-interaction-quality__header">
                <div>
                    <h2>{quality.statusLabel}</h2>
                    <p>
                        {quality.filteredCount} shown · {quality.selectedCount} selected.
                    </p>
                </div>
            </div>

            <div className="planner-interaction-quality__checks">
                {quality.checks.map(check => (
                    <div key={check.key} className={`planner-interaction-quality__check planner-interaction-quality__check--${check.state}`}>
                        <span>{check.label}</span>
                        <strong>{check.detail}</strong>
                    </div>
                ))}
            </div>

            <ul className="planner-interaction-quality__notes">
                {quality.notes.map((note, index) => (
                    <li key={`planner-interaction-note-${index}`}>{note}</li>
                ))}
            </ul>
        </section>
    );
}

function PlannerAgendaExportPanel({
    agenda,
    copyStatus,
    onCopyText,
    onDownloadText,
    onDownloadJson,
    onPrint
}) {
    return (
        <section className={`planner-agenda-export planner-agenda-export--${agenda.empty ? 'empty' : 'ready'}`} data-planner-agenda-export="copy-download-print" role="status" aria-live="polite">
            <div className="planner-agenda-export__header">
                <div>
                    <h3>Copy or print as text</h3>
                    <p>
                        {agenda.filteredCount} items on {agenda.groupCount} days. For reading only; use the plan file to move your plan.
                    </p>
                </div>
            </div>

            <div className="planner-agenda-export__actions">
                <button type="button" onClick={onCopyText} disabled={agenda.empty}>
                    {copyStatus || 'Copy text'}
                </button>
                <button type="button" onClick={onDownloadText} disabled={agenda.empty}>
                    Download TXT
                </button>
                <button type="button" onClick={onDownloadJson} disabled={agenda.empty}>
                    Download JSON
                </button>
                <button type="button" onClick={onPrint}>
                    Print
                </button>
            </div>
        </section>
    );
}

const CIVIC_UPDATE_LABELS = {
    revised: 'Notice revised',
    reinstated: 'Notice reinstated',
    postponed: 'Notice postponed',
    resolved: 'Notice cancelled or lifted',
};

function civicScheduleLabel(window, timezone) {
    const day = new Intl.DateTimeFormat('en-GB', { timeZone: timezone, day: 'numeric', month: 'short', year: 'numeric' });
    const time = new Intl.DateTimeFormat('en-GB', { timeZone: timezone, hour: '2-digit', minute: '2-digit', timeZoneName: 'short' });
    const startDay = day.format(window.startAt);
    if (window.precision !== 'time') {
        const lastDay = day.format(window.endAt - 1);
        return (startDay === lastDay ? startDay : startDay + ' – ' + lastDay) + ' · time not stated';
    }
    const endDay = day.format(window.endAt);
    return startDay + ' · ' + time.format(window.startAt) + ' – ' +
        (startDay === endDay ? '' : endDay + ' · ') + time.format(window.endAt);
}

function CivicPlanUpdate({ update, detail = false }) {
    if (!update) return null;
    const label = CIVIC_UPDATE_LABELS[update.updateKind];
    return <div className="planner-civic-update">
        <strong>{label}</strong>{' · '}
        <span>{detail ? 'Your saved date, notes and reminders have not changed.' : 'Saved plan unchanged'}</span>
        {detail && (update.impactWindows.length > 0
            ? <ul>{update.impactWindows.map((window, i) =>
                <li key={i}>{civicScheduleLabel(window, update.timezone)}</li>)}</ul>
            : update.updateKind !== 'resolved' && <p>No replacement time was reported.</p>)}
        {detail && <a href={update.url} target="_blank" rel="noopener noreferrer">Open notice update{update.source ? ' · ' + update.source : ''}</a>}
    </div>;
}

function PlannerItemInspectorPanel({ detail, civicUpdate, onClose, onExportCalendar, onRemove, onDone, onEdit, onMove, onShare, inspectorRef }) {
    if (!detail) return null;

    return (
        <aside
            ref={inspectorRef}
            className="planner-inspector"
            data-planner-item-inspector="metadata-actions"
            role="dialog"
            aria-modal="true"
            aria-label="Planner item inspector"
            tabIndex={-1}
            onKeyDown={event => {
                if (event.key === 'Escape') onClose();
            }}
        >
            <div className="planner-inspector__backdrop" onClick={onClose} />
            <section className="planner-inspector__sheet">
                <div className="planner-inspector__header">
                    <div>
                        <h2>{detail.title}</h2>
                        <p>{[plannerDayName(detail.storageDateKey), detail.facts.find(fact => fact.key === 'time')?.value, detail.facts.find(fact => fact.key === 'place')?.value].filter(Boolean).join(' · ')}</p>
                    </div>
                    <button type="button" className="planner-inspector__close" onClick={onClose} aria-label="Close inspector">
                        ✕
                    </button>
                </div>

                <CivicPlanUpdate update={civicUpdate} detail />

                <div className="planner-inspector__actions">
                    <button type="button" onClick={() => onDone(detail)}>{detail.done ? 'Mark as not done' : 'Mark as done'}</button>
                    <button type="button" onClick={() => onEdit(detail)}>Edit</button>
                    <button type="button" onClick={() => onExportCalendar(detail)}>
                        {civicUpdate ? 'Export saved calendar entry' : 'Export calendar'}
                    </button>
                    {onShare && <button type="button" onClick={() => onShare(detail)}>Copy to shared plan</button>}
                    <button type="button" className="planner-inspector__danger" onClick={() => onRemove(detail)}>
                        Remove item
                    </button>
                </div>
                <p className="nw-reminder-note">Export calendar: {REMINDER_TEXT}.</p>

                <h3>Move to another day</h3>
                <DayPicker label="Move to another day" current={detail.storageDateKey} onPick={day => onMove(detail, day)} />

                <h3>Details</h3>
                {detail.description && <p>{detail.description}</p>}
                <dl className="planner-inspector__facts">
                    {detail.facts.filter(fact => fact.key !== 'link').map(fact => (
                        <React.Fragment key={fact.key}><dt>{fact.label}</dt><dd>{fact.value}</dd></React.Fragment>
                    ))}
                </dl>
                {detail.hasLink && (
                    <a className="planner-inspector__link" href={detail.link} target="_blank" rel="noopener noreferrer">
                        Open source link
                    </a>
                )}
            </section>
        </aside>
    );
}

function PlannerEvidencePanel({ evidence }) {
    if (!evidence) return null;

    return (
        <section className={`planner-evidence planner-evidence--${evidence.status}`} data-planner-evidence="planner-readiness">
            <div className="planner-evidence__header">
                <div>
                    <h2>{evidence.title}</h2>
                    <p>
                        {evidence.totalItems} saved items on {evidence.dateGroupCount} days.
                    </p>
                </div>
                <div className="planner-evidence__score">
                    <span>Saved</span>
                    <strong>{evidence.totalItems}</strong>
                </div>
            </div>

            <div className="planner-evidence__grid">
                <div className="planner-evidence__tile"><span>Today</span><strong>{evidence.todayCount}</strong></div>
                <div className="planner-evidence__tile"><span>Next 7 days</span><strong>{evidence.next7DaysCount}</strong></div>
                <div className="planner-evidence__tile"><span>Past</span><strong>{evidence.overdueCount}</strong></div>
                <div className="planner-evidence__tile"><span>No date</span><strong>{evidence.undatedCount}</strong></div>
                <div className="planner-evidence__tile"><span>Days used</span><strong>{evidence.dateGroupCount}</strong></div>
                <div className="planner-evidence__tile"><span>Categories</span><strong>{evidence.categoryCount}</strong></div>
            </div>

            {evidence.categoryCounts.length > 0 && (
                <div className="planner-evidence__chips">
                    {evidence.categoryCounts.slice(0, 8).map(category => (
                        <span key={category.key}>{category.key} × {category.count}</span>
                    ))}
                </div>
            )}

            {evidence.upcomingItems.length > 0 && (
                <div className="planner-evidence__upcoming">
                    <div className="planner-evidence__section-title">Next 7 days</div>
                    {evidence.upcomingItems.map(item => (
                        <article key={item.id} className="planner-evidence__upcoming-item">
                            <span>{item.displayDate}</span>
                            <strong>{item.title}</strong>
                            <em>{item.category}</em>
                        </article>
                    ))}
                </div>
            )}

            <details className="planner-evidence__details">
                <summary>Planner notes</summary>
                <ul>
                    {evidence.notes.map((note, index) => (
                        <li key={`planner-note-${index}`}>{note}</li>
                    ))}
                </ul>
            </details>
        </section>
    );
}

// One planned item. Swipe right marks it done and swipe left opens move and
// remove. The same actions are buttons, and Delete removes a focused item.
function SwipeableItem({ item, dateKey, onRemove, onDone, selectable, selected, onSelectionToggle, onInspect, onExportCalendar, draggable, onDragStart, onDragEnd }) {
    const inspect = () => onInspect?.(item, dateKey);
    const handlers = useSwipeAction({ onSwipeRight: () => onDone?.(item), onSwipeLeft: inspect, onLongPress: inspect });
    const details = [item.time, item.place, item.category?.replace(/_/g, ' ')].filter(Boolean).join(' · ');
    const onKeyDown = event => {
        if (event.key === 'Delete' && !event.target.matches('input')) onRemove(item, dateKey);
    };

    return (
        <div className="nw-swipe" draggable={draggable} onDragStart={event => onDragStart?.(event, { kind: 'item', item })} onDragEnd={onDragEnd} onKeyDown={onKeyDown}>
            <span className="nw-swipe__hint nw-swipe__hint--right" aria-hidden="true">{item.done ? 'Not done' : '✓ Done'}</span>
            <span className="nw-swipe__hint nw-swipe__hint--left" aria-hidden="true">Move or remove</span>
            <article className={`nw-swipe-card nw-plan-item${item.done ? ' nw-plan-item--done' : ''}`} {...handlers}>
                {selectable ? <input
                    className="planner-item-select"
                    type="checkbox"
                    checked={selected}
                    onChange={() => onSelectionToggle?.(item)}
                    aria-label={`Select ${item.title}`}
                /> : <button type="button" className="nw-icon-btn nw-plan-item__done" aria-pressed={Boolean(item.done)} aria-label={`Mark ${item.title} as done`} title={item.done ? 'Mark as not done' : 'Mark as done'} onClick={() => onDone?.(item)}><span aria-hidden="true">✓</span></button>}
                <div className="nw-plan-item__body">
                    {item.link
                        ? <a href={item.link} target="_blank" draggable="false" rel="noopener noreferrer">{item.title}</a>
                        : <strong>{item.title}</strong>}
                    {details && <p>{details}</p>}
                    {item.note && <p className="nw-plan-item__note">{item.note}</p>}
                    <CivicPlanUpdate update={item.civicUpdate} />
                </div>
                <div className="nw-plan-item__actions">
                    <button type="button" className="nw-icon-btn ua-plan-action-btn" onClick={() => onExportCalendar?.(item)} title={item.civicUpdate ? 'Add saved date to Calendar' : 'Add to Calendar'}>📅</button>
                    <button type="button" className="nw-icon-btn planner-item-inspect-btn" onClick={inspect} aria-label={`Inspect ${item.title}`} title="Details, edit, move or remove">⋯</button>
                </div>
            </article>
        </div>
    );
}

const DEFAULT_CONTROLS = { query: '', category: 'all', dateWindow: 'all', sortMode: 'date' };

const ALL_IDEAS = { type: 'all', day: 'all' };
const countItems = groups => groups.reduce((sum, group) => sum + group.items.length, 0);

function MyPlannerPage() {
    const shellRuntimeProps = useShellRuntimeProps();
    const {
        undoItem,
        closeUndo,
        plannerControls,
        setPlannerControls,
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
        removeWithUndo,
        undoLastRemove,
        savePlannerItem,
        movePlannerItem,
        togglePlannerDone,
        copyPlannerAgendaText,
        downloadPlannerAgendaTextFile,
        downloadPlannerAgendaJsonFile,
        printPlannerAgenda,
        inspectPlannerItem,
        closePlannerInspector,
        exportInspectedPlannerItem,
        exportPlannerItem,
        removeInspectedPlannerItem,
        togglePlannerSelection,
        selectAllFilteredPlannerItems,
        clearPlannerSelection,
        exportSelectedPlannerItems,
        removeSelectedPlannerItems,
        upAheadSuggestions = [],
        saveUpAheadSuggestion,
        dismissUpAheadSuggestion,
        plannerItemCount,
        plannerImport,
        exportPlannerFile,
        createPlannerShareLink,
        previewPlannerFile,
        applyPlannerImport,
        cancelPlannerImport,
        plannerRecovery,
        plannerRecoveryError,
        recoverOldPlannerEntries,
        restoreRecoveredPlannerEntries,
        downloadPlannerRecovery,
    } = useMyPlannerPageViewModel();

    const { isDesktop } = useMediaQuery();
    // Browser drag and drop needs a mouse; on a touch screen it would fight the long press.
    const canDrag = isDesktop && !window.matchMedia?.('(pointer: coarse)')?.matches;
    const [weekStart, setWeekStart] = useState(undefined);
    const [pickedDay, setPickedDay] = useState('');
    const [searching, setSearching] = useState(false);
    const [tab, setTab] = useState('week');
    const [ideaFilter, setIdeaFilter] = useState(ALL_IDEAS);
    const [form, setForm] = useState(null);
    const [transferOpen, setTransferOpen] = useState(false);
    const [accountOpen, setAccountOpen] = useState(false);
    const [ideaMenu, setIdeaMenu] = useState(null);
    const [dragged, setDragged] = useState(null);
    const [shared, setShared] = useState({ count: 0, usable: false });
    const [sharedDraft, setSharedDraft] = useState(null);

    const week = useMemo(() => getPlannerWeek(plannerGroups, { weekStart }), [plannerGroups, weekStart]);
    // The other tabs always count from today, also while a later week is open.
    const fromToday = useMemo(() => getPlannerWeek(plannerGroups), [plannerGroups]);
    const selectedDay = week.days.find(day => day.dateKey === pickedDay) || week.days.find(day => day.dateKey === week.firstDay);
    const isEmpty = plannerViewModel.totalCount === 0;
    const planActions = useMemo(() => ({ isPlanned: () => false, openMenu: setIdeaMenu }), []);
    const planIdea = item => saveUpAheadSuggestion(item);

    const goToDay = dateKey => {
        if (dateKey < week.weekStart || dateKey > week.weekEnd) setWeekStart(dateKey);
        setPickedDay(dateKey);
    };
    const closeSearch = () => {
        setSearching(false);
        clearPlannerSelection();
        setPlannerControls(DEFAULT_CONTROLS);
    };
    const startDrag = (event, payload) => {
        event.dataTransfer.effectAllowed = 'move';
        event.dataTransfer.setData('text/plain', payload.item.title);
        setDragged(payload);
    };
    const endDrag = () => setDragged(null);
    const dropOnDay = dateKey => {
        if (dragged?.kind === 'idea') saveUpAheadSuggestion(dragged.item, dateKey);
        else if (dragged && dragged.item.storageDateKey !== dateKey) movePlannerItem(dragged.item, dateKey);
        setDragged(null);
    };
    const inspectorAction = action => (detail, ...rest) => {
        closePlannerInspector();
        action(detail, ...rest);
    };

    const renderItem = (item, dateKey) => (
        <SwipeableItem
            key={item.plannerSelectionKey}
            item={item}
            dateKey={dateKey}
            onRemove={removeWithUndo}
            onDone={togglePlannerDone}
            selectable={searching}
            selected={item.plannerSelected}
            onSelectionToggle={togglePlannerSelection}
            onInspect={inspectPlannerItem}
            onExportCalendar={exportPlannerItem}
            draggable={canDrag && !searching}
            onDragStart={startDrag}
            onDragEnd={endDrag}
        />
    );

    const managedHealth=useManagedHealth();
    usePageHealthAction('planner-detail','Open planner details',()=>setShowDiagnostics(true));
    const plannerHeaderActions = (PlannerAccountIcon || !managedHealth) && <>
        {PlannerAccountIcon && <PlannerAccountIcon onOpen={() => setAccountOpen(true)} />}
        {!managedHealth && <button
            type="button"
            className="planner-diagnostics-trigger"
            onClick={() => setShowDiagnostics(true)}
            title="Planner details"
            aria-label="Open planner details"
        >
            🩺
        </button>}
    </>;

    const ideas = side => <PlannerIdeas items={upAheadSuggestions} onPlan={planIdea} filter={ideaFilter} onFilter={setIdeaFilter} side={side}
        draggable={side && canDrag} onDragStart={startDrag} onDragEnd={endDrag} />;
    const showIdeasFor = day => { setIdeaFilter({ type: 'all', day }); setTab('ideas'); };
    const { later, undated, history } = fromToday;
    const tabs = [
        { id: 'week', label: 'Week', count: countItems(fromToday.days) },
        { id: 'ideas', label: 'Ideas', count: upAheadSuggestions.length },
        { id: 'later', label: 'Later', count: countItems(later) + countItems(undated) },
        { id: 'history', label: 'History', count: countItems(history) },
        ...(SharedPlan ? [{ id: 'shared', label: 'Shared', count: shared.count }] : []),
    ];
    const showShared = tab === 'shared' && !searching;
    const copyToShared = detail => {
        const { raw } = plannerGroups.flatMap(group => group.items).find(item => item.id === detail.id && item.storageDateKey === detail.storageDateKey) || {};
        setSharedDraft({ title: detail.title, date: detail.storageDateKey, link: detail.link, note: raw?.note,
            time: detail.facts.find(fact => fact.key === 'time')?.value, place: detail.facts.find(fact => fact.key === 'place')?.value });
        closeSearch();
        closeUndo();
        setTab('shared');
    };

    return (
        <PlanActionsContext.Provider value={planActions}>
        <div className="page-container nw-themed">
            <Header title="My Planner" actions={plannerHeaderActions} shellRuntimeProps={shellRuntimeProps} />

            {/* DataStateBoundary treatEmptyAsReady={true} — an empty planner is valid content */}
            <main className={`main-content nw-planner${isDesktop ? ' nw-planner--desktop' : ''}`}>
                <PlannerRecoveryNotice recovery={plannerRecovery} error={plannerRecoveryError}
                    onRestore={restoreRecoveredPlannerEntries} onDownload={downloadPlannerRecovery} onRetry={recoverOldPlannerEntries}/>

                {!searching && <PlannerTabs tabs={tabs} active={tab} onSelect={setTab} />}
                {!showShared && <div className="nw-toolbar">
                    <button type="button" className="nw-btn nw-btn--primary" onClick={() => setForm({ date: selectedDay.dateKey })}>+ Add item</button>
                    {!isEmpty && <button type="button" className="nw-btn" aria-expanded={searching} onClick={() => (searching ? closeSearch() : setSearching(true))}>{searching ? 'Close search' : 'Search'}</button>}
                    <button type="button" className="nw-btn" onClick={() => setTransferOpen(true)}>Transfer</button>
                </div>}

                {searching ? <div>
                    <PlannerControlsPanel
                        viewModel={plannerViewModel}
                        controls={plannerControls}
                        onControlsChange={setPlannerControls}
                    />
                    <PlannerBulkActionBar
                        summary={plannerBulkSummary}
                        onSelectAll={selectAllFilteredPlannerItems}
                        onClearSelection={clearPlannerSelection}
                        onExportCalendar={exportSelectedPlannerItems}
                        onRemoveSelected={removeSelectedPlannerItems}
                    />
                    {plannerViewModel.filteredCount === 0 && <div className="nw-empty">
                        <p>No planner items match your filters. Clear the search or change the category or dates.</p>
                    </div>}
                    {plannerGroups.map(group => <section key={group.dateKey} className="nw-day">
                        <header className="nw-day__header"><h3>{plannerDayName(group.dateKey)}</h3></header>
                        {group.items.map(item => renderItem(item, group.dateKey))}
                    </section>)}
                </div> : !showShared && <div id="planner-panel" role="tabpanel" aria-labelledby={`planner-tab-${tab}`}>
                {tab === 'ideas' ? ideas(false) : tab === 'later' ? <>
                    <PlannerGroups title="Later" groups={later} renderItem={renderItem} today={week.today}
                        empty={undated.length ? '' : 'Nothing planned after the next 7 days.'} />
                    <PlannerGroups title="No date" groups={undated} renderItem={renderItem} today={week.today} />
                </> : tab === 'history' ? <PlannerGroups title="History" groups={history} renderItem={renderItem} today={week.today}
                    empty="Past items will appear here. They are never deleted automatically." />
                : isDesktop ? <div className="nw-planner__columns">
                    <div className="nw-planner__plan">
                        <PlannerWeekNav week={week} onWeekStart={setWeekStart} />
                        {isEmpty && <div className="nw-empty"><p>Your planner is empty. Add your own item, or drag an idea onto a day.</p></div>}
                        <PlannerBoard week={week} renderItem={renderItem} onAdd={date => setForm({ date })} onDropDay={dropOnDay} dragging={Boolean(dragged)} />
                    </div>
                    {ideas(true)}
                </div> : <>
                    <PlannerWeekNav week={week} onWeekStart={setWeekStart} />
                    <PlannerWeekStrip week={week} selectedDay={selectedDay.dateKey} onSelect={setPickedDay} />
                    <PlannerDayAgenda day={selectedDay} week={week} renderItem={renderItem} onAdd={date => setForm({ date })} onSelect={goToDay} isEmpty={isEmpty}
                        ideaCount={upAheadSuggestions.filter(item => item.planDate === selectedDay.dateKey).length} onShowIdeas={showIdeasFor} />
                </>}
                </div>}

                {SharedPlan && <div {...(showShared ? { id: 'planner-panel', role: 'tabpanel', 'aria-labelledby': 'planner-tab-shared' } : { hidden: true })}>
                    <Suspense fallback={showShared && <p className="nw-hint">Opening…</p>}>
                        <SharedPlan active={showShared} isDesktop={isDesktop} canDrag={canDrag} itemCard={SwipeableItem} onInfo={setShared}
                            draft={sharedDraft} onDraftDone={() => setSharedDraft(null)} onExportCalendar={exportPlannerItem}
                            onOpen={() => { closeSearch(); setTab('shared'); }} />
                    </Suspense>
                </div>}

                <PlannerItemInspectorPanel
                    detail={inspectedPlannerDetail}
                    civicUpdate={inspectedCivicUpdate}
                    onClose={closePlannerInspector}
                    onExportCalendar={exportInspectedPlannerItem}
                    onRemove={removeInspectedPlannerItem}
                    onDone={inspectorAction(togglePlannerDone)}
                    onEdit={inspectorAction(detail => setForm({ item: detail, date: detail.storageDateKey }))}
                    onMove={inspectorAction(movePlannerItem)}
                    onShare={shared.usable ? inspectorAction(copyToShared) : undefined}
                    inspectorRef={plannerInspectorRef}
                />

                {showDiagnostics && (
                    <aside className="planner-inspector" role="dialog" aria-modal="true" aria-label="Planner details">
                        <div className="planner-inspector__backdrop" onClick={() => setShowDiagnostics(false)} />
                        <section className="planner-inspector__sheet">
                            <div className="planner-inspector__header">
                                <h2>Planner details</h2>
                                <button type="button" className="planner-inspector__close" onClick={() => setShowDiagnostics(false)} aria-label="Close details">✕</button>
                            </div>
                            <PlannerEvidencePanel evidence={plannerEvidence} />
                            <PlannerInteractionQualityPanel quality={plannerInteractionQuality} />
                            <PlannerStateHygienePanel hygiene={plannerStateHygiene} />
                        </section>
                    </aside>
                )}

                {form && <PlannerItemForm item={form.item} date={form.date} onSave={savePlannerItem} onClose={() => setForm(null)} />}
                {ideaMenu && <PlanChoiceSheet item={ideaMenu} onPickDay={saveUpAheadSuggestion} onDismiss={dismissUpAheadSuggestion} onClose={() => setIdeaMenu(null)} />}
                {transferOpen && !plannerImport && <PlannerTransferSheet itemCount={plannerItemCount} onExportFile={exportPlannerFile}
                    onCreateLink={createPlannerShareLink} onImportFile={previewPlannerFile} onClose={() => setTransferOpen(false)} hint={accountTransferHint()}>
                    {PlannerAccountEntry && <PlannerAccountEntry onOpen={() => { setTransferOpen(false); setAccountOpen(true); }} />}
                    <PlannerAgendaExportPanel
                        agenda={plannerAgendaExport}
                        copyStatus={plannerAgendaCopyStatus}
                        onCopyText={copyPlannerAgendaText}
                        onDownloadText={downloadPlannerAgendaTextFile}
                        onDownloadJson={downloadPlannerAgendaJsonFile}
                        onPrint={printPlannerAgenda}
                    />
                </PlannerTransferSheet>}
                {PlannerAccount && (accountOpen || hasPlannerAccount()) && <Suspense fallback={null}>
                    <PlannerAccount open={accountOpen} onOpen={() => setAccountOpen(true)} onClose={() => setAccountOpen(false)} onDownload={exportPlannerFile} />
                </Suspense>}
                {plannerImport && <PlannerImportPreview preview={plannerImport} onApply={() => { applyPlannerImport(); setTransferOpen(false); }} onCancel={cancelPlannerImport} />}

                <ActionToast toast={undoItem && { ...undoItem, canUndo: Boolean(undoItem.undo) }} onUndo={undoLastRemove} onClose={closeUndo} />
            </main>
        </div>
        </PlanActionsContext.Provider>
    );
}

export default MyPlannerPage;
