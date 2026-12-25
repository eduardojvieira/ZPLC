/**
 * ComparisonNode - Custom ReactFlow node for comparison operators
 *
 * Renders EQ, NE, LT, LE, GT, GE blocks.
 */

import { memo } from 'react';
import type { NodeProps } from '@xyflow/react';
import NodeComment from './NodeComment';
import { Pins } from './Pins';
import { pinsOf, widthOf } from './pinsOf';
import { Tooltip } from '../../../ui';

interface ComparisonData {
  type: string;
  comment?: string;
  onChangeData?: (nodeId: string, data: Record<string, unknown>) => void;
  readOnly?: boolean;
}

const ComparisonNode = memo(({ id, data, selected }: NodeProps) => {
  const { type, comment, onChangeData, readOnly } = data as unknown as ComparisonData;
  const pins = pinsOf(data);
  const count = Math.max(pins.inputs.length, pins.outputs.length);

  // Get operator symbol
  const getSymbol = () => {
    switch (type) {
      case 'EQ':
        return '=';
      case 'NE':
        return '≠';
      case 'LT':
        return '<';
      case 'LE':
        return '≤';
      case 'GT':
        return '>';
      case 'GE':
        return '≥';
      default:
        return '?';
    }
  };

  return (
    <div className="zplc-visual-node flex flex-col items-center">
      <Tooltip content={comment || type}>
        <div
          className={`
            ${widthOf(pins)} rounded border-2 
            zplc-visual-card relative bg-[var(--visual-node)] border-[var(--color-accent-blue)]
            ${selected ? 'ring-2 ring-[var(--color-accent-blue)]' : ''}
          `}
        >
          {/* Comparison body */}
          <div className="relative flex items-center justify-center" style={{ height: Math.max(56, count * 20 + 16) }}>
            <Pins side="input" pins={pins.inputs} top={pins.inputs.length === 2 ? (index) => (index === 0 ? '30%' : '70%') : undefined} />

            {/* Symbol */}
            <span className="text-2xl font-bold text-[var(--text-primary)]">{getSymbol()}</span>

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

ComparisonNode.displayName = 'ComparisonNode';

export default ComparisonNode;
