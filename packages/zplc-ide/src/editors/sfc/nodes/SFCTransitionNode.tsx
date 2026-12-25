/**
 * SFCTransitionNode - Custom ReactFlow node for SFC Transitions
 *
 * Renders a Transition bar per IEC 61131-3 SFC specification:
 * - Heavy horizontal bar connecting steps
 * - Small condition text attached to the bar
 * - The condition in ST syntax, which the editor asks for (F2, or a double click)
 * - Debug mode: Shows condition evaluation result and highlights active transitions
 */

import { memo } from 'react';
import { Handle, Position, type NodeProps } from '@xyflow/react';
import { Zap } from 'lucide-react';
import { SignalChip, Tooltip } from '../../../ui';
import { useT } from '../../../i18n';
import { SIGNAL_TEXT_CLASS, signalTone } from '../../../theme/signalTone';

interface TransitionData {
  condition: string;
  comment?: string;
  priority?: number;
  // Debug properties
  debugActive?: boolean;
  conditionResult?: boolean; // Current evaluation of the condition
  isArmed?: boolean; // True if preceding step is active
  wasFired?: boolean; // True if this transition just fired
  /** A variable of the condition is forced or could not be read (UX-009). */
  forced?: boolean;
  fault?: boolean;
}

const SFCTransitionNode = memo(({ data, selected }: NodeProps) => {
  const {
    condition,
    comment,
    priority,
    debugActive = false,
    conditionResult,
    isArmed = false,
    wasFired = false,
    forced = false,
    fault = false,
  } = data as unknown as TransitionData;

  const { t } = useT();

  // Determine visual state: the condition in the signal vocabulary (a result that was not read is unknown, never FALSE)
  const tone = signalTone({ forced, fault, type: 'BOOL', value: conditionResult ?? null });
  const isConditionTrue = debugActive && tone === 'true';
  const showFired = debugActive && wasFired;
  const resultWord =
    tone === 'forced' || tone === 'fault'
      ? t(`canvas.state.${tone}`)
      : conditionResult === undefined
        ? t('canvas.state.unavailable').toLowerCase()
        : conditionResult
          ? 'TRUE'
          : 'FALSE';

  // The bar is the TRUE token when the transition fired or is armed with a TRUE condition; the Zap mark and the text say it too
  const barColorClass = showFired || (isArmed && isConditionTrue) ? 'bg-[var(--signal-true-border)]' : 'bg-[var(--visual-wire)]';

  return (
    <div className="zplc-visual-node sfc-transition-node relative h-[80px] w-[120px]">
      {/* Top connection point */}
      <Handle
        type="target"
        position={Position.Top}
        id="in"
        className={
          '!h-3 !w-3 !-top-1.5 !left-[60px] !border-2 !border-[var(--color-accent-blue)] !bg-[var(--color-accent-blue)] ' +
          'transition-colors'
        }
      />

      {/* 2 px wide and centred on the wires, at 60 px */}
      <div className="sfc-transition-axis absolute left-[59px] top-0 h-full border-l-2 border-[var(--visual-wire)]" aria-hidden="true" />
      {/* Transition bar is the IEC flow center; condition is an annotation to its right. */}
      <div className="absolute left-[28px] top-[38px] h-[3px] w-16">
        {/* The horizontal transition bar */}
        <Tooltip content={comment || condition}>
          <div
            className={`relative
              h-[3px] w-16 transition-all duration-200
              ${barColorClass}
              ${selected ? 'ring-2 ring-[var(--color-accent-blue)]' : ''}
            `}
          >
            {/* Fired indicator */}
            {showFired && (
              <Zap
                size={10}
                className="absolute -top-2 left-1/2 -translate-x-1/2 text-[var(--signal-true-fg)]"
                aria-label={t('sfc.transition.fired')}
              />
            )}
          </div>
        </Tooltip>

        {/* Condition text with debug value */}
        <div className="absolute left-full top-1/2 ml-3 -translate-y-1/2">
          <div data-sfc-guard className="w-max min-w-[60px] max-w-[180px] cursor-pointer">
            <div
              className={`flex items-center gap-1 px-1 py-0.5 font-mono text-xs transition-colors
                ${debugActive ? SIGNAL_TEXT_CLASS[tone] : 'text-[var(--text-primary)] hover:text-[var(--color-accent-blue)]'}`}
            >
              {priority !== undefined && (
                <Tooltip content={t('declare.priority.shown', { priority })}>
                  <span
                    data-sfc-priority
                    aria-label={t('declare.priority.shown', { priority })}
                    role="note"
                    className="shrink-0 rounded border border-[var(--border-color)] px-1 text-[var(--text-secondary)]"
                  >
                    {priority}
                  </span>
                </Tooltip>
              )}
              {/* four lines hold some 90 characters; a longer one ends with "…" and is whole on hover and on focus */}
              <span className="zplc-cut zplc-cut-note line-clamp-4 min-w-0 [overflow-wrap:anywhere]">
                {condition || t('editors.sfc.true')}
              </span>
            </div>
          </div>
          {/* Comment (if present and not debugging): below the condition, however many lines it takes */}
          {comment && !debugActive && (
            <div
              data-sfc-transition-comment
              className={
                'zplc-cut zplc-cut-note absolute left-7 top-full w-[150px] px-1 text-left text-[length:var(--font-size-caption)] italic ' +
                'text-[var(--text-tertiary)] line-clamp-2'
              }
            >
              {comment}
            </div>
          )}
        </div>
      </div>

      {/* Debug status below transition */}
      {debugActive && (
        <div className="absolute left-[132px] top-full mt-1 flex items-center gap-1 text-[length:var(--font-size-caption)]">
          <span className="text-[var(--text-secondary)]">{isArmed ? t('editors.sfc.armed') : t('editors.sfc.waiting')}</span>
          <SignalChip tone={tone} detail={resultWord} />
        </div>
      )}

      {/* Bottom connection point */}
      <Handle
        type="source"
        position={Position.Bottom}
        id="out"
        className={
          '!h-3 !w-3 !-bottom-1.5 !left-[60px] !border-2 !border-[var(--color-accent-blue)] !bg-[var(--color-accent-blue)] ' +
          'transition-colors'
        }
      />
    </div>
  );
});

SFCTransitionNode.displayName = 'SFCTransitionNode';

export default SFCTransitionNode;
