import { afterEach, describe, expect, it } from 'bun:test';
import type { ComponentProps } from 'react';
import { setupDom, stubProjectLoader } from '../test/dom';

const dom = await setupDom();
await stubProjectLoader();
const { bindCommands, resetCommandsForTest } = await import('./bus');
const { useCommandShortcuts } = await import('./useCommandHost');
const { useState } = await import('react');
const { ReactFlowProvider } = await import('@xyflow/react');
const NodeComment = (await import('../editors/fbd/nodes/NodeComment')).default;
const SFCStepNode = (await import('../editors/sfc/nodes/SFCStepNode')).default;

/** What the editor holds, and what each Save wrote. */
let doc = 'Old';
const saved: string[] = [];
afterEach(() => {
  resetCommandsForTest();
  saved.length = 0;
  doc = 'Old';
});

function Keys() {
  useCommandShortcuts();
  return null;
}
function Fbd() {
  const [comment, setComment] = useState<string | undefined>('Old');
  return (
    <div style={{ position: 'relative' }}>
      <NodeComment
        nodeId="n1"
        comment={comment}
        onChange={(_, d) => {
          doc = (d.comment as string | undefined) ?? '';
          setComment(d.comment as string | undefined);
        }}
      />
    </div>
  );
}
function Sfc() {
  const [name, setName] = useState('Old');
  const props = {
    id: 's1',
    selected: false,
    data: {
      name,
      onChangeData: (_: string, d: { name: string }) => {
        doc = d.name;
        setName(d.name);
      },
    },
  };
  return (
    <ReactFlowProvider>
      <SFCStepNode {...(props as unknown as ComponentProps<typeof SFCStepNode>)} />
    </ReactFlowProvider>
  );
}

describe('Ctrl+S in the in-place fields of the FBD and SFC editors', () => {
  for (const [name, Editor, typed] of [
    ['an FBD node comment', Fbd, 'New FBD'],
    ['an SFC step name', Sfc, 'NewSfc'],
  ] as const) {
    it(`saves the text typed in ${name}`, async () => {
      bindCommands({ 'file.save': () => void saved.push(doc) });
      const { user } = dom.render(
        <>
          <Keys />
          <Editor />
        </>,
      );
      await user.dblClick(dom.screen.getByText('Old'));
      const field = await dom.screen.findByRole('textbox');
      await user.clear(field);
      await user.type(field, typed);
      await user.keyboard('{Control>}s{/Control}');
      expect(saved).toEqual([typed]);
    });

    it(`keeps the other keys of ${name} away from the canvas`, async () => {
      const reached: string[] = [];
      const listen = (e: KeyboardEvent) => void reached.push(e.key);
      window.addEventListener('keydown', listen);
      try {
        const { user } = dom.render(<Editor />);
        await user.dblClick(dom.screen.getByText('Old'));
        const field = await dom.screen.findByRole('textbox');
        await user.type(field, 'x{Backspace}{Delete}');
        expect(reached).toEqual([]);
      } finally {
        window.removeEventListener('keydown', listen);
      }
    });
  }
});
