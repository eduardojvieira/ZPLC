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

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Plus, Trash2, ChevronDown, ChevronUp, Rows3 } from 'lucide-react';
import {
  type LDModel,
  type LDRung,
  type LDElement as LDElementType,
  type LDVariables,
  addRow,
  removeElementAt,
  isGridBasedRung,
  convertToGridRung,
} from '../../models/ld';
import { getDefaultPorts } from '../../models/fbd';
import type { ProjectBlock } from '../../models/projectBlocks';
import { defaultPowerInput } from '../../transpiler/ldToST';
import { validateLDBlockPins } from '../../transpiler/ldToSTValidation';
import LDToolbox from './LDToolbox';
import LDRungGrid from './LDRungGrid';
import LDPrompts, { type LDAsk } from './LDPrompts';
import { insertRungAfter, runLDCommand, type LDCursor, type LDInsert, type LDOutcome } from './keyboard';
import type { LDDropData } from './ldDragData';
import { actionFor, keysBelongToControl } from '../keymap';
import {
  functionItems,
  functionPins,
  maxOperandInputs,
  takesMoreOperands,
  withFunction,
  withOperandAdded,
  withOperandRemoved,
  withSlot,
} from './ldFunctions';
import { useProjectBlocks, useProjectGlobals } from '../useProjectBlocks';
import { togglePane } from '../declare/paneState';
import { declaredSymbols } from '../symbols';
import {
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
import { Button, Select, TextField, Textarea, Tooltip } from '../../ui';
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
// Element Properties Editor
// =============================================================================

interface ElementPropertiesProps {
  element: LDElementType;
  /** The names the variable can be bound to: the declared symbols of the document (LNG-012). */
  symbols?: string[];
  /** Declared variables of the LD document for validating function block pin types and bindings. */
  variables?: LDVariables;
  /** User-defined function blocks declared in the project. */
  projectBlocks?: readonly ProjectBlock[];
  onChange: (updated: LDElementType) => void;
  onClose: () => void;
}

/** The slot editor of an element: its variable, instance or comment, and for a function box its function, operands and output. */
export function ElementProperties({ element, symbols = [], variables, projectBlocks = [], onChange, onClose }: ElementPropertiesProps) {
  const { t } = useT();
  const projectGlobals = useProjectGlobals();
  const [variable, setVariable] = useState(element.variable || '');
  const [fbInstance, setFbInstance] = useState(element.instance || '');
  const [comment, setComment] = useState(element.comment || '');
  const [paramValues, setParamValues] = useState<Record<string, string>>(() => ({ ...(element.parameters ?? {}) }));
  const [outputValues, setOutputValues] = useState<Record<string, string>>(() => ({ ...(element.outputs ?? {}) }));
  const [validationErrors, setValidationErrors] = useState<string[]>([]);
  // a function box is edited as a whole: its function, its operands in pin order and its output (LNG-028)
  const [fn, setFn] = useState(element);
  const isFunction = element.type === 'function';
  const pins = functionPins(fn);
  const removable = withOperandRemoved(fn);
  const addable = withOperandAdded(fn);
  const isFB = element.type === 'function_block';
  const fbPorts = useMemo(
    () => (isFB && element.fbType ? getDefaultPorts(element.fbType, projectBlocks) : { inputs: [], outputs: [] }),
    [isFB, element.fbType, projectBlocks],
  );
  const defaultPower = isFB && element.fbType ? defaultPowerInput(element.fbType) : undefined;

  const handleSave = () => {
    const updated: LDElementType = { ...(isFunction ? fn : element) };
    if (variable) updated.variable = variable;
    else delete updated.variable;
    if (fbInstance) updated.instance = fbInstance;
    else delete updated.instance;
    const trimmedComment = comment.trim();
    if (trimmedComment) updated.comment = trimmedComment;
    else delete updated.comment;

    if (isFB) {
      const nextParams: Record<string, string> = { ...(element.parameters ?? {}) };
      for (const pin of fbPorts.inputs) {
        const trimmed = (paramValues[pin.name] ?? '').trim();
        if (trimmed === '') delete nextParams[pin.name];
        else nextParams[pin.name] = trimmed;
      }
      if (Object.keys(nextParams).length > 0) updated.parameters = nextParams;
      else delete updated.parameters;

      const nextOutputs: Record<string, string> = { ...(element.outputs ?? {}) };
      for (const pin of fbPorts.outputs) {
        const trimmed = (outputValues[pin.name] ?? '').trim();
        if (trimmed === '') delete nextOutputs[pin.name];
        else nextOutputs[pin.name] = trimmed;
      }
      if (Object.keys(nextOutputs).length > 0) updated.outputs = nextOutputs;
      else delete updated.outputs;

      const errors = validateLDBlockPins(updated, variables, projectBlocks, projectGlobals);
      if (errors.length > 0) {
        setValidationErrors(errors);
        return;
      }
    }

    setValidationErrors([]);
    onChange(updated);
    onClose();
  };

  return (
    <div className="zplc-visual-node absolute top-0 right-0 w-64 max-h-[85vh] overflow-y-auto border rounded-lg z-50 p-3">
      <div className="flex items-center justify-between mb-3">
        <h3 className="text-sm font-bold text-[var(--text-primary)]">{t('ld.elementProperties')}</h3>
        <Button variant="bare" onClick={onClose} className="text-[var(--text-tertiary)] hover:text-[var(--text-primary)] text-lg">
          ×
        </Button>
      </div>

      <div className="space-y-3">
        <div>
          <label className="block text-xs text-[var(--text-tertiary)] mb-1">{t('io.type')}</label>
          <div className="text-sm text-[var(--text-secondary)] font-mono bg-[var(--color-surface-700)] px-2 py-1 rounded">
            {isFB ? element.fbType : isFunction ? fn.functionName : element.type}
          </div>
        </div>

        {isFunction && (
          <>
            <Select label={t('ld.functionName')} value={fn.functionName ?? ''} onChange={(e) => setFn(withFunction(fn, e.target.value))}>
              {functionItems().map((item) => (
                <option key={item.functionName} value={item.functionName}>
                  {item.functionName}
                </option>
              ))}
            </Select>
            {[
              ...pins.map((pin, index) => ({ label: t('ld.functionOperand', { pin }), slot: index })),
              ...(fn.output === undefined ? [] : [{ label: t('ld.functionOutput'), slot: pins.length }]),
            ].map(({ label, slot }) => (
              <div key={`${fn.functionName}-${slot}`}>
                <label className="block text-xs text-[var(--text-tertiary)] mb-1">{label}</label>
                <TextField
                  bare
                  aria-label={label}
                  type="text"
                  value={(slot >= pins.length ? fn.output : fn.operands?.[slot]) ?? ''}
                  onChange={(e) => setFn(withSlot(fn, slot, e.target.value))}
                  className={
                    'w-full bg-[var(--color-surface-700)] border border-[var(--border-color)] rounded px-2 py-1 text-sm ' +
                    'text-[var(--text-secondary)] font-mono'
                  }
                  list="ld-declared-symbols"
                />
              </div>
            ))}
            {takesMoreOperands(fn) && (
              // a function that takes more inputs (MUX, LNG-030): one more after the last, or the last removed
              <div className="flex gap-2">
                <Button
                  size="sm"
                  disabled={!addable}
                  tooltip={addable ? undefined : t('fbd.input.atMost', { name: fn.functionName ?? '', count: maxOperandInputs(fn) ?? 0 })}
                  onClick={() => addable && setFn(addable)}
                >
                  {t('fbd.input.add')}
                </Button>
                <Button
                  size="sm"
                  disabled={!removable}
                  tooltip={removable ? undefined : t('fbd.input.atLeastTwo', { name: fn.functionName ?? '' })}
                  onClick={() => removable && setFn(removable)}
                >
                  {t('fbd.input.remove')}
                </Button>
              </div>
            )}
            <datalist id="ld-declared-symbols">
              {symbols.map((name) => (
                <option key={name} value={name} />
              ))}
            </datalist>
          </>
        )}

        {!isFB && !isFunction && (
          <div>
            <label className="block text-xs text-[var(--text-tertiary)] mb-1">{t('a11y.ld.variable')}</label>
            <TextField
              bare
              aria-label={t('a11y.ld.variable')}
              type="text"
              value={variable}
              onChange={(e) => setVariable(e.target.value)}
              className={
                'w-full bg-[var(--color-surface-700)] border border-[var(--border-color)] rounded px-2 py-1 text-sm ' +
                'text-[var(--text-secondary)]'
              }
              placeholder={t('ld.variableName')}
              list="ld-declared-symbols"
            />
            <datalist id="ld-declared-symbols">
              {symbols.map((name) => (
                <option key={name} value={name} />
              ))}
            </datalist>
          </div>
        )}

        {isFB && (
          <>
            <div>
              <label className="block text-xs text-[var(--text-tertiary)] mb-1">{t('ld.instanceName')}</label>
              <TextField
                bare
                aria-label={t('a11y.ld.fbInstance')}
                type="text"
                value={fbInstance}
                onChange={(e) => setFbInstance(e.target.value)}
                className={
                  'w-full bg-[var(--color-surface-700)] border border-[var(--border-color)] rounded px-2 py-1 text-sm ' +
                  'text-[var(--text-secondary)]'
                }
                placeholder={t('ld.instanceName')}
              />
            </div>

            {fbPorts.inputs.map((pin) => {
              const label = t('ld.fbInputPin', { pin: pin.name, type: pin.type });
              const isBool = pin.type.toUpperCase() === 'BOOL';
              const isDefaultPower = defaultPower !== undefined && pin.name.toUpperCase() === defaultPower.toUpperCase();
              // no example preset: an empty PT is not written and the block runs with PT = T#0s, a T#1s hint would read as a default
              const placeholder = isDefaultPower ? t('ld.rungPowerDefault') : isBool ? t('ld.fbPinPlaceholder') : undefined;
              const fieldId = `ld-fb-in-${element.id}-${pin.name}`;
              return (
                <div key={`in-${pin.name}`}>
                  <label htmlFor={fieldId} className="block text-xs text-[var(--text-tertiary)] mb-1">
                    {label}
                  </label>
                  <TextField
                    bare
                    id={fieldId}
                    type="text"
                    value={paramValues[pin.name] ?? ''}
                    onChange={(e) => {
                      setParamValues((prev) => ({ ...prev, [pin.name]: e.target.value }));
                      setValidationErrors([]);
                    }}
                    aria-label={label}
                    className={
                      'w-full bg-[var(--color-surface-700)] border border-[var(--border-color)] rounded px-2 py-1 text-sm ' +
                      'text-[var(--text-secondary)] font-mono'
                    }
                    placeholder={placeholder}
                    list={isBool ? 'ld-declared-symbols-bool' : 'ld-declared-symbols'}
                  />
                </div>
              );
            })}

            {fbPorts.outputs.map((pin) => {
              const label = t('ld.fbOutputPin', { pin: pin.name, type: pin.type });
              const fieldId = `ld-fb-out-${element.id}-${pin.name}`;
              return (
                <div key={`out-${pin.name}`}>
                  <label htmlFor={fieldId} className="block text-xs text-[var(--text-tertiary)] mb-1">
                    {label}
                  </label>
                  <TextField
                    bare
                    id={fieldId}
                    type="text"
                    value={outputValues[pin.name] ?? ''}
                    onChange={(e) => {
                      setOutputValues((prev) => ({ ...prev, [pin.name]: e.target.value }));
                      setValidationErrors([]);
                    }}
                    aria-label={label}
                    className={
                      'w-full bg-[var(--color-surface-700)] border border-[var(--border-color)] rounded px-2 py-1 text-sm ' +
                      'text-[var(--text-secondary)] font-mono'
                    }
                    placeholder={t('ld.fbOutputVariable')}
                    list="ld-declared-symbols"
                  />
                </div>
              );
            })}

            <datalist id="ld-declared-symbols">
              {symbols.map((name) => (
                <option key={name} value={name} />
              ))}
            </datalist>
            <datalist id="ld-declared-symbols-bool">
              <option value="CONNECTED" />
              {symbols.map((name) => (
                <option key={name} value={name} />
              ))}
            </datalist>

            {validationErrors.length > 0 && (
              <div
                role="alert"
                className={
                  'text-xs text-[var(--color-accent-red)] bg-[color-mix(in_srgb,var(--color-accent-red)_12%,transparent)] ' +
                  'border border-[var(--color-accent-red)] rounded px-2 py-1.5 space-y-1'
                }
              >
                {validationErrors.map((err, idx) => (
                  <div key={idx}>{err}</div>
                ))}
              </div>
            )}
          </>
        )}

        {/* Comment field - available for all element types */}
        <div>
          <label className="block text-xs text-[var(--text-tertiary)] mb-1">{t('ld.comment')}</label>
          <Textarea
            bare
            aria-label={t('a11y.ld.comment')}
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            rows={2}
            className={
              'w-full bg-[var(--color-surface-700)] border border-[var(--border-color)] rounded px-2 py-1 text-sm ' +
              'text-[var(--text-secondary)] resize-none'
            }
            placeholder={t('ld.optionalDescription')}
          />
        </div>

        <div className="flex gap-2 pt-2">
          <Button
            variant="bare"
            onClick={handleSave}
            className="flex-1 bg-[var(--color-accent-blue)] hover:opacity-90 text-[var(--color-on-accent)] text-sm py-1.5
                       rounded transition-colors"
          >
            {t('toolbar.save.title')}
          </Button>
          <Button
            variant="bare"
            onClick={onClose}
            className="flex-1 bg-[var(--color-surface-700)]
                       hover:bg-[color-mix(in_srgb,var(--text-primary)_12%,transparent)] text-[var(--text-secondary)] text-sm py-1.5
                       rounded transition-colors"
          >
            {t('common.cancel')}
          </Button>
        </div>
      </div>
    </div>
  );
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
  // the element whose properties are open: the panel is asked for, selecting an element by keyboard does not open it
  const [propertiesFor, setPropertiesFor] = useState<string | null>(null);
  // which rung the keyboard asked to comment on, and how many times: a rung compares its own count, so moving the cursor onto it asks for
  // nothing
  const [commentRequest, setCommentRequest] = useState({ rungId: '', count: 0 });
  const [focusRequest, setFocusRequest] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const projectBlocks = useProjectBlocks();
  const projectGlobals = useProjectGlobals();

  const lastModelRef = useRef(model);
  useEffect(() => {
    if (lastModelRef.current === model) return;
    lastModelRef.current = model;
    const remembered = selectionOfIds(getVisualSelection(fileKey));
    selectionRef.current = remembered;
    setSelection(remembered);
  }, [fileKey, model]);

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

  useEffect(() => {
    latestModelRef.current = normalizedModel;
  }, [normalizedModel]);

  // The values of the variables the elements show: what the map says the program holds, forced or faulted as the user and the poll say, and
  // unavailable otherwise
  const debugValues = useMemo(() => debugValuesOf(monitor), [monitor]);

  const symbolNames = useMemo(() => declaredSymbols(normalizedModel.variables).map((symbol) => symbol.name), [normalizedModel.variables]);
  const askedElement = useMemo<LDElementType | null>(() => {
    if (ask?.kind !== 'bind') return null;
    return (
      normalizedModel.rungs.flatMap((rung) => rung.grid?.flat() ?? []).find((cell) => cell.element?.id === ask.elementId)?.element ?? null
    );
  }, [ask, normalizedModel]);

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

  // Add a row to a rung (for parallel branches)
  const handleAddRow = useCallback(
    (rungId: string) => {
      if (readOnly || !onChange) return;

      const rung = normalizedModel.rungs.find((r) => r.id === rungId);
      if (!rung) return;

      const updatedRung = addRow(rung);
      handleRungChange(rungId, updatedRung);
    },
    [normalizedModel, handleRungChange, readOnly, onChange],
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
      setPropertiesFor(element?.id ?? null);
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
      setPropertiesFor(selected?.id ?? null);
      if (parsed.kind === 'cell') placeCursor({ rungId: rung.id, row: parsed.row!, col: parsed.col! });
      else if (selected && selected.row !== undefined && selected.col !== undefined)
        placeCursor({ rungId: rung.id, row: selected.row, col: selected.col });
      requestAnimationFrame(() => {
        [...document.querySelectorAll('[data-ld-rung-id]')]
          .find((node) => node.getAttribute('data-ld-rung-id') === rung.id)
          ?.scrollIntoView?.({ block: 'center' });
      });
    },
    [normalizedModel, placeCursor, select],
  );
  useElementSelection(selectSourceElement);

  // Handle element property update
  const handleElementUpdate = useCallback(
    (updated: LDElementType) => {
      if (!selectedRungId || !onChange) return;

      const rung = normalizedModel.rungs.find((r) => r.id === selectedRungId);
      if (!rung || !rung.grid) return;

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
        `element:${updated.id}`,
      );
    },
    [normalizedModel, selectedRungId, handleRungChange, onChange],
  );

  // What a command of the keyboard leaves: the cursor, what is announced, the document as one gesture, and what to ask next
  const applyOutcome = useCallback(
    (outcome: LDOutcome) => {
      placeCursor(outcome.cursor);
      setStatus(outcome.say);
      if (outcome.changed) {
        latestModelRef.current = outcome.model;
        commit(outcome.model, outcome.selection ?? selectionRef.current);
      } else if (outcome.selection) {
        select(outcome.selection);
      }
      const next = outcome.prompt;
      if (next?.kind === 'comment') setCommentRequest((current) => ({ rungId: next.rungId, count: current.count + 1 }));
      else if (next?.kind === 'select') setPropertiesFor(next.elementId);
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
          commit(pasted, copiedRung ? { rungId: copiedRung.id, elementId: null } : NO_SELECTION);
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
          // Ladder has no zoom: its rungs use the width of the view, so fitting shows every rung from its left edge
          for (const scroller of rootRef.current?.querySelectorAll<HTMLElement>('[data-ld-rung-id] .overflow-x-auto') ?? [])
            scroller.scrollLeft = 0;
          announce(t('editor.fit.ladder'));
          return;
        case 'clearSelection':
          select(NO_SELECTION);
          setPropertiesFor(null);
          return;
        default:
          applyOutcome(runLDCommand(latestModelRef.current, at, command, argument));
      }
    },
    [applyOutcome, breakpoints, commit, fileKey, onChange, projectBlocks, projectGlobals, readOnly, select, selectedRungId, t],
  );

  // The menu of a rung acts on that rung: the cursor goes to it when it is elsewhere, and a command runs at the cursor (UX-033)
  const focusRung = useCallback(
    (rungId: string) => {
      if (cursorRef.current?.rungId !== rungId) placeCursor({ rungId, row: 0, col: 0 });
      select({ rungId, elementId: null });
    },
    [placeCursor, select],
  );
  const runOnRung = useCallback(
    (command: string, rungId: string) => {
      runCommand(command, undefined, cursorRef.current?.rungId === rungId ? cursorRef.current : { rungId, row: 0, col: 0 });
    },
    [runCommand],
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
          openContextMenuOn(rung.querySelector('svg') ?? rung);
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
      insertItem({ type: item.type, fbType: item.fbType, functionName: item.functionName, category: item.category }, { rungId, row, col });
    },
    [insertItem],
  );

  // after a command the cursor is made visible, and the focus is on its element so that a reader announces it
  useEffect(() => {
    const at = cursorRef.current;
    if (focusRequest === 0 || !at) return;
    let frame = 0;
    // the list that was just answered is still being removed in the first frame: the focus waits for it
    const focus = (attempt: number) => {
      frame = requestAnimationFrame(() => {
        if (document.querySelector('[data-keyboard-picker]')) {
          if (attempt < 20) focus(attempt + 1);
          return;
        }
        const rung = [...document.querySelectorAll('[data-ld-rung-id]')].find((node) => node.getAttribute('data-ld-rung-id') === at.rungId);
        rung?.querySelector('[data-ld-cursor]')?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
        const element = rung?.querySelector(`[data-ld-cell="${at.row},${at.col}"] [data-ld-element-id]`) as HTMLElement | null;
        (element ?? rootRef.current)?.focus({ preventScroll: true });
      });
    };
    focus(0);
    return () => cancelAnimationFrame(frame);
  }, [focusRequest]);

  return (
    <div
      ref={rootRef}
      className="zplc-visual-editor w-full h-full flex overflow-hidden"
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
            <Tooltip content={`${t('editor.fit.button')} (Ctrl+Alt+0)`}>
              <Button variant="secondary" size="sm" onClick={() => runCommand('fitView')}>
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

        {/* Rungs container */}
        <div className="flex-1 overflow-y-auto p-4">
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
                    <LDRungMenu
                      rungId={rung.id}
                      index={idx}
                      count={normalizedModel.rungs.length}
                      readOnly={readOnly}
                      canPaste={hasCopied}
                      onOpen={focusRung}
                      onCommand={runOnRung}
                    >
                      <LDRungGrid
                        rung={rung}
                        onChange={(updated) => handleRungChange(rung.id, updated)}
                        onElementSelect={(el) => handleElementSelect(el, rung.id)}
                        onElementDelete={(el) => handleElementDelete(rung.id, el)}
                        selectedElementId={selectedRungId === rung.id ? selectedElement?.id : null}
                        onInsert={(item, row, col) => dropItem(item, rung.id, row, col)}
                        cursor={cursor?.rungId === rung.id ? cursor : null}
                        onCursor={(row, col) => placeCursor({ rungId: rung.id, row, col })}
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
                      <div className="absolute -top-2 -right-2 flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                        {/* Add row button */}
                        <Button
                          variant="bare"
                          aria-label={t('ld.addParallelBranch')}
                          tooltip={t('ld.addParallelBranch')}
                          onClick={() => handleAddRow(rung.id)}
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

        {/* Legend */}
        <div className="px-4 py-2 bg-[var(--color-surface-800)] border-t border-[var(--border-color)]">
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
            <span className="ml-auto text-[var(--text-tertiary)]">{t('ld.arrowsMoveTheCursor')}</span>
          </div>
        </div>

        {/* Element properties panel */}
        {selectedElement && !readOnly && propertiesFor === selectedElement.id && (
          <ElementProperties
            key={selectedElement.id}
            element={selectedElement}
            symbols={symbolNames}
            variables={normalizedModel.variables}
            projectBlocks={projectBlocks}
            onChange={handleElementUpdate}
            onClose={() => {
              select({ rungId: selectedRungId, elementId: null });
              setPropertiesFor(null);
            }}
          />
        )}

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
