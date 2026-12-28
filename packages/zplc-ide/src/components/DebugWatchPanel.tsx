/**
 * @file DebugWatchPanel.tsx
 * @brief Debug Watch Panel using IDE Store hooks
 *
 * A simpler watch panel that integrates with the useIDEStore
 * debug state and useDebugValues hooks. This provides a clean
 * interface for the IDE's debug panel.
 */

import { useId, useMemo, useRef, useState } from 'react';
import { Plus, Search, X, Trash2, Eye, AlertTriangle, LoaderCircle } from 'lucide-react';
import { SIGNAL_TEXT_CLASS, signalTone } from '../theme/signalTone';
import { useIDEStore } from '../store/useIDEStore';
import { buildDebugWatchRows, type WatchRowError } from './debugWatchRows';
import { fitsString, WATCH_FORCE_STATE, type WatchVariable } from '../runtime/debugAdapter';
import { confirmForce, confirmForceChange, confirmRelease, confirmReleaseAll, proceedAfterConfirmation } from './physicalActions';
import {
  completeWatchSymbols,
  formatWatchValue,
  parseWatchDraft,
  sortWatchRows,
  WATCH_FORMATS,
  WATCH_FORMAT,
  type WatchFormat,
  type WatchSortDirection,
  type WatchSortKey,
} from './watchTable';
import { watchOwnerPath } from '../runtime/faceplateState';
import { canEditWatchValue, canReleaseForces, canToggleForce, resolveWatchCommitAction, WATCH_COMMIT_ACTION } from './debugWatchPanelLogic';
import { Button, Checkbox, IconButton, Select, TextField, Tooltip } from '../ui';
import { useT } from '../i18n';
import { useVmInfo } from '../store/vmInfo';
import { lookUpWatch } from '../commands/bind/find';
import { announce } from '../utils/announce';
import { PanelEmptyState } from './panelStates';
import { HeldMark } from './HeldMark';
import { placeForceText } from '../runtime/forceText';
import { refusalText } from '../runtime/refusalText';
import { WriteNotSentError, alsoHeldBy, forcesOn, heldVariables, samePoint } from '../runtime/sharedByte';
import type { DebugController } from '../hooks/useDebugController';
import { BOARD_PROBLEM_KEY, BoardProgramMismatchError } from '../hooks/boardForceGuard';
import { boardMapProblem, useBoardProgram, type BoardProgramState } from '../store/boardProgram';

/** What the force checkbox of a row says when the pointer or the focus is on it. */
function forceHint(
  t: ReturnType<typeof useT>['t'],
  state: string | undefined,
  forcesUnconfirmed: boolean,
  forceable: boolean,
  boardHint: string | null,
): string {
  if (forcesUnconfirmed) return t('workbench.watch.forceUnconfirmed');
  if (state === WATCH_FORCE_STATE.FORCED) return t('panel.watch.forceHint.forced');
  if (boardHint !== null) return boardHint;
  if (!forceable) return t('panel.watch.forceHint.waiting');
  return t('panel.watch.forceHint.force');
}

/** Why a row has no value, in the language of the interface. */
function rowErrorText(t: ReturnType<typeof useT>['t'], error: WatchRowError, path: string): string {
  if (error === 'notFound') return t('panel.watch.error.notFound', { path });
  return t(error === 'noPath' ? 'panel.watch.error.noPath' : 'panel.watch.error.noDebugMap');
}

/**
 * Format address for display
 */
function formatAddress(address: number | null): string {
  if (address === null) return '---';
  return `0x${address.toString(16).padStart(4, '0').toUpperCase()}`;
}

type SetValueFn = DebugController['setValue'];

type ToggleForceValueFn = DebugController['toggleForceValue'];

/** Shows a message when it appears: the row that failed can lie far below it. One function, so a later render does not scroll again. */
const reveal = (element: HTMLElement | null) => {
  element?.scrollIntoView?.({ block: 'nearest' });
};

interface DebugWatchPanelProps {
  setValue?: SetValueFn;
  toggleForceValue?: ToggleForceValueFn;
  clearAllForcedValues?: () => Promise<void>;
  hasActiveSerialSession?: boolean;
  /** Rows the plant feeds (PLS-007): read-only until forced, marked "from the plant". See `plantFedPaths`. */
  plantFed?: ReadonlySet<string>;
}

/** Inline editor state — only one cell editable at a time */
interface EditingCell {
  path: string;
  address: number;
  type: WatchVariable['type'];
  maxLength?: number;
  draft: string;
}

type SortState = { key: WatchSortKey | null; direction: WatchSortDirection };

/** A column header that sorts: ascending, then descending, then the order the variables were added. */
function SortHeader({
  column,
  label,
  sort,
  setSort,
  t,
  className = '',
}: {
  column: WatchSortKey;
  label: string;
  sort: SortState;
  setSort: (next: SortState) => void;
  t: ReturnType<typeof useT>['t'];
  className?: string;
}): React.ReactElement {
  const active = sort.key === column;
  const next = (): SortState =>
    !active
      ? { key: column, direction: 'asc' }
      : sort.direction === 'asc'
        ? { key: column, direction: 'desc' }
        : { key: null, direction: 'asc' };
  return (
    <th
      className={`px-3 py-1.5 font-medium ${className}`}
      aria-sort={active ? (sort.direction === 'asc' ? 'ascending' : 'descending') : 'none'}
    >
      <Button
        variant="ghost"
        size="sm"
        className="uppercase tracking-wide"
        aria-label={t('panel.watch.sort', { column: label })}
        onClick={() => setSort(next())}
      >
        {label}
        {active ? (sort.direction === 'asc' ? ' \u2191' : ' \u2193') : ''}
      </Button>
    </th>
  );
}

/**
 * Debug Watch Panel Component
 */
export function DebugWatchPanel({
  setValue,
  toggleForceValue,
  clearAllForcedValues,
  hasActiveSerialSession = false,
  plantFed,
}: DebugWatchPanelProps): React.ReactElement {
  const { t, tn } = useT();
  const boardHintId = useId();
  const [newVarInput, setNewVarInput] = useState('');
  const [showAddForm, setShowAddForm] = useState(false);
  const [editing, setEditing] = useState<EditingCell | null>(null);
  const [releaseBusy, setReleaseBusy] = useState(false);
  const [releaseError, setReleaseError] = useState<string | null>(null);
  const [forceChangeError, setForceChangeError] = useState<string | null>(null);
  const [format, setFormat] = useState<WatchFormat>(WATCH_FORMAT.AUTO);
  const [sort, setSort] = useState<{ key: WatchSortKey | null; direction: WatchSortDirection }>({ key: null, direction: 'asc' });
  // values typed ahead and not written yet (IDE-019): the user writes them all with one explicit action
  const [prepared, setPrepared] = useState<Map<string, EditingCell & { value: number | boolean | string }>>(new Map());
  const inputRef = useRef<HTMLInputElement>(null);
  const addButtonRef = useRef<HTMLButtonElement>(null);

  // Get debug state from store
  const debugMode = useIDEStore((state) => state.debug.mode);
  const faulted = useVmInfo()?.fault !== undefined;
  const isPolling = useIDEStore((state) => state.debug.isPolling);
  const debugMap = useIDEStore((state) => state.debug.debugMap);
  const liveValues = useIDEStore((state) => state.debug.liveValues);
  const forcedValues = useIDEStore((state) => state.debug.forcedValues);
  const forcesUnconfirmed = useIDEStore((state) => state.debug.forcesUnconfirmed);
  const boardProblem = useBoardProgram((state: BoardProgramState) =>
    hasActiveSerialSession ? boardMapProblem(state, state.session, debugMap) : null,
  );
  const boardBlocksForce = hasActiveSerialSession && debugMap !== null && boardProblem !== null;
  const boardHint = boardBlocksForce && boardProblem !== null ? t(BOARD_PROBLEM_KEY[boardProblem]) : null;
  const watchVariables = useIDEStore((state) => state.debug.watchVariables);
  const addWatch = useIDEStore((state) => state.addWatchVariable);
  const removeWatch = useIDEStore((state) => state.removeWatchVariable);
  const clearAll = useIDEStore((state) => state.clearWatchVariables);
  // the panel renders at every reading: the candidates are worked out when the program or the typed text changes, not then
  const symbols = useMemo(() => (showAddForm ? completeWatchSymbols(debugMap, newVarInput) : []), [showAddForm, debugMap, newVarInput]);
  const variables = sortWatchRows(
    buildDebugWatchRows(watchVariables, debugMap, liveValues, forcedValues, isPolling),
    sort.key,
    sort.direction,
  );
  const hasForceEvidence = forcedValues.size > 0 || forcesUnconfirmed;
  const controlsBlocked = debugMode === 'none' || forcesUnconfirmed;
  const releaseEnabled = canReleaseForces(hasActiveSerialSession || debugMode === 'simulation', hasForceEvidence, releaseBusy);
  // Only a real device is asked before a force changes (UX-020); a simulation has nothing physical to protect.
  const device = hasActiveSerialSession ? 'hardware' : 'simulate';
  /** A plant-fed row is set by the plant, so it takes a value only once forced (PLS-007, LNK-006). */
  // A row is the variable it resolves to (the first program that declares the name), so the plant and a force that are kept
  // under the qualified path (the faceplate's) apply to it.
  const fedRow = (path: string) => plantFed?.has(watchOwnerPath(debugMap, path)) === true;
  const forcedRow = (path: string) =>
    (forcedValues.get(path) ?? forcedValues.get(watchOwnerPath(debugMap, path)))?.state === WATCH_FORCE_STATE.FORCED;
  const plantOwns = (path: string) => fedRow(path) && !forcedRow(path);

  // Handle adding a new watch variable
  const handleAddVariable = () => {
    const varPath = newVarInput.trim();
    if (!varPath) return;

    addWatch(varPath);
    announce(t('workbench.watch.added', { path: varPath }));
    closeAddForm();
  };

  /** The field leaves the page with the form, so the focus goes back to the control that opened it (UX-025, UX-028). */
  const closeAddForm = () => {
    setNewVarInput('');
    setShowAddForm(false);
    requestAnimationFrame(() => addButtonRef.current?.focus());
  };

  // Handle key press in "add variable" input
  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      handleAddVariable();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      closeAddForm();
    }
  };

  // Begin editing a value cell on double-click
  const handleValueDoubleClick = (
    path: string,
    address: number | null,
    type: WatchVariable['type'] | undefined,
    currentValue: number | boolean | string | undefined,
    maxLength?: number,
  ) => {
    const row = variables.find((entry) => entry.path === path)?.result;
    if (address === null || !type || controlsBlocked || boardBlocksForce || plantOwns(path) || row?.aggregate || row?.heldBy) return;

    const forceState = row?.forceEntry?.state;
    const action = resolveWatchCommitAction(forceState, hasActiveSerialSession);
    if (!canEditWatchValue(action, Boolean(setValue), Boolean(toggleForceValue))) return;

    const draft = currentValue === undefined ? '' : typeof currentValue === 'boolean' ? (currentValue ? '1' : '0') : String(currentValue);

    setEditing({ path, address, type, maxLength, draft });
    requestAnimationFrame(() => {
      inputRef.current?.focus();
      inputRef.current?.select();
    });
  };

  const parseDraftValue = parseWatchDraft;

  /** What went wrong with a change: nothing was sent and why, or the runtime did not confirm it. */
  const showChangeError = (error: unknown) =>
    setForceChangeError(
      error instanceof BoardProgramMismatchError
        ? t(BOARD_PROBLEM_KEY[error.problem])
        : error instanceof WriteNotSentError
          ? refusalText(error, t)
          : t('panel.watch.forceChangeUnconfirmed'),
    );

  /** A text longer than its STRING is not written nor cut: the row stays open with the reason. */
  const refusesText = (value: number | boolean | string | null, maxLength: number | undefined): boolean => {
    if (typeof value !== 'string' || maxLength === undefined || fitsString(value, maxLength)) return false;
    setForceChangeError(t('panel.watch.textTooLong', { max: maxLength }));
    return true;
  };

  /** Write one value the way the row allows: a set, or a change of the force it holds. Errors become the force-change error. */
  const commitValue = async (cell: EditingCell, coerced: number | boolean | string): Promise<void> => {
    if (plantOwns(cell.path)) return;
    const row = variables.find((entry) => entry.path === cell.path)?.result;
    const action = resolveWatchCommitAction(row?.forceEntry?.state, hasActiveSerialSession);
    if (!canEditWatchValue(action, Boolean(setValue), Boolean(toggleForceValue))) return;
    try {
      if (action === WATCH_COMMIT_ACTION.UPDATE_FORCE) {
        if (!toggleForceValue) return;
        if (!(await proceedAfterConfirmation(device, () => confirmForceChange(cell.path, coerced)))) return;
        await toggleForceValue(cell.path, cell.address, coerced, cell.type, true, cell.maxLength, row?.bitOffset);
      } else {
        if (!setValue) return;
        await setValue(cell.address, coerced, cell.type, cell.maxLength, row?.bitOffset);
      }
    } catch (error) {
      showChangeError(error);
    }
  };

  const handleWritePrepared = async () => {
    const entries = [...prepared.values()];
    setPrepared(new Map());
    // once for the whole group: a write that works must not hide that an earlier one failed
    setForceChangeError(null);
    for (const entry of entries) await commitValue(entry, entry.value);
  };

  // Catches its own errors and shows them as the force-change error; the input starts it with `void`.
  const handleSetKeyDown = async (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!editing || forcesUnconfirmed) return;

    if (e.key === 'Enter') {
      e.preventDefault();
      const coerced = parseDraftValue(editing.draft.trim(), editing.type);
      if (coerced === null) {
        setEditing(null);
        return;
      }
      if (refusesText(coerced, editing.maxLength)) return;
      if (e.shiftKey) {
        // Shift+Enter prepares the value; "Write prepared values" writes it
        setPrepared((prev) => new Map(prev).set(editing.path, { ...editing, value: coerced }));
        setEditing(null);
        return;
      }
      setForceChangeError(null);
      await commitValue(editing, coerced);
      setEditing(null);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      setEditing(null);
    }
  };

  const handleForceToggle = async (
    path: string,
    address: number | null,
    type: WatchVariable['type'] | undefined,
    currentValue: number | boolean | string | null,
    nextForced: boolean,
    maxLength?: number,
  ) => {
    if (!toggleForceValue || address === null || !type || controlsBlocked) {
      return;
    }

    const draftValue = editing?.path === path ? parseDraftValue(editing.draft.trim(), editing.type) : currentValue;

    // Forcing holds a value, so it needs one; releasing a force never does.
    if (!canToggleForce(nextForced, draftValue !== null)) {
      return;
    }
    if (nextForced && refusesText(draftValue, maxLength)) return;

    setForceChangeError(null);
    const row = variables.find((entry) => entry.path === path)?.result;
    const bitOffset = row?.bitOffset;
    const point = { address, size: row?.size ?? 1, ...(bitOffset === undefined ? {} : { bitOffset }) };
    // The variables that this force holds besides its own, or that its release lets go of; and the forces that keep the byte after it.
    const others = [...forcedValues.values()].filter((entry) => !samePoint(entry, point));
    const sharing = alsoHeldBy(point, debugMap, others);
    const heldBy = forcesOn(point, others).holders.map((entry) => entry.path);
    try {
      const goAhead = nextForced
        ? await proceedAfterConfirmation(device, () => confirmForce(path, draftValue, sharing))
        : await proceedAfterConfirmation(device, () => confirmRelease(path, { heldBy, freed: sharing }));
      if (!goAhead) return;
      await toggleForceValue(path, address, draftValue, type, nextForced, maxLength, bitOffset);
    } catch (error) {
      showChangeError(error);
    }
  };

  const handleReleaseAllForces = async () => {
    if (!clearAllForcedValues || !releaseEnabled) return;
    if (!(await proceedAfterConfirmation(device, confirmReleaseAll))) return;
    setReleaseBusy(true);
    setReleaseError(null);
    try {
      await clearAllForcedValues();
    } catch {
      setReleaseError(t('panel.watch.releaseUnconfirmed'));
    } finally {
      setReleaseBusy(false);
    }
  };

  const forceExplanation = forcesUnconfirmed
    ? t('workbench.watch.mayRetain')
    : t(`workbench.watch.remainActive.${hasActiveSerialSession ? 'board' : 'simulation'}`);

  const heldToo = useMemo(() => heldVariables(debugMap, forcedValues.values()), [debugMap, forcedValues]);
  const placeForce = placeForceText([...forcedValues.keys()]);

  // Status indicator color
  const statusColor =
    debugMode === 'none'
      ? 'bg-[var(--color-status-stopped)]'
      : isPolling
        ? 'bg-[var(--color-status-running)]'
        : 'bg-[var(--color-status-warning)]';

  return (
    // At least the height of the tab, and taller when it needs: the tab scrolls, so the force banner never squeezes the list (F-092)
    <div className="flex flex-col min-h-full bg-[var(--color-surface-800)] text-sm">
      {/* Header */}
      <div className="flex items-center justify-between px-3 py-2 bg-[var(--color-surface-700)] border-b border-[var(--color-surface-600)]">
        <div className="flex items-center gap-2">
          <Eye size={14} className="text-[var(--color-surface-300)]" />
          <span className="font-medium text-[var(--color-surface-100)]">{t('workbench.watch.title')}</span>
          <span
            role="img"
            aria-label={t('workbench.watch.debugMode', { mode: debugMode })}
            className={`w-2 h-2 rounded-full ${statusColor}`}
          />
        </div>
        <div className="flex items-center gap-1">
          <Select
            aria-label={t('panel.watch.format')}
            value={format}
            onChange={(e) => setFormat(e.target.value as WatchFormat)}
            className="w-auto text-[11px]"
          >
            {WATCH_FORMATS.map((entry) => (
              <option key={entry} value={entry}>
                {t(`panel.watch.format.${entry}`)}
              </option>
            ))}
          </Select>
          <IconButton
            ref={addButtonRef}
            label={t('workbench.watch.addVariable')}
            variant="ghost"
            size="sm"
            icon={<Plus size={14} />}
            onClick={() => setShowAddForm(!showAddForm)}
          />
          {variables.length > 0 && (
            <IconButton label={t('workbench.watch.clearAll')} variant="ghost" size="sm" icon={<Trash2 size={14} />} onClick={clearAll} />
          )}
        </div>
      </div>

      {forceChangeError && (
        <div
          ref={reveal}
          role="alert"
          className={
            'mx-3 mt-2 rounded border border-[var(--color-accent-red)]/60 bg-[var(--color-accent-red)]/10 px-2 py-1.5 text-xs ' +
            'text-[var(--color-surface-100)]'
          }
        >
          {forceChangeError}
        </div>
      )}

      {boardBlocksForce && (
        <span id={boardHintId} className="ui-visually-hidden">
          {boardHint}
        </span>
      )}

      {faulted && (
        <p role="status" className="mx-3 mt-2 border-l-2 border-[var(--signal-fault-border)] px-2 text-xs text-[var(--color-surface-100)]">
          {t('fault.lastValues')}
        </p>
      )}

      {/* The strip of the forces keeps its place and its height while forces come and go, so no row moves under the pointer; it sticks to
          the top of the tab, above the head of the table. What holds a force is said under the table, where it pushes nothing. */}
      {(variables.length > 0 || hasForceEvidence) && (
        <div
          key={forcesUnconfirmed ? 'unconfirmed' : 'known'}
          data-forces
          className={`sticky top-0 z-10 flex min-h-9 items-center gap-2 border-b px-3 text-xs ${
            forcesUnconfirmed
              ? 'border-[var(--color-accent-yellow)] bg-[var(--color-surface-700)] py-1 text-[var(--color-surface-100)]'
              : 'border-[var(--color-surface-600)] bg-[var(--color-surface-700)] text-[var(--color-surface-200)]'
          }`}
          // no live region: the announcer says each change of the forces (useStatusAnnouncements), and this would repeat it with its button
        >
          {hasForceEvidence ? (
            <>
              <AlertTriangle size={16} className="shrink-0 text-[var(--color-accent-yellow)]" aria-hidden="true" />
              <p className={`min-w-0 flex-1 font-semibold ${forcesUnconfirmed ? '' : 'truncate'}`}>
                {forcesUnconfirmed ? t('workbench.watch.forceUnconfirmed') : tn('workbench.watch.activeForces', forcedValues.size)}
                {/* in the strip, which has its place already: no row moves and nothing is covered, however often a force changes */}
                {heldToo.length > 0 && (
                  <span data-held-too className="ml-3 font-normal text-[var(--color-accent-yellow)]">
                    {t('forceByte.alsoHeldNames', { names: heldToo.join(', ') })}
                  </span>
                )}
                <span className="ui-visually-hidden"> {forceExplanation}</span>
              </p>
              {releaseError && (
                <span role="alert" className="text-[11px] text-[var(--color-accent-yellow)]">
                  {releaseError}
                </span>
              )}
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  void handleReleaseAllForces();
                }}
                disabled={!clearAllForcedValues || !releaseEnabled}
                className="shrink-0 motion-reduce:transition-none"
              >
                {releaseBusy && <LoaderCircle size={12} className="animate-spin motion-reduce:animate-none" aria-hidden="true" />}
                {t('workbench.watch.releaseAll')}
              </Button>
            </>
          ) : (
            // the release is announced on its own (useStatusAnnouncements): this only fills the strip
            <span aria-hidden="true" className="text-[var(--text-tertiary)]">
              {t('workbench.inspector.noForces')}
            </span>
          )}
        </div>
      )}

      {/* Add Form */}
      {showAddForm && (
        <div className="flex items-center gap-2 px-3 py-2 bg-[var(--color-surface-700)] border-b border-[var(--color-surface-600)]">
          <TextField
            list="watch-symbols"
            value={newVarInput}
            onChange={(e) => setNewVarInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={t('workbench.watch.pathPlaceholder')}
            className="flex-1"
            autoFocus
            aria-label={t('workbench.watch.pathPlaceholder')}
          />
          <datalist id="watch-symbols">
            {symbols.map((symbol) => (
              <option key={symbol} value={symbol} />
            ))}
          </datalist>
          <Button variant="primary" size="sm" onClick={handleAddVariable}>
            {t('workbench.watch.add')}
          </Button>
          <IconButton
            label={t('workbench.watch.closeForm')}
            variant="ghost"
            size="sm"
            icon={<X size={14} />}
            onClick={() => {
              setShowAddForm(false);
              setNewVarInput('');
            }}
          />
        </div>
      )}

      {prepared.size > 0 && (
        <div className="flex items-center gap-2 px-3 py-2 bg-[var(--color-surface-700)] border-b border-[var(--color-surface-600)] text-xs">
          <span className="flex-1">{t('panel.watch.prepared.count', { count: prepared.size })}</span>
          <Button
            variant="primary"
            size="sm"
            disabled={controlsBlocked || boardBlocksForce}
            onClick={() => {
              void handleWritePrepared();
            }}
          >
            {t('panel.watch.prepared.write')}
          </Button>
          <Button variant="secondary" size="sm" onClick={() => setPrepared(new Map())}>
            {t('panel.watch.prepared.discard')}
          </Button>
        </div>
      )}

      {/* Variable List */}
      {/* no scrolling box of its own: the tab scrolls, so the sticky head of the table sticks under the strip of the forces */}
      <div className="flex-1">
        {variables.length === 0 ? (
          <PanelEmptyState
            title={t('panel.watch.empty.title')}
            description={t('panel.watch.empty.description')}
            actionLabel={t('panel.watch.empty.action')}
            onAction={() => setShowAddForm(true)}
            region="watch"
          />
        ) : (
          <table className="w-full">
            <thead className="sticky top-9 bg-[var(--color-surface-700)]">
              <tr className="text-left text-[11px] text-[var(--text-tertiary)] uppercase tracking-wide">
                <SortHeader column="name" label={t('panel.watch.col.name')} sort={sort} setSort={setSort} t={t} />
                <SortHeader column="value" label={t('panel.watch.col.value')} sort={sort} setSort={setSort} t={t} />
                <th className="px-3 py-1.5 font-medium w-16">{t('workbench.watch.force')}</th>
                <SortHeader column="type" label={t('panel.watch.col.type')} sort={sort} setSort={setSort} t={t} className="w-20" />
                <SortHeader column="address" label={t('panel.watch.col.address')} sort={sort} setSort={setSort} t={t} className="w-16" />
                <th className="w-8"></th>
              </tr>
            </thead>
            <tbody>
              {variables.map(({ path, result }) => {
                const action = resolveWatchCommitAction(result.forceEntry?.state, hasActiveSerialSession);
                const forceable = canToggleForce(!result.forced, result.value !== null || editing?.path === path);
                // A release of a force that ZPLC shows is never refused; only forcing or changing one needs the build of the map.
                const forceBlocked = boardBlocksForce && !result.forced;
                const valueEditable =
                  result.address !== null &&
                  !result.aggregate &&
                  !result.heldBy &&
                  !controlsBlocked &&
                  !boardBlocksForce &&
                  !plantOwns(path) &&
                  canEditWatchValue(action, Boolean(setValue), Boolean(toggleForceValue));

                return (
                  <tr key={path} className="border-t border-[var(--color-surface-700)] hover:bg-[var(--color-surface-700)]/50">
                    <td className="px-3 py-1.5 font-mono text-[var(--color-surface-200)]">{path}</td>
                    <td
                      className="px-3 py-1.5 font-mono ui-tabular"
                      aria-describedby={boardBlocksForce ? boardHintId : undefined}
                      onDoubleClick={() =>
                        handleValueDoubleClick(
                          path,
                          result.address,
                          (result.type as WatchVariable['type'] | undefined) ?? undefined,
                          result.value ?? undefined,
                          result.maxLength,
                        )
                      }
                    >
                      {editing?.path === path ? (
                        <TextField
                          aria-label={t('workbench.watch.newValue', { path })}
                          ref={inputRef}
                          value={editing.draft}
                          onChange={(e) => setEditing((prev) => (prev ? { ...prev, draft: e.target.value } : null))}
                          onKeyDown={(event) => {
                            void handleSetKeyDown(event);
                          }}
                          onBlur={() => setEditing(null)}
                          className="w-full"
                        />
                      ) : result.aggregate ? (
                        <span className="font-sans text-xs text-[var(--color-surface-400)]">
                          {result.member
                            ? t('panel.watch.members', { path: result.member })
                            : t('console.watchNotRead', { type: result.type ?? '' })}
                        </span>
                      ) : result.loading ? (
                        <span className="text-[var(--color-surface-400)]">...</span>
                      ) : result.error ? (
                        <Tooltip content={rowErrorText(t, result.error, path)}>
                          <span tabIndex={0} className={`${SIGNAL_TEXT_CLASS.fault} text-xs`}>
                            {result.exists ? '???' : t('workbench.watch.notAvailable')}
                          </span>
                        </Tooltip>
                      ) : (
                        <span
                          className={`${SIGNAL_TEXT_CLASS[signalTone(result)]} ${result.forced ? 'font-semibold' : ''} ${
                            valueEditable ? 'cursor-pointer hover:underline decoration-dotted underline-offset-2' : ''
                          }`}
                          data-forced={result.forced ? 'true' : 'false'}
                          data-forced-label={t('panel.watch.forcedSuffix')}
                          aria-disabled={boardBlocksForce ? true : undefined}
                          tabIndex={valueEditable ? 0 : undefined}
                          onKeyDown={
                            valueEditable
                              ? (e) => {
                                  if (e.key === 'Enter' || e.key === 'F2') {
                                    e.preventDefault();
                                    handleValueDoubleClick(
                                      path,
                                      result.address,
                                      (result.type as WatchVariable['type'] | undefined) ?? undefined,
                                      result.value ?? undefined,
                                      result.maxLength,
                                    );
                                  }
                                }
                              : undefined
                          }
                        >
                          {formatWatchValue(result.value, result.type, format)}
                        </span>
                      )}
                      <HeldMark names={result.heldBy} />
                      {fedRow(path) && (
                        <Tooltip content={t('u3Faceplate.fromPlantHint')}>
                          <span tabIndex={0} className="ml-2 text-[11px] text-[var(--color-accent-yellow)]" data-from-plant="true">
                            {t('u3Faceplate.fromPlant')}
                          </span>
                        </Tooltip>
                      )}
                      {prepared.has(path) && editing?.path !== path && (
                        <span className="ml-2 text-[11px] text-[var(--color-accent-yellow)]" data-prepared="true">
                          {t('panel.watch.prepared.value', { value: formatWatchValue(prepared.get(path)!.value, result.type, format) })}
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-1.5 text-[var(--color-surface-400)] text-xs">
                      {result.forceEntry?.state === WATCH_FORCE_STATE.UNCONFIRMED ? (
                        <span className="font-medium text-[var(--color-accent-yellow)]">{t('workbench.watch.unconfirmed')}</span>
                      ) : (
                        <Tooltip
                          content={
                            result.member
                              ? t('panel.watch.members', { path: result.member })
                              : forceHint(t, result.forceEntry?.state, forcesUnconfirmed, forceable, boardHint)
                          }
                        >
                          <Checkbox
                            label={t('workbench.watch.forcePath', { path })}
                            hideLabel
                            checked={result.forced}
                            aria-describedby={boardBlocksForce ? boardHintId : undefined}
                            disabled={
                              !toggleForceValue ||
                              result.address === null ||
                              controlsBlocked ||
                              !result.exists ||
                              !forceable ||
                              forceBlocked
                            }
                            onChange={(e) => {
                              void handleForceToggle(
                                path,
                                result.address,
                                result.type as WatchVariable['type'] | undefined,
                                result.value,
                                e.target.checked,
                                result.maxLength,
                              );
                            }}
                          />
                        </Tooltip>
                      )}
                    </td>
                    <td className="px-3 py-1.5 text-[var(--color-surface-400)] text-xs">{result.type || '?'}</td>
                    <td className="px-3 py-1.5 text-[var(--text-tertiary)] text-xs font-mono">{formatAddress(result.address)}</td>
                    <td className="px-1">
                      <div className="flex">
                        <IconButton
                          label={t('refs.findOf', { name: path })}
                          variant="ghost"
                          size="sm"
                          icon={<Search size={12} />}
                          onClick={() => void lookUpWatch(path)}
                        />
                        <IconButton
                          label={t('workbench.watch.remove')}
                          variant="ghost"
                          size="sm"
                          icon={<X size={12} />}
                          onClick={() => removeWatch(path)}
                        />
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
        {hasForceEvidence && (
          <p aria-hidden="true" className="px-3 py-2 text-[11px] text-[var(--color-surface-300)]">
            {forceExplanation}
          </p>
        )}
        {heldToo.length > 0 && !placeForce && (
          <p data-held-why className="px-3 pb-2 text-[11px] text-[var(--color-surface-300)]">
            {tn('forceByte.alsoHeld', heldToo.length, { names: heldToo.join(', ') })}
          </p>
        )}
        {placeForce && (
          <p data-place-force className="px-3 pb-2 text-[11px] text-[var(--color-accent-yellow)]">
            {placeForce}
          </p>
        )}
      </div>

      {/* Footer with hints */}
      {debugMode === 'none' && variables.length > 0 && (
        <div
          className="px-3 py-2 bg-[var(--color-surface-700)] border-t border-[var(--color-surface-600)]
                        text-[11px] text-[var(--text-tertiary)]"
        >
          {t('workbench.watch.startDebugging')}
        </div>
      )}
      {debugMode !== 'none' && (setValue || toggleForceValue) && variables.length > 0 && (
        <div
          className="px-3 py-2 bg-[var(--color-surface-700)] border-t border-[var(--color-surface-600)]
                        text-[11px] text-[var(--text-tertiary)]"
        >
          {hasActiveSerialSession ? t('workbench.watch.hintSerial') : t('workbench.watch.hintSimulation')}
        </div>
      )}
    </div>
  );
}

export default DebugWatchPanel;
