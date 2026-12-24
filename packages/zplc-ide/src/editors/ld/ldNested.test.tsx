/** R4-03: a branch inside another, the ids that two rungs of a file share, and the rungs that files of before hold. */
import { describe, expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { branchPaths, createEmptyRung, inPathOrder, parseLDModel, rungFaults, type LDModel, type LDRung } from '../../models/ld';
import { stubProjectLoader } from '../../test/dom';
import { transpileLDToST } from '../../transpiler/ldToST';
import { changedField } from './graphModel';

await stubProjectLoader();
const { LDRungFaults } = await import('./LDRungFaults');
const { moveElementTo, runLDCommand } = await import('./keyboard');
type LDCursor = import('./keyboard').LDCursor;

const ROOT = join(import.meta.dir, '../../../../..');
const KEYS: Record<string, string> = {
  B: 'insertBranch',
  Left: 'cursorLeft',
  Right: 'cursorRight',
  Up: 'cursorUp',
  Down: 'cursorDown',
  Home: 'rowStart',
  End: 'rowEnd',
  Widen: 'widenBranch',
};

/** Keys on an empty rung: `C:Start` inserts a contact and binds it, `O:Lamp` a coil. Gives the model and what was refused. */
function draw(keys: string) {
  let model = { name: 'Main', variables: { local: [], inputs: [], outputs: [] }, rungs: [createEmptyRung(1)] } as LDModel;
  let cursor: LDCursor | null = { rungId: 'rung_1', row: 0, col: 0 };
  const refused: string[] = [];
  const names: string[] = [];
  const run = (key: string, command: string, variable?: string): boolean => {
    const outcome = runLDCommand(model, cursor, command, variable ? { variable } : {});
    [model, cursor] = [outcome.model, outcome.cursor];
    if (outcome.refused) refused.push(`${key}: ${outcome.say}`);
    return !outcome.refused;
  };
  for (const key of keys.split(' ')) {
    const [kind, name] = key.split(':');
    if (name === undefined) run(key, KEYS[kind!]!);
    else if (run(key, kind === 'C' ? 'insertContact' : 'insertCoil')) {
      names.push(name);
      run(key, 'bindVariable', name);
    }
  }
  model.variables.local = names.map((name) => ({ name, type: 'BOOL' }));
  return { model, refused, rung: model.rungs[0]! };
}
const programOf = (model: LDModel): string => {
  const built = transpileLDToST(model);
  expect(built.errors).toEqual([]);
  return /_rung1_result := ([^;]+);/.exec(built.source)![1]!;
};

describe('a branch inside another', () => {
  it('has wire only in its own columns: a contact before it is refused, with the reason', () => {
    const { model, refused } = draw('B C:Start Down C:Aux Right B C:Sensor Down C:Bypass Left C:Interlock Up Up End O:Lamp');
    expect(refused).toEqual(['C:Interlock: No power reaches this cell: a lower row is wired only inside a parallel branch.']);
    expect(programOf(model)).toBe('Start OR (Aux AND (Sensor OR Bypass))');
  });

  it('gets the third path itself when the element it goes around is given one more', () => {
    const { model, rung } = draw('C:A Right C:B Left B C:D Widen Right C:E B C:F Up B C:G Up Up End O:Lamp');
    expect(rung.branches!.map((branch) => branchPaths(rung.branches!, branch).length)).toEqual([2, 3]);
    expect(programOf(model)).toBe('(A AND B) OR (D AND (E OR F OR G))');
  });

  it('is under the path it starts from, and the path that was after it goes further down', () => {
    // three paths, widened, and a branch around the first contact of the second one: its wires crossed the third path
    const { model, rung } = draw('C:A B C:B B C:D Up Widen Right C:E Left B C:F Home Up Up End O:Lamp');
    expect(rung.grid!.map((row) => row.flatMap(({ element }) => (element ? [element.variable] : [])))).toEqual([
      ['A', 'Lamp'],
      ['B', 'E'],
      ['F'],
      ['D'],
    ]);
    expect(rungFaults(rung)).toEqual([]);
    expect(programOf(model)).toBe('A OR ((B OR F) AND E) OR D');
  });
});

describe('two rungs that use the same ids, as 22 files of the course do', () => {
  const starter = () => parseLDModel(readFileSync(join(ROOT, 'packages/zplc-ide/projects/ld_edges_starter/src/BoxEdges.ld.json'), 'utf8'));
  const elements = (rung: LDRung) => rung.grid!.flat().flatMap(({ element }) => (element ? [[element.id, element.col]] : []));

  it('moves the element of the cursor, not the one of the first rung', () => {
    const model = starter();
    const before = elements(model.rungs[0]!);
    const outcome = runLDCommand(model, { rungId: 'rung_2', row: 0, col: 0 }, 'moveElementRight');
    expect(elements(outcome.model.rungs[0]!)).toEqual(before);
    expect(elements(outcome.model.rungs[1]!)).toEqual([
      ['no_BoxSensor_00', 1],
      ['coil_BoxLeft_07', 7],
    ]);
    expect(transpileLDToST(outcome.model).errors).toEqual([]);
  });

  it('gives an element another id when the rung it goes to uses its own', () => {
    const outcome = moveElementTo(starter(), null, { rungId: 'rung_2', row: 0, col: 0 }, { rungId: 'rung_1', row: 0, col: 3 });
    expect(elements(outcome.model.rungs[0]!)).toEqual([
      ['no_BoxSensor_00', 0],
      ['no_BoxSensor_00_1', 3],
      ['coil_BoxArrived_07', 7],
    ]);
    expect(elements(outcome.model.rungs[1]!)).toEqual([['coil_BoxLeft_07', 7]]);
    expect(outcome.selection).toEqual({ rungId: 'rung_1', elementId: 'no_BoxSensor_00_1' });
    expect(transpileLDToST(outcome.model).errors).toEqual([]);
  });

  it('deletes and binds in the rung of the cursor', () => {
    const at = { rungId: 'rung_2', row: 0, col: 0 };
    const deleted = runLDCommand(starter(), at, 'deleteElement').model;
    expect(elements(deleted.rungs[0]!)).toHaveLength(2);
    expect(elements(deleted.rungs[1]!)).toHaveLength(1);
    const bound = runLDCommand(starter(), at, 'bindVariable', { variable: 'Other' }).model;
    expect(bound.rungs.map((rung) => rung.grid![0]![0]!.element!.variable)).toEqual(['BoxSensor', 'Other']);
  });
});

describe('the rungs of a file of before', () => {
  /** What 2.0.1 wrote: the outer branch lists the row of the inner one, and Interlock is on it before the inner branch starts. */
  const old = (): LDModel => {
    const { model } = draw('C:Start B C:Aux Widen Right C:Sensor B C:Bypass Home Up Up End O:Lamp');
    const rung = model.rungs[0]!;
    rung.branches![0]!.rows = [0, 1, 2];
    rung.grid![2]![0] = { element: { id: 'lost', type: 'contact_no', variable: 'Interlock', row: 2, col: 0 }, hasWire: true };
    model.variables.local.push({ name: 'Interlock', type: 'BOOL' });
    return model;
  };

  it('a contact that no wire reaches is said over the rung, and the build refuses it at its cell', () => {
    const model = old();
    expect(rungFaults(model.rungs[0]!)).toEqual([{ kind: 'off', row: 2, col: 0 }]);
    const shown = renderToStaticMarkup(<LDRungFaults rung={model.rungs[0]!} />);
    expect(shown).toContain('Rung 1 has an element that no wire reaches (row 3, column 1)');
    const built = transpileLDToST(model);
    expect(built.success).toBe(false);
    expect(built.diagnostics).toContainEqual({
      message: expect.stringContaining("Rung 'rung_1' row 2 element 'lost' must be inside a branch"),
      element: 'rung:rung_1/cell:2,0',
    });
  });

  it('without that contact it keeps its program', () => {
    const model = old();
    model.rungs[0]!.grid![2]![0]!.element = null;
    expect(rungFaults(model.rungs[0]!)).toEqual([]);
    expect(programOf(model)).toBe('Start OR (Aux AND (Sensor OR Bypass))');
  });

  it('a vertical wire over the wire of another path is said, and the paths are put in order with the same program', () => {
    const file = join(ROOT, 'conformance/lng/lng-021-ld-nested-parallel-branches.ld.json');
    const model = parseLDModel(readFileSync(file, 'utf8'));
    const rung = model.rungs[0]!;
    expect(rungFaults(rung)).toEqual([{ kind: 'crossed' }]);
    expect(renderToStaticMarkup(<LDRungFaults rung={rung} onArrange={() => undefined} />)).toContain('Put the paths in order');
    const ordered = inPathOrder(rung).rung;
    expect(rungFaults(ordered)).toEqual([]);
    const assigned = (source: string) => source.split('END_VAR').at(-1);
    const [before, after] = [transpileLDToST(model), transpileLDToST({ ...model, rungs: [ordered, ...model.rungs.slice(1)] })];
    expect(before.errors).toEqual([]);
    expect(after.errors).toEqual([]);
    // an OR has no order: the terms are the same
    const terms = (source: string) => assigned(source)!.match(/\w+/g)!.sort();
    expect(terms(after.source)).toEqual(terms(before.source));
  });

  it('a contact beside a bare wire has no effect, and it is said', () => {
    const { rung } = draw('Right B Down C:Aux Up End O:Lamp');
    expect(rungFaults(rung)).toEqual([{ kind: 'short', row: 1, col: 1 }]);
    expect(renderToStaticMarkup(<LDRungFaults rung={rung} />)).toContain('the contact has no effect');
  });

  it('a file whose branches name each other as parents is read without end', () => {
    const { rung } = draw('B C:A Down C:B Right B');
    const [first, second] = rung.branches!;
    const round = { ...rung, branches: [{ ...first!, parentBranchId: second!.id }, second!] };
    expect(branchPaths(round.branches, round.branches[0]!)).toContain(0);
    expect(rungFaults(round)).toBeDefined();
    expect(inPathOrder(round).rung.grid).toHaveLength(rung.grid!.length);
  });
});

it('LNG-010 the field that an edit changed is part of its gesture, so undo does not join two of them', () => {
  const timer = { id: 'f', type: 'function_block', parameters: { IN: 'A', PT: 'T#1s' } };
  expect(changedField(timer, { ...timer, parameters: { IN: 'A', PT: 'T#2s' } })).toBe('parameters.PT.');
  expect(changedField({ id: 'c', variable: 'A' }, { id: 'c', variable: 'AB' })).toBe('variable.');
  expect(changedField({ id: 'c', variable: 'A' }, { id: 'c', variable: 'A', comment: 'x' })).toBe('comment.');
});
