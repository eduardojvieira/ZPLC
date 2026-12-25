/**
 * VariableNode - Custom ReactFlow node for variables (read/write)
 *
 * Can act as:
 * - Input variable (read): has output handle only
 * - Output variable (write): has input handle only  
 * - Read/Write variable: has both handles
 */

import { memo } from 'react';
import type { NodeProps } from '@xyflow/react';
import NodeComment from './NodeComment';
import { Pins } from './Pins';
import { pinsOf } from './pinsOf';
import { useT } from '../../../i18n';
import { SignalValue, Tooltip } from '../../../ui';
import { SIGNAL_CUES, SIGNAL_TEXT_CLASS, sampleTone } from '../../../theme/signalTone';

interface VariableData {
  type: 'variable' | 'input' | 'output';
  variableName?: string;
  dataType?: string;
  address?: string; // e.g., "%Q0.0" for physical I/O
  comment?: string;
  onChangeData?: (nodeId: string, data: Record<string, unknown>) => void;
  readOnly?: boolean;
  /** Online: whether the program is running under Studio, and the value of each pin from the debug map (LNG-006). */
  debugActive?: boolean;
  pinValues?: Record<string, number | boolean | string | undefined>;
  /** Whether the user forces the variable, or it could not be read (UX-009). */
  pinFlags?: Record<string, { forced?: boolean; fault?: boolean } | undefined>;
}

/** What the node is, in the words of the variables table. */
const KIND = { variable: 'ld.fbOutputVariable', input: 'declare.section.inputs', output: 'declare.section.outputs' } as const;

const VariableNode = memo(({ id, data, selected }: NodeProps) => {
  const { t } = useT();
  const {
    type = 'variable',
    variableName = '???',
    dataType,
    address,
    comment,
    onChangeData,
    readOnly,
    debugActive,
    pinValues,
    pinFlags,
  } = data as unknown as VariableData;
  // a value the map does not give is unavailable, shown with a dash and not as FALSE
  const live = pinValues?.OUT ?? pinValues?.IN;
  const liveText = live === undefined ? '—' : typeof live === 'boolean' ? (live ? 'TRUE' : 'FALSE') : String(live);
  const flags = pinFlags?.OUT ?? pinFlags?.IN;
  const liveTone = sampleTone({
    value: live,
    type: typeof live === 'boolean' ? 'BOOL' : dataType,
    forced: flags?.forced,
    error: flags?.fault ? 'fault' : null,
  });

  const pins = pinsOf({ ...data, type });

  // Direction is a reference, not an energized/fault state.
  const getBorderColor = () => {
    return 'border-[var(--color-accent-blue)]';
  };

  const getHeaderColor = () => {
    return 'bg-[var(--visual-panel)] border-b border-[var(--border-color)]';
  };

  const getIcon = () => {
    if (type === 'input') return '→';
    if (type === 'output') return '←';
    return '↔';
  };

  return (
    <div className="zplc-visual-node flex flex-col items-center">
      <Tooltip content={comment}>
        <div
          className={`
            min-w-[124px] rounded border-2 
            zplc-visual-card bg-[var(--visual-node)]
            ${getBorderColor()}
            ${selected ? 'ring-2 ring-[var(--color-accent-blue)]' : ''}
          `}
        >
          {/* Header */}
          <div className={`${getHeaderColor()} px-2 py-1 flex items-center justify-center gap-1 rounded-t`}>
            <span className="text-[var(--text-primary)] text-xs">{getIcon()}</span>
            <span className="text-[var(--text-primary)] font-mono text-xs font-medium">{t(KIND[type]).toUpperCase()}</span>
          </div>

          {/* Variable name */}
          <div className="px-3 py-2 text-center relative">
            <Tooltip content={variableName}>
              <span className="block max-w-[156px] break-words text-[var(--text-primary)] font-mono text-sm">{variableName}</span>
            </Tooltip>

            <Pins side="input" pins={pins.inputs} />
            <Pins side="output" pins={pins.outputs} />
          </div>

          {debugActive && (
            <div
              className="px-2 py-0.5 text-center font-mono text-xs text-[var(--text-primary)] border-t border-[var(--border-color)]"
              data-live-value
            >
              {/* TRUE, FALSE and a dash say their state in words; a force and a fault also get the glyph and the word (UX-009) */}
              {liveTone === 'forced' || liveTone === 'fault' ? (
                <SignalValue tone={liveTone}>
                  {`${SIGNAL_CUES[liveTone].label} `}
                  {liveText}
                </SignalValue>
              ) : (
                <span data-signal={liveTone} className={SIGNAL_TEXT_CLASS[liveTone]}>
                  {liveText}
                </span>
              )}
            </div>
          )}

          {/* Footer with type/address info */}
          {(dataType || address) && (
            <div className="bg-[var(--color-surface-700)] px-2 py-0.5 text-center rounded-b border-t border-[var(--border-color)]">
              <span className="text-[length:var(--font-size-caption)] text-[var(--text-tertiary)] font-mono">{address || dataType}</span>
            </div>
          )}
        </div>
      </Tooltip>

      {/* Editable comment below node */}
      <NodeComment nodeId={id} comment={comment} onChange={onChangeData} readOnly={readOnly} />
    </div>
  );
});

VariableNode.displayName = 'VariableNode';

export default VariableNode;
