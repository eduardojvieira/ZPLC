/**
 * R4-03: the program of every rung that the editor can make is the one that is drawn. Random sessions of keys, drops and drags make a rung;
 * the drawing is read from the SVG alone, as an eye does (lines that touch are joined, a contact joins its two sides while it conducts),
 * and each coil gets in it what the generated Structured Text gives it, for every value of the contacts.
 *
 * ZPLC_LD_SESSIONS sets the number of sessions, ZPLC_LD_SEED the first of them.
 */
import { expect, it } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { createEmptyRung, rungFaults, type LDModel, type LDRung } from '../../models/ld';
import { stubProjectLoader } from '../../test/dom';

await stubProjectLoader();
const { default: LDRungGrid } = await import('./LDRungGrid');
const { dragBranchEnd, moveElementTo, runLDCommand } = await import('./keyboard');
const { transpileLDToST } = await import('../../transpiler/ldToST');
type LDCursor = import('./keyboard').LDCursor;
type LDOutcome = import('./keyboard').LDOutcome;

const SESSIONS = Number(process.env.ZPLC_LD_SESSIONS ?? 400);
const SEED = Number(process.env.ZPLC_LD_SEED ?? 1);
const CONTACTS = 8;
/** The 256 rows of the truth table of eight contacts, 32 in a word. */
const WORDS = 8;
type Table = number[];
const NONE: Table = Array(WORDS).fill(0);
const ALL: Table = Array(WORDS).fill(-1);
const and = (a: Table, b: Table): Table => a.map((word, i) => word & b[i]!);
const or = (a: Table, b: Table): Table => a.map((word, i) => word | b[i]!);
const not = (a: Table): Table => a.map((word) => ~word);
const same = (a: Table, b: Table): boolean => a.every((word, i) => word === b[i]);
const contactTable = (index: number): Table =>
  Array.from({ length: WORDS }, (_, word) => {
    let bits = 0;
    for (let bit = 0; bit < 32; bit++) if (((word * 32 + bit) >> index) & 1) bits |= 1 << bit;
    return bits;
  });
const VALUES = Object.fromEntries(Array.from({ length: CONTACTS }, (_, i) => [`V${i}`, contactTable(i)]));

/** What the program leaves in each variable: the assignments of the body, run in order. */
function programOf(source: string): Record<string, Table> {
  const values: Record<string, Table> = { ...VALUES, TRUE: ALL, FALSE: NONE };
  for (const [, target, text] of source.slice(source.lastIndexOf('END_VAR')).matchAll(/^\s*(\w+)\s*:=\s*([^;]+);/gm)) {
    const tokens = text!.match(/\w+|[()]/g)!;
    let at = 0;
    const factor = (): Table => {
      const token = tokens[at++]!;
      if (token === 'NOT') return not(factor());
      if (token !== '(') return values[token] ?? NONE;
      const inner = expression();
      at++;
      return inner;
    };
    const term = (): Table => {
      let value = factor();
      while (tokens[at] === 'AND') {
        at++;
        value = and(value, factor());
      }
      return value;
    };
    const expression = (): Table => {
      let value = term();
      while (tokens[at] === 'OR') {
        at++;
        value = or(value, term());
      }
      return value;
    };
    values[target!] = expression();
  }
  return values;
}

interface Segment {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

/** The power that reaches each coil in the picture: only the lines of the SVG and the place of each element are read. */
function pictureOf(rung: LDRung): Record<string, Table> {
  const svg = renderToStaticMarkup(<LDRungGrid rung={rung} />);
  expect(svg).not.toContain('data-ld-bridge');
  const wires: Array<Segment & { rail: boolean }> = [];
  const [head, ...drawnCells] = svg.split('<g data-ld-cell="');
  for (const [tag] of head!.matchAll(/<line [^>]*>/g)) {
    const of = (name: string) => new RegExp(` ${name}="([^"]*)"`).exec(tag)?.[1];
    const name = of('data-wire');
    if (name === undefined) continue;
    wires.push({
      x1: Number(of('x1')),
      y1: Number(of('y1')),
      x2: Number(of('x2')),
      y2: Number(of('y2')),
      rail: name.startsWith('rail-left'),
    });
  }
  const [, offsetX, offsetY] = /<g transform="translate\(([\d.]+), ([\d.]+)\)">$/.exec(head!)!.map(Number) as [number, number, number];
  const elements = drawnCells.map((markup) => {
    const [, row, col] = /^(\d+),(\d+)"/.exec(markup)!.map(Number) as [number, number, number];
    const [, x, y] = /translate\(([\d.]+), ([\d.]+)\)/.exec(markup)!.map(Number) as [number, number, number];
    // the wire of the element, from its own drawing: it enters at the left of the cell and leaves at the right
    const [, wireY] = /<line [^>]*y1="([\d.]+)"/.exec(markup)!.map(Number) as [number, number];
    return { from: offsetX + x, to: offsetX + x + 80, y: offsetY + y + wireY, element: rung.grid![row]![col]!.element! };
  });
  // The points where something happens, column by column: a vertical wire joins every wire it touches, and the power goes on from one
  // column to the next only to the right, as in any ladder
  const flat = wires.filter((wire) => wire.y1 === wire.y2);
  const upright = wires.filter((wire) => wire.y1 !== wire.y2);
  const xs = [...new Set([...wires.flatMap(({ x1, x2 }) => [x1, x2]), ...elements.flatMap(({ from, to }) => [from, to])])];
  const ys = [...new Set([...flat.map(({ y1 }) => y1), ...elements.map(({ y }) => y)])];
  const powers = new Map<string, Table>();
  const powerAt = (x: number, y: number): Table => powers.get(`${x},${y}`) ?? NONE;
  let before: number | undefined;
  for (const x of xs.sort((a, b) => a - b)) {
    for (const y of ys) {
      let value = flat.some((wire) => wire.rail && wire.y1 === y && wire.x1 === x) ? ALL : NONE;
      const wired = flat.some((wire) => wire.y1 === y && before !== undefined && wire.x1 <= before && wire.x2 >= x);
      if (wired) value = or(value, powerAt(before!, y));
      for (const { from, to, y: at, element } of elements) {
        if (to !== x || at !== y) continue;
        const contact = VALUES[element.variable ?? ''] ?? ALL;
        value = or(value, and(powerAt(from, y), element.type === 'contact_nc' ? not(contact) : contact));
      }
      powers.set(`${x},${y}`, value);
    }
    // two vertical wires on one line that share a point are one: as many rounds as wires join them all
    const here = upright.filter((wire) => wire.x1 === x);
    for (let round = 0; round < here.length; round++)
      for (const { y1, y2 } of here) {
        const joined = ys.filter((y) => y >= Math.min(y1, y2) && y <= Math.max(y1, y2));
        const value = joined.reduce((sum, y) => or(sum, powerAt(x, y)), NONE);
        joined.forEach((y) => powers.set(`${x},${y}`, value));
      }
    before = x;
  }
  return Object.fromEntries(
    elements.flatMap(({ element, from, y }) => (element.type === 'coil' ? [[element.variable!, powerAt(from, y)]] : [])),
  );
}

const drawn = (rung: LDRung): string =>
  [
    ...rung.grid!.map((row) => row.map(({ element: e, hasWire }) => (e ? (e.variable ?? '?') : hasWire ? '--' : '  ').padEnd(3)).join('')),
    JSON.stringify(rung.branches ?? []),
  ].join('\n');

it(`R4-03 the program of ${SESSIONS} random rungs is the one that is drawn`, () => {
  let seed = 0;
  const below = (count: number) => (seed = (seed * 48271) % 2147483647) % count;
  const oneOf = <T,>(items: readonly T[]): T => items[below(items.length)]!;
  let [compared, nested, sideCoils] = [0, 0, 0];
  for (let session = SEED; session < SEED + SESSIONS; session++) {
    seed = (session * 7919 + 1) % 2147483647;
    let model: LDModel = { name: 'F', version: '1.0.0', variables: { local: [], outputs: [] }, rungs: [createEmptyRung(1)] } as LDModel;
    let cursor: LDCursor | null = { rungId: 'rung_1', row: 0, col: 0 };
    let [contacts, coils] = [0, 0];
    const log: string[] = [];
    const rung = () => model.rungs[0]!;
    const apply = (name: string, outcome: LDOutcome): boolean => {
      log.push(name + (outcome.refused ? '!' : ''));
      if (outcome.changed) model = outcome.model;
      cursor = outcome.cursor;
      return !outcome.refused;
    };
    const key = (command: string, variable?: string) => apply(command, runLDCommand(model, cursor, command, variable ? { variable } : {}));
    const contact = () => {
      if (contacts < CONTACTS && key(oneOf(['insertContact', 'insertContact', 'insertContactNC']))) key('bindVariable', `V${contacts++}`);
    };
    const coil = () => {
      if (key('insertCoil')) key('bindVariable', `Y${coils++}`);
    };
    const somewhere = (): LDCursor => ({ rungId: 'rung_1', row: below(rung().grid!.length), col: below(rung().gridConfig!.cols) });
    contact();
    for (let step = 0; step < 24; step++) {
      const action = below(100);
      if (action < 26) contact();
      else if (action < 44) key('insertBranch');
      else if (action < 64) key(oneOf(['cursorLeft', 'cursorRight', 'cursorUp', 'cursorDown', 'rowStart', 'rowEnd']));
      else if (action < 72) key('widenBranch');
      else if (action < 76) key('narrowBranch');
      else if (action < 79) key('removeBranch');
      else if (action < 81) key('deleteElement');
      else if (action < 86) key(oneOf(['moveElementLeft', 'moveElementRight', 'moveElementUp', 'moveElementDown']));
      else if (action < 88) coil();
      else if (action < 91) cursor = somewhere();
      else if (action < 96) {
        const from = rung()
          .grid!.flat()
          .flatMap(({ element }) => (element ? [element] : []));
        if (from.length === 0) continue;
        const { row, col } = oneOf(from);
        const to = somewhere();
        apply(`drag ${row},${col}>${to.row},${to.col}`, moveElementTo(model, cursor, { rungId: 'rung_1', row: row!, col: col! }, to));
      } else if (rung().branches?.length) {
        const end = below(8);
        apply(`end>${end}`, dragBranchEnd(model, cursor, 'rung_1', oneOf(rung().branches!).id, end));
      }
    }
    // a path with nothing on it is for the person to finish, and the build says so: it is finished here
    for (let guard = 0; guard < 20; guard++) {
      const row = /row (\d+): this path of the branch has no element/.exec(transpileLDToST(model).errors.join('\n'))?.[1];
      if (row === undefined) break;
      const col = rung().grid![Number(row) - 1]!.findIndex((cell) => cell.hasWire);
      cursor = { rungId: 'rung_1', row: Number(row) - 1, col };
      key('insertContact');
      key('bindVariable', `V${contacts++ % CONTACTS}`);
    }
    if (coils === 0 || !rung().grid![0]!.some(({ element }) => element?.type === 'coil')) {
      cursor = {
        rungId: 'rung_1',
        row: 0,
        col: rung()
          .grid![0]!.map(({ element }) => element === null)
          .lastIndexOf(true),
      };
      coil();
    }
    if (!rung().grid!.some((row) => row.some(({ element }) => element?.type === 'coil'))) continue;
    model.variables.local = [...Object.keys(VALUES), ...Array.from({ length: coils }, (_, i) => `Y${i}`)].map((name) => ({
      name,
      type: 'BOOL',
    }));
    const built = transpileLDToST(model);
    const told = () => `session ${session}\n${drawn(rung())}\n${log.join(' ')}`;
    if (!built.success) throw new Error(`not built: ${built.errors.slice(0, 2).join('; ')}\n${told()}`);
    // what is said over a rung is of files of before: none that the editor makes crosses its wires or holds an element off them
    const said = rungFaults(rung()).filter(({ kind }) => kind !== 'short');
    if (said.length > 0) throw new Error(`${JSON.stringify(said)}\n${told()}`);
    const program = programOf(built.source);
    for (const [name, power] of Object.entries(pictureOf(rung())))
      if (!same(power, program[name] ?? NONE)) throw new Error(`${name} is drawn with another logic\n${told()}\n${built.source}`);
    compared++;
    if (rung().branches?.some((branch) => branch.parentBranchId)) nested++;
    if (coils > 1) sideCoils++;
  }
  // the rungs are not trivial
  expect(compared).toBeGreaterThan(SESSIONS * 0.9);
  expect(nested).toBeGreaterThan(SESSIONS * 0.3);
  expect(sideCoils).toBeGreaterThan(SESSIONS * 0.05);
}, 3_600_000);
