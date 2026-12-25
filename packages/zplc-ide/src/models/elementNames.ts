/**
 * What the editor shows of an element, in place of the id the file gives it (WE-12): a rung by its number, a cell by its column, a step by
 * its name, a transition by the steps it joins, a block by its instance or its variable. The ids stay in the diagnostics, for the
 * programs that read them; only the words for a person change.
 */

import { parseElement, type ParsedElement, type SourceElementId } from './sourceElements.ts';

type Row = Record<string, unknown>;
const rows = (value: unknown): Row[] => (Array.isArray(value) ? value.filter((row): row is Row => !!row && typeof row === 'object') : []);
const text = (value: unknown): string | undefined => (typeof value === 'string' && value !== '' ? value : undefined);

export interface ElementNames {
  /** The name of an element, or the id when nothing in the file names it. */
  of(kind: ParsedElement['kind'], id: string): string;
  /** Where an element of a rung is, by the id of the element. */
  cell(id: string): { rung: string; row: number; col: number } | undefined;
  /** A message of a translator, which speaks of the ids of the file, with the names. */
  inMessage(message: string): string;
  /** The same of a message that is in Spanish already. */
  inSpanish(message: string): string;
}

let last: { content: string; names: ElementNames | undefined } | undefined;
/** The names of the elements of a diagram; undefined for a text that is not one. The last answer is kept: a list asks once per row. */
export function elementNames(content: string): ElementNames | undefined {
  if (last?.content !== content) last = { content, names: read(content) };
  return last.names;
}

function read(content: string): ElementNames | undefined {
  let model: Row;
  try {
    const parsed: unknown = JSON.parse(content);
    if (!parsed || typeof parsed !== 'object') return undefined;
    model = parsed as Row;
  } catch {
    return undefined;
  }
  const names = new Map<string, string>();
  const cells = new Map<string, { rung: string; row: number; col: number }>();
  const put = (kind: ParsedElement['kind'], id: unknown, name: string | undefined): void => {
    if (typeof id === 'string' && name !== undefined) names.set(`${kind}:${id}`, name);
  };

  rows(model.rungs).forEach((rung, index) => {
    const number = String(index + 1);
    put('rung', rung.id, number);
    names.set(`rung:#${number}`, number);
    (Array.isArray(rung.grid) ? rung.grid : []).forEach((line: unknown, row) =>
      (Array.isArray(line) ? line : []).forEach((cell: Row | null, col) => {
        const element = cell?.element as Row | undefined;
        if (typeof element?.id !== 'string') return;
        cells.set(element.id, { rung: number, row, col });
        put('element', element.id, text(element.instance) ?? text(element.functionName) ?? text(element.variable));
      }),
    );
  });

  const blocks = rows(model.blocks);
  const height = (block: Row): number => Number((block.position as Row | undefined)?.y ?? 0);
  for (const block of blocks) {
    // one with no name of its own is told by its type, and by its place from the top when there are more of the type
    const alike = blocks.filter((other) => other.type === block.type).sort((a, b) => height(a) - height(b));
    const type = text(block.type);
    const place = type && (alike.length > 1 ? `${type} ${alike.indexOf(block) + 1}` : type);
    put('block', block.id, text(block.instanceName) ?? text(block.variableName) ?? place);
  }

  const steps = new Map(rows(model.steps).map((step) => [step.id, text(step.name)]));
  for (const [id, name] of steps) put('step', id, name);
  for (const each of rows(model.transitions)) {
    const from = steps.get(each.fromStep);
    const to = steps.get(each.toStep);
    if (from || to) put('transition', each.id, `${from ?? '?'} → ${to ?? '?'}`);
  }
  for (const action of rows(model.actions)) put('action', action.id, text(action.name));

  const of = (kind: ParsedElement['kind'], id: string): string => names.get(`${kind}:${id}`) ?? id;
  const at = (id: string): string | undefined => {
    const cell = cells.get(id);
    return cell && `rung ${cell.rung}, ${cell.row > 0 ? `row ${cell.row + 1}, ` : ''}column ${cell.col + 1}`;
  };
  /** The end of a wire, `'and_1.OUT'`. */
  const pinNames = (message: string): string =>
    message.replace(/'([^'.\s]+)\.(\w+)'/g, (whole, id: string, pin: string) => {
      const name = names.get(`block:${id}`);
      return name === undefined ? whole : `'${name}.${pin}'`;
    });
  /** The words of the Spanish catalog (compilerMessage.ts) for the kinds of element. */
  const SPANISH: Record<string, ParsedElement['kind']> = {
    peldaño: 'rung',
    paso: 'step',
    transición: 'transition',
    acción: 'action',
    bloque: 'block',
    'bloque fbd': 'block',
    'bloque de función': 'element',
    'caja de función': 'element',
  };
  const spanishPlace = (rung: string, row: number, col: number): string =>
    `peldaño ${rung}, ${row > 0 ? `fila ${row + 1}, ` : ''}columna ${col + 1}`;
  return {
    of,
    cell: (id) => cells.get(id),
    inSpanish: (message) =>
      pinNames(message)
        .replace(/\b(contacto|bobina) '([^']*)'/g, (whole, what: string, id: string) => {
          const cell = cells.get(id);
          return cell ? `${what} del ${spanishPlace(cell.rung, cell.row, cell.col)}` : whole;
        })
        .replace(
          /(peldaño|paso|transición|acción|bloque de función|caja de función|bloque FBD|bloque) '([^']*)'/gi,
          (_, what: string, id: string) => {
            return `${what} '${of(SPANISH[what.toLowerCase()]!, id)}'`;
          },
        )
        .replace(/\((rung:[^()\s]+)\)/g, (whole, element: SourceElementId) => {
          const parsed = parseElement(element);
          const cell = parsed?.kind === 'element' ? cells.get(parsed.id) : parsed;
          return parsed?.rung && cell ? `(${spanishPlace(of('rung', parsed.rung), cell.row ?? 0, cell.col ?? 0)})` : whole;
        }),
    inMessage: (message) =>
      pinNames(message)
        .replace(/\b(Contact|Coil) '([^']*)'( '')?/g, (whole, what: string, id: string, empty?: string) =>
          at(id) ? `${what} at ${at(id)}${empty ? ' has no variable: it' : ''}` : whole,
        )
        .replace('is not supported by the FBD transpiler', 'does not exist: choose a block of the toolbox, or declare it in the project')
        .replace(/\b(rung|step|transition|action|block|element|function) '([^']*)'/gi, (whole, what: string, id: string) => {
          const word = what.toLowerCase();
          // a function block of a rung is an element of it, and so is a function box
          const name =
            word === 'function' || (word === 'block' && cells.has(id)) ? of('element', id) : of(word as ParsedElement['kind'], id);
          return name === id ? whole : `${what} '${name}'`;
        })
        // two places named by their ids
        .replace(/\((rung:[^()\s]+)\)/g, (whole, element: SourceElementId) => {
          const parsed = parseElement(element);
          if (!parsed?.rung) return whole;
          if (parsed.kind === 'element') return at(parsed.id) ? `(${at(parsed.id)})` : whole;
          const row = parsed.row ? `row ${parsed.row + 1}, ` : '';
          return `(rung ${of('rung', parsed.rung)}, ${row}column ${(parsed.col ?? 0) + 1})`;
        }),
  };
}
