/** LNG-002: the pins a file gives a block are the ones that are drawn, and a wire that the program does not read is a problem. */
import { expect, it } from 'bun:test';
import type { ComponentType } from 'react';
import { ReactFlowProvider } from '@xyflow/react';
import { renderToStaticMarkup } from 'react-dom/server';
import { getDefaultPorts, parseFBDModel, type FBDBlock, type FBDModel, type FBDPort } from '../../models/fbd';
import { stubProjectLoader } from '../../test/dom';
import { transpileFBDToST } from '../../transpiler/fbdToST';
import { blockNodeData, nodesToBlocks } from './graphModel';

await stubProjectLoader();
const { getNodeType, nodeTypes } = await import('./nodes');

const markupOf = (block: FBDBlock): string => {
  const Block = nodeTypes[getNodeType(block.type) as keyof typeof nodeTypes] as unknown as ComponentType<Record<string, unknown>>;
  return renderToStaticMarkup(
    <ReactFlowProvider>
      <Block id={block.id} data={blockNodeData(block)} selected={false} />
    </ReactFlowProvider>,
  );
};
const inputsOf = (block: FBDBlock): string[] =>
  [...markupOf(block).matchAll(/<div [^>]*data-handleid="([^"]*)"[^>]*class="([^"]*)"/g)].flatMap(([, name, classes]) =>
    classes!.split(' ').includes('target') ? [name!] : [],
  );

const pin = (name: string, type = 'BOOL'): FBDPort => ({ name, type });
/** One block with a wire to each of its inputs, and its result in R. */
function wired(type: string, inputs: FBDPort[], result = 'BOOL'): FBDModel {
  const out = type === 'TON' ? 'Q' : 'OUT';
  const local = ['BOOL', 'INT', 'TIME'].flatMap((kind) => [1, 2, 3].map((n) => ({ name: `${kind[0]}${n}`, type: kind })));
  const sources = inputs.map((port, n) => ({
    id: `v${n}`,
    type: 'variable',
    variableName: `${port.type[0]}${n + 1}`,
    position: { x: 0, y: n * 80 },
  }));
  const document = {
    name: 'P',
    variables: { local: [...local, { name: 'R', type: result }], outputs: [] },
    blocks: [
      { id: 'it', type, instanceName: 'It', position: { x: 200, y: 0 }, inputs, outputs: [pin(out, result)] },
      ...sources,
      { id: 'r', type: 'output', variableName: 'R', position: { x: 400, y: 0 } },
    ],
    connections: [
      ...inputs.map((port, n) => ({ id: `w${n}`, from: { block: `v${n}`, port: 'OUT' }, to: { block: 'it', port: port.name } })),
      { id: 'o', from: { block: 'it', port: out }, to: { block: 'r', port: 'IN' } },
    ],
  };
  return parseFBDModel(JSON.stringify(document));
}

it('draws a gate of three inputs, and a subtraction whose file names its inputs in another order, as the program takes them', () => {
  const gate = wired('AND', [pin('IN1'), pin('IN2'), pin('IN3')]);
  expect(transpileFBDToST(gate).source).toContain('B1 AND B2 AND B3');
  expect(inputsOf(gate.blocks[0]!)).toEqual(['IN1', 'IN2', 'IN3']);
  const turned = wired('SUB', [pin('IN2', 'INT'), pin('IN1', 'INT')], 'INT');
  expect(transpileFBDToST(turned).source).toContain('I1 - I2');
  expect(inputsOf(turned.blocks[0]!)).toEqual(['IN2', 'IN1']);
});

it('draws a MUX as the palette places it: its selector and its inputs, with their names', () => {
  const mux = { id: 'm', type: 'MUX', position: { x: 0, y: 0 } };
  expect(inputsOf(mux)).toEqual(['K', 'IN0', 'IN1']);
  expect(markupOf(mux)).toContain('>K</span>');
});

it.each([
  ['NOT', [pin('IN'), pin('IN2')], 'connection:w1', 'IN2'],
  ['TON', [pin('IN'), pin('PT', 'TIME'), pin('X1')], 'connection:w2', 'X1'],
  ['MAX', [pin('IN1', 'INT'), pin('IN2', 'INT'), pin('IN3', 'INT')], 'connection:w2', 'IN3'],
] as Array<[string, FBDPort[], string, string]>)(
  'a wire that a %s does not read is a problem at that wire',
  (type, inputs, element, name) => {
    const built = transpileFBDToST(wired(type, inputs, type === 'MAX' ? 'INT' : 'BOOL'));
    expect(built.diagnostics).toEqual([{ element, message: expect.stringContaining(`it does not read the input '${name}'`) }]);
  },
);

it.each(['IN', 'IN2'])('a NOT with two inputs, wired at %s or at both: the message gives the step that makes it build', (only) => {
  const document = wired('NOT', [pin('IN'), pin('IN2')]);
  const without = { ...document, connections: document.connections.filter(({ to }) => to.block !== 'it' || to.port === only) };
  // without the wire the build still fails: the input is on the block, and a gate needs each of its inputs
  expect(transpileFBDToST(without).success).toBe(false);
  for (const model of only === 'IN2' ? [document, without] : [document])
    expect(transpileFBDToST(model).errors).toEqual([
      "FBD block 'it' (NOT): it does not read the input 'IN2', so the wire to it does nothing. " +
        'A NOT has one input: delete the block and put a new NOT in its place',
    ]);
  expect(transpileFBDToST(wired('NOT', getDefaultPorts('NOT').inputs)).source).toContain('NOT B1');
});

it('gives the pins of the file back when the diagram is saved', () => {
  const { blocks } = wired('AND', [pin('IN1'), pin('OTHER'), pin('IN3')]);
  const nodes = blocks.map((block) => ({ id: block.id, position: block.position, data: blockNodeData(block) }));
  expect(JSON.parse(JSON.stringify(nodesToBlocks(nodes)))).toEqual(blocks);
});
