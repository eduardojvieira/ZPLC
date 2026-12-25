/** R4-07: a block shows the preset it runs with, however the file writes the constant wired to it. */
import { describe, expect, it } from 'bun:test';
import { ReactFlowProvider, type NodeProps } from '@xyflow/react';
import { setupDom } from '../../test/dom';
import { getDefaultPorts, type FBDBlock } from '../../models/fbd';
import { pinValuesOf } from './pinState';

const dom = await setupDom();
const { default: FunctionBlockNode } = await import('./nodes/FunctionBlockNode');

/** What the block shows beside its pins while it runs, with a constant wired to one of them. */
function shown(type: string, pin: string, value: unknown, dataType: string): string[] {
  const blocks = [
    { id: 'k', type: 'constant', value, dataType, position: { x: 0, y: 0 } },
    { id: 'b', type, instanceName: 'B1', position: { x: 0, y: 0 } },
  ] as FBDBlock[];
  const wire = { id: 'w', from: { block: 'k', port: 'OUT' }, to: { block: 'b', port: pin } };
  const pinValues = pinValuesOf(blocks, [wire], new Map()).get('b');
  const props = { id: 'b', data: { type, instanceName: 'B1', debugActive: true, pinValues }, selected: false } as unknown as NodeProps;
  const { container, unmount } = dom.render(
    <ReactFlowProvider>
      <FunctionBlockNode {...props} />
    </ReactFlowProvider>,
  );
  const text = getDefaultPorts(type).inputs.map(({ name }, index) => {
    const row = container.querySelectorAll('.react-flow__handle-left')[index]!.parentElement!;
    return `${name} ${row.textContent!.slice(name.length)}`;
  });
  unmount();
  return text;
}

describe('R4-07 the presets of the FBD blocks while they run', () => {
  it('shows the time of every timer, written as text or as a number', () => {
    for (const type of ['TON', 'TOF', 'TP']) {
      expect(shown(type, 'PT', 'T#500ms', 'TIME').join()).toContain('PT 500ms');
      expect(shown(type, 'PT', 'TIME#1m30s', 'TIME').join()).toContain('PT 1m30.0s');
      expect(shown(type, 'PT', 2500, 'TIME').join()).toContain('PT 2.5s');
    }
  });

  it('shows the count of every counter, and FALSE for a constant written as text', () => {
    for (const type of ['CTU', 'CTD', 'CTUD']) expect(shown(type, 'PV', '10', 'INT').join()).toContain('PV 10');
    expect(shown('CTU', 'R', 'FALSE', 'BOOL').join()).toContain('FALSE');
    expect(shown('CTU', 'R', 'FALSE', 'BOOL').join()).not.toContain('TRUE');
  });

  it('shows a text it cannot read as it is written, and never as 0ms', () => {
    expect(shown('TON', 'PT', 'T#oops', 'TIME').join()).toContain('PT T#oops');
  });
});
