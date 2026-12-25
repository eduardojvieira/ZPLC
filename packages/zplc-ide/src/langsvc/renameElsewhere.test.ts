// A rename of a global changes every reference to it, whatever the file, and no variable that only has the same name.
import { describe, expect, it } from 'bun:test';
import { buildProjectIndex } from './projectIndex';
import { applyRenameEdits, renameSymbol } from './rename';
import { renameElsewhere, renameRefusalText, type OtherFile } from './renameElsewhere';

const GLOBALS = 'VAR_GLOBAL\n  Packed : INT;\nEND_VAR\n';
const PACK = `FUNCTION_BLOCK BottleCounter
VAR_INPUT Pulse : BOOL; END_VAR
VAR_EXTERNAL Packed : INT; END_VAR
METHOD PUBLIC Clear : BOOL
  Packed := 0;
  Clear := TRUE;
END_METHOD
IF Pulse THEN Packed := Packed + 1; END_IF;
END_FUNCTION_BLOCK

PROGRAM PackLine
VAR_EXTERNAL Packed : INT; END_VAR
VAR_OUTPUT Full : BOOL; END_VAR
VAR Counter : BottleCounter; END_VAR
Counter(Pulse := TRUE);
Full := Packed >= 6;
END_PROGRAM
`;
const OWN = `PROGRAM Other
VAR Packed : BOOL; END_VAR
Packed := TRUE;
END_PROGRAM
`;
const st = [
  { path: 'src/Globals.st', content: GLOBALS },
  { path: 'src/PackLine.st', content: PACK },
  { path: 'src/Other.st', content: OWN },
];
const json = (value: unknown) => JSON.stringify(value, null, 2);
const ladder = (variable: string, extra: object = {}) =>
  json({
    name: 'Lamp',
    variables: { local: [{ name: 'Go', type: 'BOOL' }], inputs: [], outputs: [], ...extra },
    rungs: [
      {
        id: 'r1',
        number: 1,
        comment: 'Packed is what the line counted',
        elements: [
          { id: 'e1', type: 'function', functionName: 'GE', operands: [variable, '6'], output: 'Go' },
          { id: 'e2', type: 'coil', variable: 'Go' },
        ],
      },
    ],
  });
const IL =
  'PROGRAM Lister\nVAR_EXTERNAL\n  Packed : INT;\nEND_VAR\nVAR\n  Out : INT;\nEND_VAR\n  LD Packed (* Packed *)\n  ST Out\nEND_PROGRAM\n';
const file = (path: string, language: string, content: string, locked = false): OtherFile => ({ path, language, content, locked });

/** Rename what is at the first `at` of `path`, in every file. */
function rename(path: string, at: string, to: string, others: OtherFile[]) {
  const index = buildProjectIndex(st);
  const text = st.find((one) => one.path === path)!.content;
  const before = text.slice(0, text.indexOf(at));
  const result = renameSymbol(index, path, before.split('\n').length, before.length - before.lastIndexOf('\n'), to);
  if (!result.ok) throw new Error(result.reason);
  const out = Object.fromEntries(
    st.map((one) => [
      one.path,
      applyRenameEdits(
        one.content,
        result.edits.filter((edit) => edit.file === one.path),
      ),
    ]),
  );
  const { changed, refused: refusals } = renameElsewhere(index, result.symbol, to, others);
  return { out, changed, refusals, refused: refusals.map(({ path }) => path) };
}

describe('the rename of a global', () => {
  it('changes the declaration, every VAR_EXTERNAL and their uses, wherever it starts, and no local of the same name', () => {
    for (const [path, at] of [
      ['src/Globals.st', 'Packed'],
      ['src/PackLine.st', 'Packed'],
      ['src/PackLine.st', 'Packed >= 6'],
    ] as const) {
      const { out } = rename(path, at, 'Cartons', []);
      expect(out['src/Globals.st']).toBe(GLOBALS.replace('Packed', 'Cartons'));
      expect(out['src/PackLine.st']).toBe(PACK.replaceAll('Packed', 'Cartons'));
      expect(out['src/Other.st']).toBe(OWN);
    }
  });

  it('is refused when a block that reads it has a member of the new name', () => {
    const index = buildProjectIndex(st);
    expect(renameSymbol(index, 'src/Globals.st', 2, 3, 'Pulse')).toMatchObject({ ok: false });
  });

  it('is refused when a block that extends one that reads it has a variable of the new name', () => {
    const base = 'FUNCTION_BLOCK Base\nVAR_EXTERNAL Packed : INT; END_VAR\nPacked := 1;\nEND_FUNCTION_BLOCK\n';
    const derived = 'FUNCTION_BLOCK Derived EXTENDS Base\nVAR Cartons : INT; END_VAR\nCartons := 1;\nEND_FUNCTION_BLOCK\n';
    const index = buildProjectIndex([
      { path: 'g.st', content: GLOBALS },
      { path: 'b.st', content: base + derived },
    ]);
    expect(renameSymbol(index, 'g.st', 2, 3, 'Cartons')).toMatchObject({ ok: false });
    expect(renameSymbol(index, 'g.st', 2, 3, 'Boxes')).toMatchObject({ ok: true });
  });

  it("a block of a function block diagram that has the name and no declaration is that diagram's own", () => {
    const diagram = json({
      name: 'Total',
      variables: { local: [], outputs: [{ name: 'Copy', type: 'INT' }] },
      blocks: [
        { id: 'c', type: 'BottleCounter', instanceName: 'Packed', position: { x: 0, y: 0 } },
        { id: 'v', type: 'input', variableName: 'Packed.Total', position: { x: 0, y: 0 } },
      ],
      connections: [],
    });
    const { changed, refused } = rename('src/Globals.st', 'Packed', 'Cartons', [file('src/Total.fbd.json', 'FBD', diagram)]);
    expect([changed.size, refused]).toEqual([0, []]);
  });

  it('a use that cannot be read refuses the rename: code of a diagram with a mistake, and a declaration of a list over two lines', () => {
    const refusal = (other: OtherFile) => rename('src/Globals.st', 'Packed', 'Cartons', [other]).refusals.map(({ cause }) => cause);
    expect(refusal(file('src/Lamp.ld.json', 'LD', ladder("Packed + 'six")))).toEqual(['unread']);
    expect(refusal(file('src/Lamp.ld.json', 'LD', ladder("Other + 'six")))).toEqual([]);
    expect(refusal(file('src/Lister.il', 'IL', IL.replace('Packed : INT', 'Packed\n  : INT')))).toEqual(['mention']);
  });

  it('changes diagrams and lists that read the global, and leaves the ones with a variable of their own', () => {
    const own = ladder('Packed', {
      local: [
        { name: 'Packed', type: 'INT' },
        { name: 'Go', type: 'BOOL' },
      ],
    });
    const { changed, refused } = rename('src/Globals.st', 'Packed', 'Cartons', [
      file('src/Lamp.ld.json', 'LD', ladder('Packed')),
      file('src/Own.ld.json', 'LD', own),
      file('src/Lister.il', 'IL', IL),
      file('src/Mine.il', 'IL', IL.replace('VAR_EXTERNAL', 'VAR')),
    ]);
    expect(refused).toEqual([]);
    expect([...changed.keys()]).toEqual(['src/Lamp.ld.json', 'src/Lister.il']);
    // the comment is the author's words, not a use
    expect(changed.get('src/Lamp.ld.json')).toBe(ladder('Cartons'));
    expect(changed.get('src/Lister.il')).toBe(IL.replace('Packed :', 'Cartons :').replace('LD Packed', 'LD Cartons'));
  });

  it('changes the paths of the scenarios and of the plant map, and not a label or the variable of another program', () => {
    const scenario = (one: string) =>
      json({
        id: 'Packed',
        events: [{ atMs: 0, set: { 'Other.Packed': true } }],
        // the name of a part of the scene is no variable of the program, and the end of an UNTIL is
        scene: { file: 'scene.json', map: 'plant-map.json', script: [{ atMs: 0, operate: { signal: 'Packed.pressed', value: true } }] },
        expectations: [
          { kind: 'AT', atMs: 9, condition: { [`PackLine.${one}`]: true, [one]: true, 'fact:count:Packed': 1 } },
          { kind: 'UNTIL', fromMs: 0, condition: { 'PackLine.Full': true }, until: { [`PackLine.${one}`]: true } },
        ],
      });
    const map = (one: string) => json({ schemaVersion: 2, signals: { 'Packed.value': { point: `PackLine.${one}` } } });
    const { changed, refused } = rename('src/Globals.st', 'Packed', 'Cartons', [
      file('tests/a.scenario.json', 'JSON', scenario('Packed')),
      file('plant-map.json', 'JSON', map('Packed')),
    ]);
    expect(refused).toEqual([]);
    expect(changed.get('tests/a.scenario.json')).toBe(scenario('Cartons'));
    expect(changed.get('plant-map.json')).toBe(map('Cartons'));
  });

  it('names the files it cannot change: a tag of the configuration, a diagram that has the new name, one that does not open', () => {
    const { refused, refusals, changed } = rename('src/Globals.st', 'Packed', 'Cartons', [
      file('zplc.json', 'JSON', json({ communication: { tags: [{ name: 'Packed', symbol: 'PackLine.Packed' }] } })),
      file('plant-map.json', 'JSON', json({ reads: { a: 'PackLine.Packed' } }), true),
      file('src/Has.ld.json', 'LD', ladder('Packed', { local: [{ name: 'Cartons', type: 'INT' }] })),
      file('src/Cut.ld.json', 'LD', '{ "rungs": [ "Packed"'),
      file('src/Free.ld.json', 'LD', ladder('Other')),
    ]);
    expect(refused).toEqual(['zplc.json', 'plant-map.json', 'src/Has.ld.json', 'src/Cut.ld.json']);
    expect(refusals.map(({ cause }) => cause)).toEqual(['tag', 'sceneEdit', 'takenIn', 'unread']);
    const text = renameRefusalText([...refusals, { path: 'src/Too.ld.json', cause: 'unread' }], 'Packed', 'Cartons');
    for (const words of [
      'change the symbol of that tag to Cartons',
      'choose “Done editing”',
      'src/Has.ld.json already has',
      'src/Cut.ld.json mentions',
      'Other files also prevent it: src/Too.ld.json.',
    ])
      expect(text).toContain(words);
    expect(changed.size).toBe(0);
    const bindings = json({ communication: { bindings: [{ symbol: 'PackLine.Packed' }] } });
    expect(rename('src/Globals.st', 'Packed', 'Cartons', [file('zplc.json', 'JSON', bindings)]).refusals).toEqual([
      { path: 'zplc.json', cause: 'tag' },
    ]);
  });

  it('an interlock of the configuration that names it refuses the rename, and one of another variable does not', () => {
    const project = (output: string) => file('zplc.json', 'JSON', json({ safety: { incompatibleOutputs: [[output, 'PackLine.Full']] } }));
    expect(rename('src/Globals.st', 'Packed', 'Cartons', [project('PackLine.Packed')]).refused).toEqual(['zplc.json']);
    expect(rename('src/Globals.st', 'Packed', 'Cartons', [project('Other.Packed')]).refused).toEqual([]);
  });

  it('in the actions of a chart, the label of a call, a member and the time of a step of that name are not the global', () => {
    const chart = (one: string) =>
      json({
        name: 'Seq',
        variables: { local: [{ name: 'B2', type: 'BottleCounter' }], outputs: [{ name: 'Lamp', type: 'BOOL' }] },
        steps: [
          { id: 's1', name: 'Packed', isInitial: true, position: { x: 0, y: 0 }, actions: [{ actionName: 'a1', qualifier: 'N' }] },
          { id: 's2', name: 'Done', isInitial: false, position: { x: 0, y: 0 }, actions: [{ actionName: 'a2', qualifier: 'N' }] },
        ],
        transitions: [
          { id: 't1', fromStep: 's1', toStep: 's2', condition: `Packed.T > T#1s AND ${one} > 2` },
          { id: 't2', fromStep: 's2', toStep: 's1', condition: 'TRUE' },
        ],
        actions: [
          { id: 'a1', name: 'Turn', type: 'ST', body: `B2(packed := TRUE);\n(* Packed *) ${one} := ${one} + 1;\nLamp := B2.Packed;` },
          { id: 'a2', name: 'List', type: 'IL', body: `LD ${one} ; Packed\nCAL B2(Packed := Lamp)` },
        ],
      });
    const { changed, refused } = rename('src/Globals.st', 'Packed', 'Cartons', [file('src/Seq.sfc.json', 'SFC', chart('Packed'))]);
    expect(refused).toEqual([]);
    expect(changed.get('src/Seq.sfc.json')).toBe(chart('Cartons'));
  });

  it('is refused by a test on a plant of 2.0 when the plant binds the variable by its name', () => {
    const plant = file('tests/m.scenario.json', 'JSON', json({ plant: 'motor-v1' }));
    const motor = [{ path: 'src/m.st', content: 'PROGRAM MotorPlant\nVAR_OUTPUT Command : BOOL; Other : BOOL; END_VAR\nEND_PROGRAM\n' }];
    const index = buildProjectIndex(motor);
    const named = (name: string) => index.symbols.find((symbol) => symbol.name === name)!;
    expect(renameElsewhere(index, named('Command'), 'Go', [plant]).refused).toEqual([
      { path: 'tests/m.scenario.json', cause: 'fixedPlant', plant: 'motor-v1' },
    ]);
    expect(renameElsewhere(index, named('Other'), 'Go', [plant]).refused).toEqual([]);
  });
});

describe('the rename of a member of a block', () => {
  const files = [
    file('tests/b.scenario.json', 'JSON', json({ id: 'Pulse', expectations: [{ condition: { 'PackLine.Full': true } }] })),
    file('src/Lamp.ld.json', 'LD', ladder('Pulse')),
  ];
  it('is refused by a diagram that has a word that may be it, and not by a label of a test', () => {
    const { refused } = rename('src/PackLine.st', 'Pulse', 'Edge', files);
    expect(refused).toEqual(['src/Lamp.ld.json']);
  });
});

describe('the rename of a variable of a program', () => {
  it('changes its paths and nothing of a diagram, a global or another program', () => {
    const map = (one: string) => json({ reads: { a: `Other.${one}`, b: 'PackLine.Packed' } });
    const { changed, refused, out } = rename('src/Other.st', 'Packed', 'Done', [
      file('plant-map.json', 'JSON', map('Packed')),
      file('src/Lamp.ld.json', 'LD', ladder('Packed')),
    ]);
    expect(refused).toEqual([]);
    expect([...changed]).toEqual([['plant-map.json', map('Done')]]);
    expect(out['src/PackLine.st']).toBe(PACK);
  });
});
