/**
 * MathNode - Custom ReactFlow node for math operators
 *
 * Renders ADD, SUB, MUL, DIV, MOD, ABS, and MAX, MIN, LIMIT, SEL, MUX.
 */

import { memo } from 'react';
import type { NodeProps } from '@xyflow/react';
import NodeComment from './NodeComment';
import { Pins } from './Pins';
import { pinsOf } from './pinsOf';
import { Tooltip } from '../../../ui';

interface MathData {
  type: string;
  comment?: string;
  onChangeData?: (nodeId: string, data: Record<string, unknown>) => void;
  readOnly?: boolean;
}

const MathNode = memo(({ id, data, selected }: NodeProps) => {
  const { type, comment, onChangeData, readOnly } = data as unknown as MathData;
  const pins = pinsOf(data);

  // Get operator symbol
  const getSymbol = () => {
    switch (type) {
      case 'ADD':
        return '+';
      case 'SUB':
        return '−';
      case 'MUL':
        return '×';
      case 'DIV':
        return '÷';
      case 'MOD':
        return '%';
      case 'ABS':
        return '|x|';
      case 'MAX':
        return 'MAX';
      case 'MIN':
        return 'MIN';
      case 'LIMIT':
        return 'LIM';
      case 'SEL':
        return 'SEL';
      case 'MUX':
        return 'MUX';
      default:
        return '?';
    }
  };

  const inputCount = pins.inputs.length;
  const portHeight = 20;
  const bodyHeight = Math.max(Math.max(inputCount, pins.outputs.length) * portHeight + 16, 50);

  return (
    <div className="zplc-visual-node flex flex-col items-center">
      <Tooltip content={comment || type}>
        <div
          className={`
            ${type.length > 2 && !['ADD', 'SUB', 'MUL', 'DIV', 'MOD', 'ABS'].includes(type) ? 'w-20' : 'w-16'} rounded border-2
            zplc-visual-card relative bg-[var(--visual-node)] border-[var(--color-accent-blue)]
            ${selected ? 'ring-2 ring-[var(--color-accent-blue)]' : ''}
          `}
        >
          {/* Math body */}
          <div className="relative flex items-center justify-center" style={{ height: bodyHeight }}>
            <Pins side="input" pins={pins.inputs} top={(index) => 12 + index * portHeight + (bodyHeight - inputCount * portHeight) / 2} />

            {/* Symbol */}
            <span className={`font-bold text-[var(--text-primary)] ${type.length > 1 ? 'text-xs' : 'text-2xl'}`}>{getSymbol()}</span>

            <Pins side="output" pins={pins.outputs} />
          </div>

          {/* Type label */}
          <div className="bg-[var(--color-surface-700)] px-1 py-0.5 text-center rounded-b border-t border-[var(--border-color)]">
            <span className="text-[length:var(--font-size-caption)] text-[var(--text-tertiary)] font-mono">{type}</span>
          </div>
        </div>
      </Tooltip>
      <NodeComment nodeId={id} comment={comment} onChange={onChangeData} readOnly={readOnly} />
    </div>
  );
});

MathNode.displayName = 'MathNode';

export default MathNode;
