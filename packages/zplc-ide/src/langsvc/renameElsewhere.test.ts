// A rename of a global changes every reference to it, whatever the file, and no variable that only has the same name.
import { describe, expect, it } from 'bun:test';
import { buildProjectIndex } from './projectIndex';
import { applyRenameEdits, renameSymbol } from './rename';
import { renameElsewhere, type OtherFile } from './renameElsewhere';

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
const file = (path: string, language: string, content: string): OtherFile => ({ path, language, content });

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
  return { out, ...renameElsewhere(index, result.symbol, to, others) };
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
        expect: [{ kind: 'AT', atMs: 9, condition: { [`PackLine.${one}`]: { min: 2 }, [one]: { min: 2 } } }],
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
    const { refused, changed } = rename('src/Globals.st', 'Packed', 'Cartons', [
      file('zplc.json', 'JSON', json({ communication: { tags: [{ name: 'Packed', symbol: 'PackLine.Packed' }] } })),
      file('src/Has.ld.json', 'LD', ladder('Packed', { local: [{ name: 'Cartons', type: 'INT' }] })),
      file('src/Cut.ld.json', 'LD', '{ "rungs": [ "Packed"'),
      file('src/Free.ld.json', 'LD', ladder('Other')),
    ]);
    expect(refused).toEqual(['zplc.json', 'src/Has.ld.json', 'src/Cut.ld.json']);
    expect(changed.size).toBe(0);
  });
});

describe('the rename of a member of a block', () => {
  const files = [
    file('tests/a.scenario.json', 'JSON', json({ id: 'Pulse', condition: { 'PackLine.Counter.Pulse': true } })),
    file('tests/b.scenario.json', 'JSON', json({ id: 'Pulse', condition: { 'PackLine.Full': true } })),
    file('src/Lamp.ld.json', 'LD', ladder('Pulse')),
  ];
  it('is refused where it is read through an instance or by a word that may be it', () => {
    const { refused } = rename('src/PackLine.st', 'Pulse', 'Edge', files);
    expect(refused).toEqual(['tests/a.scenario.json', 'src/Lamp.ld.json']);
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
