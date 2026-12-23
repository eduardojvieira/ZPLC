// A block instance, a structure or an array has bytes and no value of its own: its first bytes were shown as a number beside the timer of
// the first lesson (`Clock=131072001`). The editors show the outputs of an instance, the Watch list names a member, and nothing reads the
// bytes of any of them.
import { describe, expect, it } from 'bun:test';
import { compileSingleFileWithTask } from '../compiler';
import { buildDebugWatchRows } from '../components/debugWatchRows';
import { describePolledDebugVariable } from '../hooks/debugPollingPaths';
import { buildProjectIndex } from '../langsvc/projectIndex';
import { bytesToValue, getTypeSize } from '../runtime/debugAdapter';
import { monitorKey, resolveVariable } from './debugVariables';
import { inlineValues, stInlineTargets } from './inlineValues';

const FILE = 'src/main.st';
const SOURCE = `TYPE Mode : (Idle, Busy); END_TYPE
TYPE Point : STRUCT X : INT; Y : INT; END_STRUCT; END_TYPE
FUNCTION_BLOCK Valve
VAR_INPUT Go : BOOL; END_VAR
VAR_OUTPUT Open : BOOL; END_VAR
VAR Inner : R_TRIG; END_VAR
  Open := Go;
END_FUNCTION_BLOCK
PROGRAM Main
VAR
  Clock : TON; Count : CTU; V : Valve; P : Point; O : Point; M : Mode; A : ARRAY[0..2] OF INT; B : ARRAY[0..2] OF INT;
  W : WSTRING[8]; N : INT; HalfPeriod : TIME := T#500ms;
END_VAR
  Clock(IN := TRUE, PT := HalfPeriod);
  Count(CU := V.Open, R := FALSE, PV := 3);
  V(Go := TRUE);
  P := O;
  A := B;
  M := Busy;
  N := P.X;
END_PROGRAM
`;
const map = compileSingleFileWithTask(SOURCE, 'ST', { sourceRef: FILE, programName: 'Main' }).debugMap;
const targets = stInlineTargets(buildProjectIndex([{ path: FILE, content: SOURCE }]), FILE);

/** The widgets of a line when everything the runtime can read was read as 1230. */
const shown = (line: number) =>
  inlineValues(
    targets.filter((target) => target.line === line),
    (variable) => {
      const found = resolveVariable(map, FILE, variable);
      const reading = describePolledDebugVariable(map, monitorKey(FILE, variable)) ? 1230 : undefined;
      return { reading, type: found?.type ?? '', known: found !== undefined, aggregate: found?.readAs === null };
    },
    (value, type) => (type === 'TIME' ? `T#${String(value)}ms` : String(value)),
  ).map((widget) => `${widget.label}=${widget.text}`);

describe('variables that have no value of their own', () => {
  it('a timer, a counter and a block of the project are shown by their outputs, a time as a time', () => {
    expect(shown(14)).toEqual(['Clock.Q=1230', 'Clock.ET=T#1230ms', 'HalfPeriod=T#1230ms']);
    expect(shown(15)).toEqual(['Count.Q=1230', 'Count.CV=1230', 'V.Open=1230']);
    expect(shown(16)).toEqual(['V.Open=1230']);
  });

  it('a structure or an array named whole shows nothing, and a member of a structure shows its value', () => {
    expect(shown(17)).toEqual([]);
    expect(shown(18)).toEqual([]);
    expect(shown(20)).toEqual(['P.X=1230', 'N=1230']);
  });

  it('the poll never reads one, for an editor or for the Watch list', () => {
    for (const name of ['Clock', 'Count', 'V', 'V.Inner', 'P', 'A', 'W'])
      for (const path of [name, monitorKey(FILE, name)]) expect([path, describePolledDebugVariable(map, path)]).toEqual([path, null]);
  });

  it('the poll reads the members, and an enumeration by its size', () => {
    expect(describePolledDebugVariable(map, 'M')).toMatchObject({ type: 'INT' });
    expect(describePolledDebugVariable(map, 'Clock.ET')).toMatchObject({ type: 'DINT' });
    expect(describePolledDebugVariable(map, 'P.Y')).toMatchObject({ type: 'INT' });
  });

  it('the poll reads an integer by its own size and sign, not with the byte of its neighbour', () => {
    const source =
      'PROGRAM Small\nVAR S : SINT; N : SINT; B : USINT; C : USINT; U : UINT; D : UDINT; END_VAR\nS := N; B := C; U := 1; D := ' +
      '1;\nEND_PROGRAM';
    const small = compileSingleFileWithTask(source, 'ST', { sourceRef: FILE, programName: 'Small' }).debugMap;
    const read = (name: string, ...memory: number[]) => {
      const { type } = describePolledDebugVariable(small, name)!;
      return bytesToValue(Uint8Array.from(memory.slice(0, getTypeSize(type))), type);
    };
    expect(read('S', 0xfb, 1, 0, 0)).toBe(-5);
    expect(read('B', 200, 1, 0, 0)).toBe(200);
    expect(read('U', 0x40, 0x9c, 1, 0)).toBe(40000);
    expect(read('D', 0, 0x28, 0x6b, 0xee)).toBe(4000000000);
  });

  it('a row names a member that has a value, and says so when there is none to name', () => {
    const source = `TYPE Mode : (Idle, Busy); END_TYPE
FUNCTION_BLOCK Station
VAR_INPUT Clock : TON; Go : BOOL; END_VAR
VAR State : Mode; END_VAR
  State := Busy;
END_FUNCTION_BLOCK
PROGRAM Line
VAR S : Station; END_VAR
  S(Go := TRUE);
END_PROGRAM`;
    const line = compileSingleFileWithTask(source, 'ST', { sourceRef: FILE, programName: 'Line' }).debugMap;
    const [station, state] = buildDebugWatchRows(['S', 'S.State'], line, new Map(), new Map(), true).map(({ result }) => result);
    expect(station).toMatchObject({ aggregate: true, member: 'S.Go' });
    expect(state).toMatchObject({ aggregate: true, type: 'Mode', loading: false });
    expect(state!.member).toBeUndefined();
  });

  it('a row of the Watch list names a member to watch, and does not wait for a value', () => {
    const rows = buildDebugWatchRows(['Clock', 'V', 'A', 'N'], map, new Map([['N', 3]]), new Map(), true).map(({ result }) => result);
    expect(rows[0]).toMatchObject({ aggregate: true, member: 'Clock.Q', type: 'TON', value: null, loading: false });
    expect(rows[1]).toMatchObject({ aggregate: true, member: 'V.Go', type: 'Valve' });
    expect(rows[2]).toMatchObject({ aggregate: true, type: 'ARRAY', value: null, loading: false });
    expect(rows[3]).toMatchObject({ value: 3, type: 'INT' });
    expect(rows[3]!.aggregate).toBeUndefined();
  });
});
