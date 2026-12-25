/**
 * LogicGateNode - Custom ReactFlow node for logic gates
 *
 * Renders AND, OR, NOT, XOR, NAND, NOR gates with IEC-style symbols.
 */

import { memo } from 'react';
import type { NodeProps } from '@xyflow/react';
import NodeComment from './NodeComment';
import { Pins } from './Pins';
import { pinsOf, widthOf } from './pinsOf';
import { Tooltip } from '../../../ui';

interface LogicGateData {
  type: string;
  comment?: string;
  onChangeData?: (nodeId: string, data: Record<string, unknown>) => void;
  readOnly?: boolean;
}

const LogicGateNode = memo(({ id, data, selected }: NodeProps) => {
  const { type, comment, onChangeData, readOnly } = data as unknown as LogicGateData;
  const pins = pinsOf(data);

  // Gate symbol
  const getSymbol = () => {
    switch (type) {
      case 'AND':
        return '&';
      case 'OR':
        return '≥1';
      case 'NOT':
        return '1';
      case 'XOR':
        return '=1';
      case 'NAND':
        return '&';
      case 'NOR':
        return '≥1';
      default:
        return '?';
    }
  };

  const isInverted = type === 'NAND' || type === 'NOR' || type === 'NOT';
  const inputCount = pins.inputs.length;
  const portHeight = 24;
  const bodyHeight = Math.max(Math.max(inputCount, pins.outputs.length) * portHeight + 16, 50);

  return (
    <div className="zplc-visual-node flex flex-col items-center">
      <Tooltip content={comment || type}>
        <div
          className={`
            ${widthOf(pins)} rounded border-2 
            ${selected ? 'border-[var(--color-accent-blue)] ring-2 ring-[var(--color-accent-blue)]' : 'border-[var(--border-color)]'}
            zplc-visual-card relative bg-[var(--visual-node)]
          `}
        >
          {/* Gate body */}
          <div className="relative flex items-center justify-center" style={{ height: bodyHeight }}>
            <Pins side="input" pins={pins.inputs} top={(index) => 12 + index * portHeight + (bodyHeight - inputCount * portHeight) / 2} />

            {/* Symbol */}
            <span className="text-xl font-bold text-[var(--text-primary)]">{getSymbol()}</span>

            {/* The inversion bubble, beside the output */}
            {isInverted && (
              <div
                className="absolute right-0 top-1/2 -mr-1 h-2 w-2 -translate-y-1/2 rounded-full border-2
                           border-[var(--text-primary)] bg-[var(--visual-node)]"
              />
            )}
            <Pins side="output" pins={pins.outputs} />
          </div>

          {/* Type label */}
          <div className="bg-[var(--color-surface-700)] px-1 py-0.5 text-center rounded-b border-t border-[var(--border-color)]">
            <span className="text-[length:var(--font-size-caption)] text-[var(--text-tertiary)] font-mono">{type}</span>
          </div>
        </div>
      </Tooltip>

      {/* Editable comment below node */}
      <NodeComment nodeId={id} comment={comment} onChange={onChangeData} readOnly={readOnly} />
    </div>
  );
});

LogicGateNode.displayName = 'LogicGateNode';

export default LogicGateNode;
