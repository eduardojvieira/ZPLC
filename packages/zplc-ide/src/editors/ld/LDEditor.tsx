/**
 * LDEditor - Ladder Diagram Editor
 *
 * Visual editor for IEC 61131-3 LD programs.
 * Features:
 * - Grid-based rung layout with power rails
 * - Drag-and-drop element placement from toolbox
 * - Support for parallel branches (OR logic)
 * - Element selection and property editing
 * - Every action from the keyboard: a cursor, the element palette, binding from the declared symbols (LNG-012)
 */

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Plus, Trash2, ChevronDown, ChevronUp, Rows3 } from 'lucide-react';
import {
  type LDModel,
  type LDRung,
  type LDElement as LDElementType,
  removeElementAt,
  isGridBasedRung,
  convertToGridRung,
} from '../../models/ld';
import LDToolbox from './LDToolbox';
import { LDRungFaults } from './LDRungFaults';
import LDRungGrid from './LDRungGrid';
import { ElementProperties } from './LDElementProperties';
import EditorRefusal from '../EditorRefusal';
import LDPrompts, { type LDAsk } from './LDPrompts';
import {
  dragBranchEnd,
  elementIn,
  insertRungAfter,
  moveElementTo,
  ON_ELEMENT,
  runLDCommand,
  type LDCursor,
  type LDInsert,
  type LDOutcome,
} from './keyboard';
import type { LDDropData } from './ldDragData';
import { actionFor, keysBelongToControl } from '../keymap';
import { useProjectBlocks, useProjectGlobals } from '../useProjectBlocks';
import { togglePane } from '../declare/paneState';
import { focusWentAway, useKeepFocusInside } from '../useKeepFocusInside';
import { declaredSymbols } from '../symbols';
import {
  changedField,
  copyLDRungFragment,
  ldSelectionIds as selectionIds,
  ldSelectionOfIds as selectionOfIds,
  NO_LD_SELECTION,
  pasteLDRungFragment,
  type LDClipboardFragment,
  type LDSelection,
} from './graphModel';
import { useMonitor } from '../../monitoring/useMonitor';
import { useBuiltRungs } from './useBuiltRungs';
import { debugValuesOf } from './debugValues';
import { announce } from '../../utils/announce';
import { Button, Tooltip } from '../../ui';
import { LDRungMenu } from './LDRungMenu';
import { isContextMenuKey, openContextMenuOn } from '../contextMenuKey';
import { useElementSelection } from '../elementSelection';
import { useElementBreakpoints } from '../elementBreakpoints';
import { parseElement, rungElement, type SourceElementId } from '../../models/sourceElements';
import { getVisualSelection, setVisualSelection, useVisualFileKey } from '../visualSelection';
import type { VisualGesture } from '../visualHistory';
import { useT } from '../../i18n';
import { usePublishSelectedElement } from '../../shell/useSelection';

// =============================================================================
// Props
// =============================================================================

interface LDEditorProps {
  model: LDModel;
  /** Called once for each gesture of the user (LNG-010), with what the history needs to know of it. */
  onChange?: (model: LDModel, gesture?: VisualGesture) => void;
  readOnly?: boolean;
}

// =============================================================================
// Main Component
// =============================================================================

const NO_SELECTION = NO_LD_SELECTION;

/** What the keys do in a diagram that is not edited (a program is running): moving, reading and the breakpoint. */
const READ_ONLY_COMMANDS: ReadonlySet<string> = new Set([
  'cursorLeft',
  'cursorRight',
  'cursorUp',
  'cursorDown',
  'rowStart',
  'rowEnd',
  'previousRung',
  'nextRung',
  'firstRung',
  'lastRung',
  'toggleBreakpoint',
  'showVariables',
  'showCommands',
  'clearSelection',
  'fitView',
]);

export default function LDEditor({ model, onChange, readOnly = false }: LDEditorProps) {
  const { t, tn } = useT();
  const [selection, setSelection] = useState<LDSelection>(NO_SELECTION);
  const clipboardRef = useRef<LDClipboardFragment | undefined>(undefined);
  // The selection is not part of the document: it is remembered by file, and undo gives back the one from before (LNG-010)
  const fileKey = useVisualFileKey();
  const selectionRef = useRef(selection);
  const select = useCallback(
    (next: LDSelection) => {
      selectionRef.current = next;
      setSelection(next);
      setVisualSelection(fileKey, selectionIds(next));
    },
    [fileKey],
  );
  // The cursor of the keyboard editing: a cell of a rung (LNG-012)
  const [cursor, setCursorState] = useState<LDCursor | null>(null);
  const cursorRef = useRef<LDCursor | null>(null);
  const placeCursor = useCallback((next: LDCursor | null) => {
    cursorRef.current = next;
    setCursorState(next);
  }, []);
  const [ask, setAsk] = useState<LDAsk | null>(null);
  // something has been copied: the menu of a rung offers to paste it (UX-033)
  const [hasCopied, setHasCopied] = useState(false);
  const [status, setStatus] = useState('');
  // why the last command did nothing: shown over the diagram until another one runs (R4-03)
  const [refusal, setRefusal] = useState<string | null>(null);
  // Fit to view: every rung is drawn whole, however small
  const [wholeRungs, setWholeRungs] = useState(false);
  // in a narrow editor (beside the plant) the toolbox gives its place to the diagram until it is asked for (R4-06)
  const [toolboxOpen, setToolboxOpen] = useState(false);
  // the element whose properties are open, with its rung: the panel is asked for, selecting an element by keyboard does not open it
  const [propertiesFor, setPropertiesFor] = useState<LDSelection>(NO_SELECTION);
  // which rung the keyboard asked to comment on, and how many times: a rung compares its own count, so moving the cursor onto it asks for
  // nothing
  const [commentRequest, setCommentRequest] = useState({ rungId: '', count: 0 });
  const [focusRequest, setFocusRequest] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  useKeepFocusInside(rootRef);
  const projectBlocks = useProjectBlocks();
  const projectGlobals = useProjectGlobals();

  // Online values and power flow come from the debug map of the build of this file (LNG-006)
  const monitor = useMonitor();
  const isBuilt = useBuiltRungs();
  // Breakpoints on rungs: execution stops at the first statement of the rung's code (LNG-004)
  const breakpoints = useElementBreakpoints();

  // Ensure all rungs are grid-based
  const normalizedModel = useMemo<LDModel>(
    () => ({
      ...model,
      rungs: model.rungs.map((rung) => (isGridBasedRung(rung) ? rung : convertToGridRung(rung))),
    }),
    [model],
  );
  const latestModelRef = useRef(normalizedModel);

  /**
   * The cursor goes to what something other than it selected (a paste, an undo, a problem): to the element, or into the rung when it is
   * in another one. A key acts at the cursor, so one left in the place of before would act there.
   */
  const followSelection = useCallback(
    ({ rungId, elementId }: LDSelection) => {
      const rung = latestModelRef.current.rungs.find((candidate) => candidate.id === rungId);
      if (!rung) return;
      const at = cursorRef.current;
      const row = elementId === null ? -1 : (rung.grid?.findIndex((cells) => cells.some((cell) => cell.element?.id === elementId)) ?? -1);
      const next =
        row < 0
          ? at?.rungId === rung.id
            ? at
            : { rungId: rung.id, row: 0, col: 0 }
          : { rungId: rung.id, row, col: rung.grid![row]!.findIndex((cell) => cell.element?.id === elementId) };
      if (at?.rungId === next.rungId && at.row === next.row && at.col === next.col) return;
      placeCursor(next);
      const held = document.activeElement;
      if (held && rootRef.current?.contains(held) && !keysBelongToControl(held)) setFocusRequest((count) => count + 1);
    },
    [placeCursor],
  );

  // with the drawing of the document, not after it: a key typed in between would act where the cursor was
  const lastModelRef = useRef(model);
  useLayoutEffect(() => {
    latestModelRef.current = normalizedModel;
    if (lastModelRef.current === model) return;
    lastModelRef.current = model;
    const remembered = selectionOfIds(getVisualSelection(fileKey));
    selectionRef.current = remembered;
    setSelection(remembered);
    followSelection(remembered);
    // a refusal was about the document of before
    setRefusal(null);
  }, [fileKey, followSelection, model, normalizedModel]);

  // The values of the variables the elements show: what the map says the program holds, forced or faulted as the user and the poll say, and
  // unavailable otherwise
  const debugValues = useMemo(() => debugValuesOf(monitor), [monitor]);

  // what the fields of the properties suggest: the names of the program, and then the globals of the project (LNG-032)
  const symbolNames = useMemo(
    () => [...new Set([...declaredSymbols(normalizedModel.variables), ...projectGlobals].map((symbol) => symbol.name))],
    [normalizedModel.variables, projectGlobals],
  );
  const askedElement = useMemo<LDElementType | null>(() => {
    if (ask?.kind !== 'bind' || !cursor) return null;
    // the element of the cursor, which is what the answer is given to: another rung may hold the same id
    return normalizedModel.rungs.find((rung) => rung.id === cursor.rungId)?.grid?.[cursor.row]?.[cursor.col]?.element ?? null;
  }, [ask, cursor, normalizedModel]);

  const selectedRungId = selection.rungId;
  const selectedElement = useMemo<LDElementType | null>(() => {
    if (selection.rungId === null || selection.elementId === null) return null;
    const rung = normalizedModel.rungs.find((candidate) => candidate.id === selection.rungId);
    return rung?.grid?.flat().find((cell) => cell.element?.id === selection.elementId)?.element ?? null;
  }, [normalizedModel, selection]);

  // the Inspector and the reference commands read the selected element from the selection store (SHL-009)
  usePublishSelectedElement(
    selectionIds(selection)[0] ?? null,
    [selectedElement?.variable, selectedElement?.instance, selectedElement?.output].filter((name): name is string => !!name),
  );

  /** One gesture is one commit: the document, and the selection from before it and after it (LNG-010). */
  const commit = useCallback(
    (next: LDModel, after: LDSelection = selectionRef.current, coalesce?: string) => {
      if (readOnly || !onChange) return;
      onChange(next, {
        ...(coalesce === undefined ? {} : { coalesce }),
        selection: { before: selectionIds(selectionRef.current), after: selectionIds(after) },
      });
      select(after);
    },
    [onChange, readOnly, select],
  );

  // Add a new rung
  const handleAddRung = useCallback(() => {
    if (readOnly || !onChange) return;

    // an id that no rung has, also after one was deleted
    const { model: next } = insertRungAfter(normalizedModel, null);
    commit(next);
  }, [commit, normalizedModel, onChange, readOnly]);

  // Delete a rung
  const handleDeleteRung = useCallback(
    (rungId: string) => {
      if (readOnly || !onChange) return;

      // Renumber remaining rungs
      const filtered = normalizedModel.rungs.filter((r) => r.id !== rungId);
      const renumbered = filtered.map((r, idx) => ({ ...r, number: idx + 1 }));

      commit(
        {
          ...normalizedModel,
          rungs: renumbered,
        },
        NO_SELECTION,
      );
    },
    [commit, normalizedModel, onChange, readOnly],
  );

  // Update a rung
  const handleRungChange = useCallback(
    (rungId: string, updatedRung: LDRung, after?: LDSelection, coalesce?: string) => {
      if (readOnly || !onChange) return;

      commit(
        {
          ...normalizedModel,
          rungs: normalizedModel.rungs.map((r) => (r.id === rungId ? updatedRung : r)),
        },
        after,
        coalesce,
      );
    },
    [commit, normalizedModel, onChange, readOnly],
  );

  // Move rung up
  const handleMoveRungUp = useCallback(
    (rungId: string) => {
      if (readOnly || !onChange) return;

      const idx = normalizedModel.rungs.findIndex((r) => r.id === rungId);
      if (idx <= 0) return;

      const newRungs = [...normalizedModel.rungs];
      [newRungs[idx - 1], newRungs[idx]] = [newRungs[idx], newRungs[idx - 1]];

      // Renumber
      const renumbered = newRungs.map((r, i) => ({ ...r, number: i + 1 }));

      commit({
        ...normalizedModel,
        rungs: renumbered,
      });
    },
    [commit, normalizedModel, onChange, readOnly],
  );

  // Move rung down
  const handleMoveRungDown = useCallback(
    (rungId: string) => {
      if (readOnly || !onChange) return;

      const idx = normalizedModel.rungs.findIndex((r) => r.id === rungId);
      if (idx < 0 || idx >= normalizedModel.rungs.length - 1) return;

      const newRungs = [...normalizedModel.rungs];
      [newRungs[idx], newRungs[idx + 1]] = [newRungs[idx + 1], newRungs[idx]];

      // Renumber
      const renumbered = newRungs.map((r, i) => ({ ...r, number: i + 1 }));

      commit({
        ...normalizedModel,
        rungs: renumbered,
      });
    },
    [commit, normalizedModel, onChange, readOnly],
  );

  // Handle element deletion
  const handleElementDelete = useCallback(
    (rungId: string, element: LDElementType) => {
      if (readOnly || !onChange) return;

      const rung = normalizedModel.rungs.find((r) => r.id === rungId);
      if (!rung || element.row === undefined || element.col === undefined) return;

      const updatedRung = removeElementAt(rung, element.row, element.col);
      handleRungChange(rungId, updatedRung, { rungId, elementId: null });
    },
    [normalizedModel, handleRungChange, readOnly, onChange],
  );

  // Handle element selection
  const handleElementSelect = useCallback(
    (element: LDElementType | null, rungId: string) => {
      select({ rungId, elementId: element?.id ?? null });
      setPropertiesFor({ rungId, elementId: element?.id ?? null });
      setRefusal(null);
      if (element && element.row !== undefined && element.col !== undefined) placeCursor({ rungId, row: element.row, col: element.col });
    },
    [placeCursor, select],
  );

  // Activating a problem of this diagram selects the rung and the cell it is about, and scrolls to the rung (LNG-003)
  const selectSourceElement = useCallback(
    (element: SourceElementId) => {
      const parsed = parseElement(element);
      if (!parsed || (parsed.kind !== 'rung' && parsed.kind !== 'cell' && parsed.kind !== 'element')) return;
      const rungId = parsed.kind === 'rung' ? parsed.id : parsed.rung!;
      // a rung that has no id is named by its place in the file: #3 is the third
      const rung = rungId.startsWith('#')
        ? normalizedModel.rungs[Number(rungId.slice(1)) - 1]
        : normalizedModel.rungs.find((candidate) => candidate.id === rungId);
      if (!rung) return;
      let selected: LDElementType | null = null;
      if (parsed.kind === 'cell') selected = rung.grid?.[parsed.row!]?.[parsed.col!]?.element ?? null;
      if (parsed.kind === 'element') selected = rung.grid?.flat().find((cell) => cell.element?.id === parsed.id)?.element ?? null;
      select({ rungId: rung.id, elementId: selected?.id ?? null });
      setPropertiesFor({ rungId: rung.id, elementId: selected?.id ?? null });
      if (parsed.kind === 'cell') placeCursor({ rungId: rung.id, row: parsed.row!, col: parsed.col! });
      else followSelection({ rungId: rung.id, elementId: selected?.id ?? null });
      requestAnimationFrame(() => {
        [...document.querySelectorAll('[data-ld-rung-id]')]
          .find((node) => node.getAttribute('data-ld-rung-id') === rung.id)
          ?.scrollIntoView?.({ block: 'center' });
      });
    },
    [followSelection, normalizedModel, placeCursor, select],
  );
  useElementSelection(selectSourceElement);

  // Handle element property update
  const handleElementUpdate = useCallback(
    (updated: LDElementType) => {
      if (!selectedRungId || !onChange) return;

      const rung = normalizedModel.rungs.find((r) => r.id === selectedRungId);
      if (!rung || !rung.grid) return;

      // what is typed in one field is one gesture; the next field is another (LNG-010)
      const held = rung.grid.flat().find((cell) => cell.element?.id === updated.id)?.element;
      // Find and update the element in the grid
      const newGrid = rung.grid.map((row) =>
        row.map((cell) => {
          if (cell.element?.id === updated.id) {
            return { ...cell, element: updated };
          }
          return cell;
        }),
      );

      handleRungChange(
        selectedRungId,
        { ...rung, grid: newGrid },
        { rungId: selectedRungId, elementId: updated.id },
        `element:${selectedRungId}/${updated.id}:${changedField(held, updated)}`,
      );
    },
    [normalizedModel, selectedRungId, handleRungChange, onChange],
  );

  // What a command of the keyboard leaves: the cursor, what is announced, the document as one gesture, and what to ask next
  const applyOutcome = useCallback(
    (outcome: LDOutcome) => {
      placeCursor(outcome.cursor);
      setStatus(outcome.refused ? '' : outcome.say);
      setRefusal(outcome.refused ? outcome.say : null);
      if (outcome.changed) {
        latestModelRef.current = outcome.model;
        commit(outcome.model, outcome.selection ?? selectionRef.current);
      } else if (outcome.selection) {
        select(outcome.selection);
      }
      const next = outcome.prompt;
      if (next?.kind === 'comment') setCommentRequest((current) => ({ rungId: next.rungId, count: current.count + 1 }));
      else if (next?.kind === 'select') setPropertiesFor({ rungId: next.rungId, elementId: next.elementId });
      else if (next) setAsk(next);
      // a question has the focus itself (the comment field takes it when it opens); the focus goes to the cursor when there is none
      if (!next || next.kind === 'select') setFocusRequest((count) => count + 1);
    },
    [commit, placeCursor, select],
  );

  const runCommand = useCallback(
    (command: string, argument?: Parameters<typeof runLDCommand>[3], at: LDCursor | null = cursorRef.current) => {
      switch (command) {
        case 'copyRung': {
          if (readOnly || !selectedRungId) return;
          const fragment = copyLDRungFragment(latestModelRef.current, selectedRungId);
          if (fragment) {
            clipboardRef.current = fragment;
            setHasCopied(true);
          }
          return;
        }
        case 'pasteRung': {
          if (readOnly || !onChange || !selectedRungId || !clipboardRef.current) return;
          const pasted = pasteLDRungFragment(latestModelRef.current, clipboardRef.current, selectedRungId, projectBlocks, projectGlobals);
          if (!pasted) return;
          latestModelRef.current = pasted;
          const copiedRung = pasted.rungs[pasted.rungs.findIndex((rung) => rung.id === selectedRungId) + 1];
          const after = copiedRung ? { rungId: copiedRung.id, elementId: null } : NO_SELECTION;
          commit(pasted, after);
          followSelection(after);
          return;
        }
        case 'toggleBreakpoint':
          if (selectedRungId) breakpoints.toggle(rungElement(selectedRungId));
          return;
        case 'showVariables':
          togglePane(fileKey, 'variables');
          return;
        case 'showCommands':
          setAsk({ kind: 'commands' });
          return;
        case 'fitView':
          // a rung that fits is drawn at its own size either way; a wider one is drawn whole, and the command again gives it back its size
          setWholeRungs(!wholeRungs);
          for (const scroller of rootRef.current?.querySelectorAll<HTMLElement>('[data-ld-rung-id] .overflow-x-auto') ?? [])
            scroller.scrollLeft = 0;
          announce(t(wholeRungs ? 'editor.fit.ladderOwn' : 'editor.fit.ladder'));
          return;
        case 'clearSelection':
          select(NO_SELECTION);
          setPropertiesFor(NO_SELECTION);
          return;
        default: {
          // the same rule as the canvases (useCanvasKeyboard): a key acts on the element that is shown as selected, and on no other
          const held = at && ON_ELEMENT.has(command) ? elementIn(latestModelRef.current, at) : null;
          const { rungId, elementId } = selectionRef.current;
          if (held && (rungId !== at?.rungId || elementId !== held.id)) setRefusal(t('ld.refuse.notSelected'));
          else applyOutcome(runLDCommand(latestModelRef.current, at, command, argument));
        }
      }
    },
    [
      applyOutcome,
      breakpoints,
      commit,
      fileKey,
      followSelection,
      onChange,
      projectBlocks,
      projectGlobals,
      readOnly,
      select,
      selectedRungId,
      t,
      wholeRungs,
    ],
  );

  // The menu of a rung acts on that rung: the cursor goes to it when it is elsewhere, and a command runs at the cursor (UX-033)
  const focusRung = useCallback(
    (rungId: string, elementId?: string) => {
      const cells = latestModelRef.current.rungs.find((rung) => rung.id === rungId)?.grid?.flat() ?? [];
      const element = elementId === undefined ? undefined : cells.find((cell) => cell.element?.id === elementId)?.element;
      if (element?.row !== undefined && element.col !== undefined) placeCursor({ rungId, row: element.row, col: element.col });
      else if (cursorRef.current?.rungId !== rungId) placeCursor({ rungId, row: 0, col: 0 });
      select({ rungId, elementId: element?.id ?? null });
    },
    [placeCursor, select],
  );
  const runOnRung = useCallback(
    (command: string, rungId: string) => {
      runCommand(command, undefined, cursorRef.current?.rungId === rungId ? cursorRef.current : { rungId, row: 0, col: 0 });
    },
    [runCommand],
  );

  // The branch goes around what is selected in that rung, or starts on the cell of the cursor: with neither there is no place for it
  const addBranch = useCallback(
    (rungId: string) => {
      if (cursorRef.current?.rungId === rungId) runCommand('insertBranch');
      else setRefusal(t('ld.refuse.branchWhere'));
    },
    [runCommand, t],
  );

  // The keys of the table (../keymap.ts): the cursor and the commands of the ladder
  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLDivElement>) => {
      if (keysBelongToControl(e.target)) return;
      // the menu of the rung of the cursor, or of the first rung (UX-033)
      if (isContextMenuKey(e)) {
        const rung =
          rootRef.current?.querySelector(`[data-ld-rung-id="${cursorRef.current?.rungId}"]`) ??
          rootRef.current?.querySelector('[data-ld-rung-id]');
        if (rung) {
          e.preventDefault();
          const at = cursorRef.current;
          const element = rung.querySelector(`[data-ld-cell="${at?.row},${at?.col}"] [data-ld-element-id]`);
          openContextMenuOn(element ?? rung.querySelector('svg') ?? rung);
        }
        return;
      }
      const command = actionFor('ld', e);
      if (!command) return;
      if (readOnly && !READ_ONLY_COMMANDS.has(command)) return;
      if (command === 'clearSelection' && !selectedElement && !selectedRungId) return;
      if (command === 'toggleBreakpoint' && !selectedRungId) return;
      e.preventDefault();
      runCommand(command);
    },
    [readOnly, runCommand, selectedElement, selectedRungId],
  );

  // an item of the toolbox, pressed or dropped, is inserted where the cursor (or the drop) is
  const insertItem = useCallback(
    (item: LDInsert, at: LDCursor | null = cursorRef.current) => {
      if (readOnly) return;
      const outcome = runLDCommand(latestModelRef.current, at, 'insertElement', { insert: item });
      // a drop does not ask for the variable: the element stays unbound, as a dragged one always did
      applyOutcome(at === cursorRef.current ? outcome : { ...outcome, prompt: undefined });
    },
    [applyOutcome, readOnly],
  );

  const dropItem = useCallback(
    (item: LDDropData, rungId: string, row: number, col: number) => {
      const to = { rungId, row, col };
      const { isMove, fromRung, fromRow, fromCol } = item;
      if (isMove && fromRung !== undefined && fromRow !== undefined && fromCol !== undefined)
        applyOutcome(moveElementTo(latestModelRef.current, cursorRef.current, { rungId: fromRung, row: fromRow, col: fromCol }, to));
      else insertItem({ type: item.type, fbType: item.fbType, functionName: item.functionName, category: item.category }, to);
    },
    [applyOutcome, insertItem],
  );

  // after a command the cursor is made visible, and the focus is on its element so that a reader announces it
  useEffect(() => {
    const at = cursorRef.current;
    if (focusRequest === 0 || !at) return;
    let frame = 0;
    const before = document.activeElement;
    // the list that was just answered is still being removed in the first frame: the focus waits for it
    const focus = (attempt: number) => {
      frame = requestAnimationFrame(() => {
        if (document.querySelector('[data-keyboard-picker]')) {
          if (attempt < 20) focus(attempt + 1);
          return;
        }
        const rung = [...document.querySelectorAll('[data-ld-rung-id]')].find((node) => node.getAttribute('data-ld-rung-id') === at.rungId);
        rung?.querySelector('[data-ld-cursor]')?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
        if (focusWentAway(rootRef.current, before)) return;
        const element = rung?.querySelector(`[data-ld-cell="${at.row},${at.col}"] [data-ld-element-id]`) as HTMLElement | null;
        (element ?? rootRef.current)?.focus({ preventScroll: true });
      });
    };
    focus(0);
    return () => cancelAnimationFrame(frame);
  }, [focusRequest]);

  // the panel takes room from the diagram: the element it is about stays in sight (R4-04)
  useEffect(() => {
    const { rungId, elementId } = propertiesFor;
    if (elementId === null) return;
    const frame = requestAnimationFrame(() => {
      const element = [...(rootRef.current?.querySelectorAll('[data-ld-element-id]') ?? [])].find(
        (node) =>
          node.getAttribute('data-ld-element-id') === elementId &&
          node.closest('[data-ld-rung-id]')?.getAttribute('data-ld-rung-id') === rungId,
      );
      element?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
    });
    return () => cancelAnimationFrame(frame);
  }, [propertiesFor]);

  const propertiesOpen =
    selectedElement !== null && !readOnly && propertiesFor.elementId === selectedElement.id && propertiesFor.rungId === selectedRungId;

  return (
    <div
      ref={rootRef}
      className="zplc-visual-editor @container w-full h-full flex overflow-hidden"
      onKeyDown={handleKeyDown}
      tabIndex={0}
      role="region"
      aria-label={t('ld.ladderDiagramEditor')}
      aria-keyshortcuts="F1"
      data-ld-cursor-at={cursor ? `${cursor.rungId}:${cursor.row},${cursor.col}` : undefined}
      data-ld-ask={ask?.kind}
    >
      {/* Toolbox sidebar */}
      {!readOnly && (
        <LDToolbox
          className={toolboxOpen ? '' : 'hidden @[40rem]:block'}
          onInsert={(item) => {
            insertItem({ type: item.type, fbType: item.fbType, functionName: item.functionName, category: item.category });
            rootRef.current?.focus({ preventScroll: true });
          }}
        />
      )}

      {/* Main editor area */}
      <div className="flex-1 flex flex-col overflow-hidden relative">
        {/* Header */}
        <div
          className={
            'flex flex-wrap items-center justify-between gap-2 px-4 py-2 ' +
            'bg-[var(--color-surface-800)] border-b border-[var(--border-color)]'
          }
        >
          <div className="flex items-center gap-3">
            <span className="text-sm font-medium text-[var(--text-primary)]">{normalizedModel.name}</span>
            <span className="text-xs text-[var(--text-tertiary)]">{tn('ld.rungCount', normalizedModel.rungs.length)}</span>
          </div>

          <div className="flex items-center gap-2">
            {!readOnly && (
              <span className="flex min-w-0 @[40rem]:hidden">
                <Button size="sm" aria-expanded={toolboxOpen} onClick={() => setToolboxOpen(!toolboxOpen)}>
                  {t('editors.ld.toolbox')}
                </Button>
              </span>
            )}
            <Tooltip content={`${t('editor.fit.button')} (Ctrl+Alt+0)`}>
              <Button
                variant={wholeRungs ? 'primary' : 'secondary'}
                size="sm"
                aria-pressed={wholeRungs}
                onClick={() => runCommand('fitView')}
              >
                {t('editor.fit.button')}
              </Button>
            </Tooltip>
            {!readOnly && (
              <Button
                variant="bare"
                onClick={handleAddRung}
                className="flex items-center gap-1 px-2 py-1 text-xs font-medium text-[var(--text-primary)]
                         bg-[var(--color-surface-700)] hover:bg-[color-mix(in_srgb,var(--text-primary)_12%,transparent)] rounded border
                         border-[var(--border-color)] transition-colors"
              >
                <Plus size={14} />
                {t('ld.addRung')}
              </Button>
            )}
          </div>
        </div>

        {/* The rungs, and the properties of the selected element at their side, or under them in a narrow editor */}
        <div className="relative flex min-h-0 flex-1 flex-col @[52rem]:flex-row">
          <div className="min-h-0 min-w-0 flex-1 overflow-y-auto py-3 pl-4 pr-2 @[40rem]:p-4">
            {normalizedModel.rungs.length === 0 ? (
              <div className="flex items-center justify-center h-full">
                <div className="text-center">
                  <p className="text-[var(--text-tertiary)] text-sm">{t('ld.noRungsDefined')}</p>
                  {!readOnly && (
                    <Button
                      variant="bare"
                      onClick={handleAddRung}
                      className="mt-2 text-[var(--color-accent-blue)] hover:opacity-80 text-sm underline"
                    >
                      {t('ld.addYourFirstRung')}
                    </Button>
                  )}
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                {normalizedModel.rungs.map((rung, idx) => {
                  const at = rungElement(rung.id);
                  const paused =
                    breakpoints.pausedAt !== undefined && (breakpoints.pausedAt === at || breakpoints.pausedAt.startsWith(`${at}/`));
                  const armed = breakpoints.isSet(at);
                  const settable = breakpoints.canSet(at);
                  return (
                    <div
                      key={rung.id}
                      className={`relative group${paused ? ' ring-2 ring-[var(--color-accent-yellow)] rounded' : ''}`}
                      data-ld-rung-id={rung.id}
                    >
                      <Tooltip
                        content={
                          !settable
                            ? t('ld.thisRungHasNo')
                            : armed && breakpoints.inactiveReason
                              ? t('ld.breakpointOnRungIs', { number: rung.number, inactiveReason: breakpoints.inactiveReason })
                              : !breakpoints.mapped
                                ? t('ld.toggleTheBreakpointOn', { number: rung.number })
                                : t('ld.toggleTheBreakpointOn2', { number: rung.number })
                        }
                      >
                        <Button
                          variant="bare"
                          type="button"
                          data-breakpoint-rung={rung.id}
                          aria-pressed={armed}
                          aria-label={t('ld.breakpointOnRung', { number: rung.number })}
                          disabled={!settable && !armed}
                          onClick={() => breakpoints.toggle(at)}
                          className={`absolute -left-3 top-2 z-10 h-3 w-3 rounded-full border transition-opacity disabled:opacity-30 ${
                            armed
                              ? breakpoints.inactiveReason
                                ? 'border-[var(--color-surface-400)] bg-transparent'
                                : 'border-[var(--color-accent-red)] bg-[var(--color-accent-red)]'
                              : 'border-[var(--color-surface-500)] bg-transparent opacity-60 hover:opacity-100'
                          }`}
                        />
                      </Tooltip>
                      <LDRungFaults
                        rung={rung}
                        variables={normalizedModel.variables}
                        onArrange={readOnly ? undefined : (ordered) => handleRungChange(rung.id, ordered)}
                      />
                      <LDRungMenu
                        rungId={rung.id}
                        index={idx}
                        count={normalizedModel.rungs.length}
                        readOnly={readOnly}
                        canPaste={hasCopied}
                        element={selectedRungId === rung.id && selectedElement !== null}
                        branches={(rung.branches?.length ?? 0) > 0}
                        onOpen={focusRung}
                        onCommand={runOnRung}
                      >
                        <LDRungGrid
                          rung={rung}
                          onChange={(updated) => handleRungChange(rung.id, updated)}
                          onElementSelect={(el) => handleElementSelect(el, rung.id)}
                          onElementDelete={(el) => handleElementDelete(rung.id, el)}
                          selectedElementId={selectedRungId === rung.id ? selectedElement?.id : null}
                          // the toolbox of a narrow editor takes room from the rungs: they are drawn whole beside it (R4-06)
                          fit={wholeRungs || toolboxOpen ? 'view' : 'editor'}
                          onInsert={(item, row, col) => dropItem(item, rung.id, row, col)}
                          onBranchResize={(branchId, end) =>
                            applyOutcome(dragBranchEnd(latestModelRef.current, cursorRef.current, rung.id, branchId, end))
                          }
                          cursor={cursor?.rungId === rung.id ? cursor : null}
                          onCursor={(row, col) => {
                            placeCursor({ rungId: rung.id, row, col });
                            select({ rungId: rung.id, elementId: rung.grid?.[row]?.[col]?.element?.id ?? null });
                          }}
                          commentRequest={commentRequest.rungId === rung.id ? commentRequest.count : 0}
                          readOnly={readOnly}
                          elementStates={monitor.active && isBuilt(rung) ? monitor.states : undefined}
                          executing={monitor.executing}
                          debugValues={debugValues}
                          projectBlocks={projectBlocks}
                        />
                      </LDRungMenu>

                      {/* Rung controls */}
                      {!readOnly && (
                        <div
                          className="absolute -top-2 -right-2 flex gap-1 opacity-0 transition-opacity
                            group-hover:opacity-100 focus-within:opacity-100"
                        >
                          {/* Add a parallel branch */}
                          <Button
                            variant="bare"
                            aria-label={t('ld.addParallelBranch')}
                            tooltip={t('ld.addParallelBranch')}
                            onClick={() => addBranch(rung.id)}
                            className="p-1 rounded bg-[var(--color-accent-blue)] hover:opacity-90 text-[var(--color-on-accent)]"
                          >
                            <Rows3 size={12} />
                          </Button>

                          {/* Move up */}
                          {idx > 0 && (
                            <Button
                              variant="bare"
                              aria-label={t('ld.moveRungUp')}
                              tooltip={t('ld.moveRungUp')}
                              onClick={() => handleMoveRungUp(rung.id)}
                              className={
                                'p-1 rounded bg-[var(--visual-panel)] border border-[var(--border-color)] ' +
                                'hover:bg-[color-mix(in_srgb,var(--text-primary)_12%,transparent)] text-[var(--text-primary)]'
                              }
                            >
                              <ChevronUp size={12} />
                            </Button>
                          )}

                          {/* Move down */}
                          {idx < normalizedModel.rungs.length - 1 && (
                            <Button
                              variant="bare"
                              aria-label={t('ld.moveRungDown')}
                              tooltip={t('ld.moveRungDown')}
                              onClick={() => handleMoveRungDown(rung.id)}
                              className={
                                'p-1 rounded bg-[var(--visual-panel)] border border-[var(--border-color)] ' +
                                'hover:bg-[color-mix(in_srgb,var(--text-primary)_12%,transparent)] text-[var(--text-primary)]'
                              }
                            >
                              <ChevronDown size={12} />
                            </Button>
                          )}

                          {/* Delete button */}
                          <Button
                            variant="bare"
                            aria-label={t('ld.deleteRung')}
                            tooltip={t('ld.deleteRung')}
                            onClick={() => handleDeleteRung(rung.id)}
                            className="focus-ring p-1 rounded bg-[var(--color-accent-red)] hover:opacity-90 text-[var(--color-on-accent)]"
                          >
                            <Trash2 size={12} />
                          </Button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
          {propertiesOpen && (
            <ElementProperties
              key={`${selectedRungId}/${selectedElement.id}`}
              element={selectedElement}
              symbols={symbolNames}
              variables={normalizedModel.variables}
              projectBlocks={projectBlocks}
              onChange={handleElementUpdate}
              onClose={() => {
                select({ rungId: selectedRungId, elementId: null });
                setPropertiesFor(NO_SELECTION);
                rootRef.current?.focus({ preventScroll: true });
              }}
            />
          )}
          {refusal && (
            <div className="absolute inset-x-2 top-2 z-20 flex justify-center">
              <EditorRefusal reason={refusal} onDismiss={() => setRefusal(null)} />
            </div>
          )}
        </div>

        {/* Legend: in a narrow or a short editor the open properties take its place */}
        <div
          className={
            'px-4 py-2 bg-[var(--color-surface-800)] border-t border-[var(--border-color)] ' +
            (propertiesOpen ? 'hidden @[52rem]:block [@container_studio-editor_(max-height:30rem)]:hidden!' : '')
          }
        >
          {/* a symbol and its name stay on one line; the keyboard hint goes to a second line when the row is too narrow */}
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[length:var(--font-size-caption)] text-[var(--text-tertiary)]">
            <span className="flex shrink-0 items-center gap-1 whitespace-nowrap">
              <span className="font-mono text-[var(--text-primary)]">| |</span> {t('ld.noContact')}
            </span>
            <span className="flex shrink-0 items-center gap-1 whitespace-nowrap">
              <span className="font-mono text-[var(--text-primary)]">|/|</span> {t('ld.ncContact')}
            </span>
            <span className="flex shrink-0 items-center gap-1 whitespace-nowrap">
              <span className="font-mono text-[var(--text-primary)]">( )</span> {t('commtags.coil')}
            </span>
            <span className="flex shrink-0 items-center gap-1 whitespace-nowrap">
              <span className="font-mono text-[var(--text-primary)]">{t('ld.s')}</span> {t('ld.set')}
            </span>
            <span className="flex shrink-0 items-center gap-1 whitespace-nowrap">
              <span className="font-mono text-[var(--text-primary)]">{t('ld.r')}</span> {t('ld.reset')}
            </span>
            <span className="ml-auto hidden text-[var(--text-tertiary)] @[40rem]:inline">{t('ld.arrowsMoveTheCursor')}</span>
          </div>
        </div>

        {/* What the keyboard asks: the element to insert, the variable to bind, the command to run (LNG-012) */}
        {ask && (!readOnly || ask.kind === 'commands') ? (
          <LDPrompts
            ask={ask}
            model={normalizedModel}
            element={askedElement}
            projectBlocks={projectBlocks}
            onInsert={(item) => {
              setAsk(null);
              insertItem(item);
            }}
            onBind={(name, declare) => {
              setAsk(null);
              runCommand('bindVariable', { variable: name, declare, slot: ask.kind === 'bind' ? ask.slot : undefined });
            }}
            onCommand={(command) => {
              setAsk(null);
              runCommand(command);
            }}
            onNextSlot={(slot) => ask.kind === 'bind' && setAsk({ ...ask, slot })}
            onClose={() => setAsk(null)}
          />
        ) : null}
        <div role="status" aria-live="polite" data-visual-status className="sr-only">
          {status}
        </div>
      </div>
    </div>
  );
}
