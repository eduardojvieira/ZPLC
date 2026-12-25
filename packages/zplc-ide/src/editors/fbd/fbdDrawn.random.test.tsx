/**
 * LNG-002: a function block diagram never does something that its picture does not show. Random files, as a person, an agent or an older
 * version may write them, give a block of any type more pins, fewer, others or in another order, and wire them. When such a file builds,
 * every pin and every wire of it is drawn, in the order the program takes them, and no wire is without effect: one that the program would
 * not read is a problem of the build, at that wire.
 *
 * ZPLC_FBD_FILES sets the number of files, ZPLC_FBD_SEED the first of them.
 */
import { expect, it } from 'bun:test';
import type { ComponentType } from 'react';
import { ReactFlowProvider } from '@xyflow/react';
import { renderToStaticMarkup } from 'react-dom/server';
import { getDefaultPorts, parseFBDModel, type FBDBlock, type FBDModel, type FBDPort } from '../../models/fbd';
import { stubProjectLoader } from '../../test/dom';
import { transpileFBDToST } from '../../transpiler/fbdToST';
import { blockNodeData } from './graphModel';
import { FBD_VALUE_BLOCKS, fbdPaletteBlocks } from './palette';

await stubProjectLoader();
const { getNodeType, nodeTypes } = await import('./nodes');

const FILES = Number(process.env.ZPLC_FBD_FILES ?? 1500);
const SEED = Number(process.env.ZPLC_FBD_SEED ?? 1);
const VARIABLES: Record<string, string> = { BOOL: 'B', INT: 'I', DINT: 'D', UINT: 'U', REAL: 'R', TIME: 'T', STRING: 'S' };

/** The pins a block is drawn with, from its markup: top to bottom at each side. */
function drawnPins(block: FBDBlock): { inputs: string[]; outputs: string[] } {
  const Block = nodeTypes[getNodeType(block.type) as keyof typeof nodeTypes] as unknown as ComponentType<Record<string, unknown>>;
  const markup = renderToStaticMarkup(
    <ReactFlowProvider>
      <Block id={block.id} data={blockNodeData(block)} selected={false} />
    </ReactFlowProvider>,
  );
  const pins = [...markup.matchAll(/<div [^>]*data-handleid="([^"]*)"[^>]*class="([^"]*)"/g)].map(([, name, classes]) => ({
    name: name!,
    input: classes!.split(' ').includes('target'),
  }));
  return {
    inputs: pins.filter(({ input }) => input).map(({ name }) => name),
    outputs: pins.filter(({ input }) => !input).map(({ name }) => name),
  };
}

/** The program without what does not run: the names of the temporaries follow the wires, so only the statements are compared. */
const statements = (source: string): string => source.slice(source.indexOf('(* FBD Execution')).replace(/\(\*.*?\*\)/g, '');

it(`draws every pin and wire of ${FILES} random files that build, and no wire is without effect`, () => {
  let seed = 0;
  const below = (count: number) => (seed = (seed * 48271) % 2147483647) % count;
  const oneOf = <T,>(items: readonly T[]): T => items[below(items.length)]!;
  const types = fbdPaletteBlocks().filter((type) => type !== 'input');
  // a third of the files are about the blocks whose pins are not those of an instance
  const plain = [
    'AND',
    'OR',
    'NOT',
    'XOR',
    'NAND',
    'NOR',
    'EQ',
    'GT',
    'ADD',
    'SUB',
    'MUL',
    'ABS',
    'MAX',
    'LIMIT',
    'SEL',
    'MUX',
    ...FBD_VALUE_BLOCKS,
  ];
  let [built, refused, extra] = [0, 0, 0];
  for (let file = SEED; file < SEED + FILES; file++) {
    seed = (file * 7919 + 1) % 2147483647;
    const type = below(3) === 0 ? oneOf(plain) : oneOf(types);
    const usual = getDefaultPorts(type);
    const change = (ports: FBDPort[]): FBDPort[] => {
      const next = [...ports];
      const kind = below(6);
      if (kind === 0) next.push({ name: `IN${next.length + 1}`, type: next[0]?.type ?? 'BOOL' });
      else if (kind === 1) next.push({ name: 'EXTRA', type: oneOf(['BOOL', 'INT']) });
      else if (kind === 2 && next.length > 0) next[below(next.length)] = { name: 'OTHER', type: next[0]!.type };
      else if (kind === 3) next.reverse();
      else if (kind === 4) next.pop();
      return next.filter((port, index) => next.findIndex(({ name }) => name === port.name) === index);
    };
    const [inputs, outputs] = [change(usual.inputs), change(usual.outputs)];
    const blocks: FBDBlock[] = [
      {
        id: 'it',
        type,
        position: { x: 300, y: 0 },
        inputs,
        outputs,
        ...(type === 'constant' ? { value: 5, dataType: 'INT' } : {}),
        ...(['variable', 'output', 'input'].includes(type) || type.startsWith('MB_') ? { variableName: 'I' } : {}),
        instanceName: 'It',
      },
    ];
    const connections: FBDModel['connections'] = [];
    const typeOf = (port: FBDPort): string => (port.type in VARIABLES ? port.type : 'INT');
    inputs.forEach((port, index) => {
      if (below(8) === 0) return;
      blocks.push({ id: `from${index}`, type: 'variable', variableName: VARIABLES[typeOf(port)], position: { x: 0, y: index * 80 } });
      connections.push({ id: `w${index}`, from: { block: `from${index}`, port: 'OUT' }, to: { block: 'it', port: port.name } });
    });
    outputs.forEach((port, index) => {
      if (below(3) === 0) return;
      blocks.push({ id: `to${index}`, type: 'output', variableName: `${VARIABLES[typeOf(port)]}`, position: { x: 600, y: index * 80 } });
      connections.push({ id: `o${index}`, from: { block: 'it', port: port.name }, to: { block: `to${index}`, port: 'IN' } });
    });
    const document = {
      name: 'F',
      variables: {
        local: Object.entries(VARIABLES).flatMap(([kind, name]) => [
          { name, type: kind },
          { name: `${name}2`, type: kind },
        ]),
        outputs: [],
      },
      blocks,
      connections,
    };
    const model = parseFBDModel(JSON.stringify(document));
    const told = () => `file ${file}: ${JSON.stringify({ type, inputs, outputs, connections })}`;
    const program = transpileFBDToST(model);
    if (!program.success) {
      refused++;
      // a refusal says where, so that Problems selects the block or the wire
      if (program.diagnostics!.some(({ element }) => element === undefined)) throw new Error(`no place: ${program.errors[0]}\n${told()}`);
      continue;
    }
    built++;
    if (inputs.length > usual.inputs.length || outputs.length > usual.outputs.length) extra++;
    for (const block of model.blocks) {
      const pins = drawnPins(block);
      for (const side of ['inputs', 'outputs'] as const) {
        const names = (block[side] ?? []).map(({ name }) => name);
        if (JSON.stringify(pins[side]) !== JSON.stringify(names))
          throw new Error(`${block.id} is drawn with ${pins[side].join()}, the file gives it ${names.join()}\n${told()}`);
      }
    }
    // another variable at the start of a wire, or no wire at an output, has to be another program
    // a block whose result goes nowhere is seen
    const used = type === 'variable' || type === 'output' || connections.some(({ from }) => from.block === 'it');
    for (const wire of used ? model.connections : []) {
      const changed =
        wire.to.block === 'it'
          ? {
              ...model,
              blocks: model.blocks.map((block) =>
                block.id === wire.from.block ? { ...block, variableName: `${block.variableName}2` } : block,
              ),
            }
          : { ...model, connections: model.connections.filter((other) => other !== wire) };
      const other = transpileFBDToST(changed);
      if (other.success && statements(other.source) === statements(program.source))
        throw new Error(`the wire ${wire.id} changes nothing, and nothing says it\n${told()}\n${statements(program.source)}`);
    }
  }
  expect(built).toBeGreaterThan(FILES * 0.1);
  expect(refused).toBeGreaterThan(FILES * 0.1);
  expect(extra).toBeGreaterThan(0);
}, 600_000);
