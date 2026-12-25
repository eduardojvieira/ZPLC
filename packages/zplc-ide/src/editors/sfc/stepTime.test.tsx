/** LNG-025: the time of an L or a D action is part of what the step does, so the step shows it. */
import { expect, it } from 'bun:test';
import type { ComponentType } from 'react';
import { ReactFlowProvider } from '@xyflow/react';
import { renderToStaticMarkup } from 'react-dom/server';
import { stubProjectLoader } from '../../test/dom';

await stubProjectLoader();
const { default: SFCStepNode } = await import('./nodes/SFCStepNode');

it('a step shows the time of its timed actions, and the qualifier alone of the others', () => {
  const Step = SFCStepNode as unknown as ComponentType<Record<string, unknown>>;
  const actions = [
    { qualifier: 'D', time: 'T#2s', actionName: 'Fill' },
    { qualifier: 'N', actionName: 'Mix' },
  ];
  const markup = renderToStaticMarkup(
    <ReactFlowProvider>
      <Step id="s" data={{ name: 'Fill', isInitial: false, actions }} selected={false} />
    </ReactFlowProvider>,
  );
  expect(markup).toContain('>D T#2s</div>');
  expect(markup).toContain('>N</div>');
});
