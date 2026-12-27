/**
 * SFCStepNode - Custom ReactFlow node for SFC Steps
 *
 * Renders a Step box per IEC 61131-3 SFC specification:
 * - Single border for regular steps
 * - Double border for initial step
 * - Attached action block showing associated actions
 * - Debug mode: Shows active state with animation and time in step
 */

import { memo, useState, useCallback, useRef, useEffect } from 'react';
import { Handle, Position, type NodeProps } from '@xyflow/react';
import { Timer } from 'lucide-react';
import { SignalChip, TextField, Tooltip } from '../../../ui';
import { signalTone } from '../../../theme/signalTone';
import { t } from '../../../i18n';
import { isSaveKey } from '../../../commands/shortcuts';

interface StepAction {
  qualifier: string;
  actionName: string;
  /** For L and D: the time the action is limited to, or delayed by. */
  time?: string;
}

interface StepData {
  name: string;
  isInitial: boolean;
  actions?: StepAction[];
  comment?: string;
  // Debug properties
  debugActive?: boolean;
  isActive?: boolean;
  /** The debug map gave no state for the step, or it was not read: shown as unavailable, never as idle (LNG-006). */
  stateUnavailable?: boolean;
  /** The step variable is forced or could not be read (UX-009). */
  forced?: boolean;
  fault?: boolean;
  timeInStep?: number; // milliseconds
  activationCount?: number;
  readOnly?: boolean;
  onChangeData?: (nodeId: string, data: Record<string, unknown>) => void;
}

/**
 * Format time for display (e.g., 1.5s, 250ms)
 */
function formatTime(ms: number | undefined): string {
  if (ms === undefined || ms === null) return '';
  if (ms < 1000) return `${ms}ms`;
  if (ms < 60000) return `${(ms / 1000).toFixed(1)}s`;
  const minutes = Math.floor(ms / 60000);
  const seconds = ((ms % 60000) / 1000).toFixed(0);
  return `${minutes}m ${seconds}s`;
}

const SFCStepNode = memo(({ id, data, selected }: NodeProps) => {
  const {
    name,
    isInitial,
    actions,
    comment,
    debugActive = false,
    isActive = false,
    stateUnavailable = false,
    forced = false,
    fault = false,
    timeInStep,
    activationCount,
    readOnly = false,
    onChangeData,
  } = data as unknown as StepData;

  const [isEditing, setIsEditing] = useState(false);
  const [editName, setEditName] = useState(name);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isEditing && inputRef.current) {
      inputRef.current.focus();
      inputRef.current.select();
    }
  }, [isEditing]);

  useEffect(() => {
    if (!isEditing || readOnly || debugActive) {
      setEditName(name);
      if (readOnly || debugActive) setIsEditing(false);
    }
  }, [name, isEditing, readOnly, debugActive]);

  const handleSave = useCallback(() => {
    const trimmed = editName.trim();
    if (trimmed && trimmed !== name) {
      onChangeData?.(id, { name: trimmed });
    }
    setIsEditing(false);
  }, [id, editName, name, onChangeData]);

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        handleSave();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        setEditName(name);
        setIsEditing(false);
      }
      // Keep the keys from the canvas, but let Save through: it applies this field first and saves
      if (!isSaveKey(e)) e.stopPropagation();
    },
    [handleSave, name],
  );

  // Determine visual state based on debug mode
  const isStepActive = debugActive && isActive;
  // the step in the signal vocabulary: active is a confirmed TRUE, idle is FALSE, a state that was not read is unknown
  const tone = signalTone({ forced, fault, type: 'BOOL', value: stateUnavailable ? null : isActive });
  const stateWord =
    tone === 'forced' || tone === 'fault'
      ? t(`canvas.state.${tone}`)
      : t(stateUnavailable ? 'canvas.state.unavailable' : isStepActive ? 'canvas.state.active' : 'canvas.state.idle');

  // Dynamic classes based on state
  const stepBoxClasses = `
    relative h-[56px] w-[120px] rounded-[2px] transition-all duration-200
    ${
      isInitial
        ? isStepActive
          ? 'border-4 border-double border-[var(--signal-true-border)] bg-[var(--signal-true-bg)]'
          : 'border-4 border-double border-[var(--color-accent-blue)] bg-[var(--visual-node)]'
        : isStepActive
          ? 'border-[3px] border-[var(--signal-true-border)] bg-[var(--signal-true-bg)]'
          : 'border-2 border-[var(--border-color)] bg-[var(--visual-node)]'
    }
    ${selected ? 'ring-2 ring-[var(--color-accent-blue)]' : ''}
  `;

  return (
    <div className="zplc-visual-node sfc-step-node relative h-[56px] w-[120px]">
      {/* Top connection point */}
      <Handle
        type="target"
        position={Position.Top}
        id="in"
        className="!h-3 !w-3 !-top-1.5 !border-2 !border-[var(--color-accent-blue)] !bg-[var(--color-accent-blue)] transition-colors"
      />

      {/* Step box */}
      <Tooltip content={comment}>
        <div className={`sfc-step-box flex h-full w-full items-center justify-center ${stepBoxClasses}`}>
          {/* Step name */}
          <div
            className="relative w-full cursor-pointer px-1 text-center"
            onDoubleClick={() => !debugActive && !readOnly && setIsEditing(true)}
          >
            {isEditing ? (
              <TextField
                bare
                aria-label={t('a11y.sfc.stepName')}
                ref={inputRef}
                type="text"
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                onBlur={handleSave}
                onKeyDown={handleKeyDown}
                className="w-full bg-transparent text-center text-[var(--text-primary)] font-semibold
                           border-b border-[var(--border-color)]"
                onClick={(e) => e.stopPropagation()}
              />
            ) : (
              <span
                className={
                  `zplc-cut line-clamp-2 [overflow-wrap:anywhere] text-center font-semibold ` +
                  `leading-tight ${isStepActive ? 'text-[var(--signal-true-fg)]' : 'text-[var(--text-primary)]'}`
                }
              >
                {name}
              </span>
            )}
          </div>
        </div>
      </Tooltip>

      {/* Debug information is an annotation; it must not change the IEC block geometry. */}
      {debugActive && (
        <div
          className={
            'absolute top-full left-1/2 z-10 mt-1 w-[120px] -translate-x-1/2 border border-[var(--border-color)] ' +
            'bg-[var(--color-surface-700)] px-2 py-1 text-center'
          }
        >
          <div className="flex items-center justify-center gap-2 text-[length:var(--font-size-caption)]">
            {/* State: the glyph and the word say it as well as the colour */}
            <SignalChip tone={tone} detail={stateWord} />

            {/* Time in step (only when active or has time) */}
            {(isStepActive || timeInStep !== undefined) && timeInStep !== undefined && timeInStep > 0 && (
              <div className="flex items-center gap-1 text-[var(--signal-value-fg)]">
                <Timer size={10} />
                <span className="font-mono">{formatTime(timeInStep)}</span>
              </div>
            )}
          </div>

          {/* Activation count */}
          {activationCount !== undefined && activationCount > 0 && (
            <div className="text-[length:var(--font-size-caption)] text-[var(--text-tertiary)] mt-0.5">
              {t('editors.sfc.activations', { count: activationCount })}
            </div>
          )}
        </div>
      )}

      {/* Associated actions block (to the right) */}
      {actions && actions.length > 0 && (
        <div data-sfc-actions className="absolute left-full top-1/2 z-10 ml-3 flex -translate-y-1/2 items-center gap-1">
          {/* Connection line */}
          <div className={`w-4 ${isStepActive ? 'h-[3px] bg-[var(--signal-true-border)]' : 'h-px bg-[var(--visual-wire)]'}`} />

          {/* Actions box */}
          <div
            className={`border rounded-[2px] text-xs ${
              isStepActive
                ? 'border-2 border-[var(--signal-true-border)] bg-[var(--color-surface-700)]'
                : 'border-[var(--border-color)] bg-[var(--color-surface-700)]'
            }`}
          >
            {actions.map((action, idx) => (
              <div
                key={idx}
                className={`flex items-center border-b last:border-b-0 ${
                  isStepActive ? 'border-[var(--signal-true-border)]' : 'border-[var(--border-color)]'
                }`}
              >
                {/* Qualifier */}
                <div
                  className={`px-1.5 py-1 font-mono border-r ${
                    isStepActive
                      ? 'bg-[var(--signal-true-bg)] text-[var(--signal-true-fg)] border-[var(--signal-true-border)]'
                      : 'bg-[var(--visual-panel)] text-[var(--text-secondary)] border-[var(--border-color)]'
                  }`}
                >
                  {action.time ? `${action.qualifier} ${action.time}` : action.qualifier}
                </div>
                {/* Action name */}
                <Tooltip content={action.actionName}>
                  <div
                    className={`max-w-[132px] break-words px-2 py-1 ${
                      isStepActive ? 'text-[var(--signal-true-fg)]' : 'text-[var(--text-secondary)]'
                    }`}
                  >
                    {action.actionName}
                  </div>
                </Tooltip>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Bottom connection point */}
      <Handle
        type="source"
        position={Position.Bottom}
        id="out"
        className="!h-3 !w-3 !-bottom-1.5 !border-2 !border-[var(--color-accent-blue)] !bg-[var(--color-accent-blue)] transition-colors"
      />

      {/* Comment (if present and not debugging): beside the line that leaves the step, not over it */}
      {comment && !debugActive && (
        <div
          className={
            'zplc-cut zplc-cut-note zplc-cut-tip line-clamp-1 absolute top-full left-1/2 ml-1 mt-1 w-[120px] px-1 text-left italic ' +
            'text-[length:var(--font-size-caption)] text-[var(--text-tertiary)]'
          }
        >
          {comment}
        </div>
      )}
    </div>
  );
});

SFCStepNode.displayName = 'SFCStepNode';

export default SFCStepNode;
