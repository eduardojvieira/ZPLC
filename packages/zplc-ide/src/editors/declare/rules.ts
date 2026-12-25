/**
 * What the build says of a declaration (LNG-031), asked before the document takes it.
 *
 * There is no rule here. A small program that declares the variable is translated by the transpiler of the language and
 * compiled by the compiler, with the Structured Text files of the project beside it for the types they declare: what they
 * refuse is refused, in their words. Which field is at fault is found the same way, one field at a time.
 */

import { CompilerError, DataType, compileMultiTaskProject, getAllFBNames, transpileToST, type ProgramSource } from '../../compiler';
import {
  declarationsOf,
  tidy,
  type Declaration,
  type DeclarationPlace,
  type DeclarationSection,
  type VisualDocument,
  type VisualLanguage,
} from '../../models/declarations';
import { collectProjectBlocks, type ProjectSourceFile } from '../../models/projectBlocks';
import type { SFCAction, SFCModel } from '../../models/sfc';
import { elementAtLine, inTheTextOf } from '../../models/sourceElements';
import { parseConstant } from '../fbd/constantText';

export type DeclarationField = 'name' | 'type' | 'address' | 'initialValue' | 'comment';

export interface DeclarationRefusal {
  field: DeclarationField;
  /** The words of the transpiler or the compiler; none when the language has no place for the field. */
  reason?: string;
}

// names that no program has: a variable with the name of a part of the probe would be refused for the probe, not for itself
const PROBE = 'Zplc_Declaration_Probe_';
/** The name of a variable of the probe whose own name is not what is asked about. */
const OTHER_NAME = 'Zplc_Probed_Variable_';

type Tables = Record<DeclarationSection, Declaration[]>;
const tables = (section: DeclarationSection, variable: Declaration): Tables => ({
  inputs: [],
  outputs: [],
  local: [],
  [section]: [variable],
});

/** A program of the language with these variables and nothing that reads them; `rest` are the names the diagram itself declares. */
function probe(language: VisualLanguage, variables: Tables, rest: Record<string, unknown> = {}): string {
  const body = {
    LD: { rungs: [] },
    FBD: { blocks: [], connections: [] },
    SFC: {
      steps: [{ id: 'zplc_probe_step_', name: 'Zplc_Probe_Step_', isInitial: true, position: { x: 0, y: 0 } }],
      transitions: [],
      actions: [],
    },
  }[language];
  return JSON.stringify({ name: PROBE, variables, ...body, ...rest });
}

/** What the diagram declares by itself beside the variables: the instances of its blocks, and its steps. */
function declaredByDiagram(document: VisualDocument): Record<string, unknown> {
  if (document.language === 'FBD') return { blocks: document.model.blocks.filter((block) => block.instanceName !== undefined) };
  if (document.language === 'SFC')
    return { steps: document.model.steps.map(({ id, name, isInitial, position }) => ({ id, name, isInitial, position })) };
  return {};
}

function problemsOf(content: string, language: VisualLanguage, project: readonly ProjectSourceFile[]): string[] {
  const translated = transpileToST(content, language, undefined, collectProjectBlocks(project));
  if (!translated.success) return translated.errors;
  const sources: ProgramSource[] = [
    { name: PROBE, content: translated.source, language: 'ST', sourceRef: PROBE },
    ...project
      .filter((file) => file.language === 'ST')
      .map((file) => ({ name: file.path ?? file.name, content: file.content, language: 'ST' as const, sourceRef: file.path ?? file.name })),
  ];
  try {
    compileMultiTaskProject(
      { name: PROBE, version: '1.0.0', tasks: [{ name: PROBE, trigger: 'cyclic', interval_ms: 10, priority: 1, programs: [PROBE] }] },
      sources,
    );
    return [];
  } catch (error) {
    if (!(error instanceof CompilerError)) throw error;
    // an error of another file of the project is not about this declaration: the build says it
    return error.errors
      .filter((each) => each.sourceRef === PROBE)
      .map((each) =>
        inTheTextOf(elementAtLine(translated.sourceMap, each.line), translated.source, each, translated.names).replace(
          /^Compilation of '[^']*' failed: /,
          '',
        ),
      );
  }
}

/** The fields of a declaration that the build refuses by themselves, each with what it says. */
function refusedFields(
  language: VisualLanguage,
  section: DeclarationSection,
  variable: Declaration,
  project: readonly ProjectSourceFile[],
): DeclarationRefusal[] {
  // the person knows the variable by its own name, not by the one it has in the probe
  const problems = (where: DeclarationSection, candidate: Declaration) =>
    problemsOf(probe(language, tables(where, candidate)), language, project).map((each) => each.replaceAll(OTHER_NAME, variable.name));
  if (problems(section, variable).length === 0)
    return [...droppedFields(language, section, variable), ...contraryAddress(section, variable, project)];
  const refused: DeclarationRefusal[] = [];
  const name = problems('local', { name: variable.name, type: 'BOOL' });
  if (name.length > 0) refused.push({ field: 'name', reason: name[0] });
  const typed = { name: OTHER_NAME, type: variable.type };
  const type = problems(section, typed);
  // the rest of the declaration is judged on its type: with a wrong one there is nothing more to say
  if (type.length > 0) return [...refused, { field: 'type', reason: type[0] }];
  for (const field of ['address', 'initialValue', 'comment'] as const) {
    if (variable[field] === undefined || variable[field] === '') continue;
    const found = problems(section, { ...typed, [field]: variable[field] });
    if (found.length > 0) refused.push({ field, reason: found[0] });
  }
  // no declaration is known that is refused while each of its fields is taken alone; one that is would still be refused
  return refused.length > 0 ? refused : [{ field: 'name', reason: problems(section, variable)[0] }];
}

/**
 * An output at an address of the inputs, or an input at one of the outputs. The translation of FBD and of SFC takes it, and nothing the
 * program writes arrives: what the one of Ladder says of it is said in the three.
 */
function contraryAddress(
  section: DeclarationSection,
  { name, address }: Declaration,
  project: readonly ProjectSourceFile[],
): DeclarationRefusal[] {
  const area = /^%([IQ])/i.exec(address ?? '')?.[1]?.toUpperCase();
  if (!(section === 'outputs' && area === 'I') && !(section === 'inputs' && area === 'Q')) return [];
  const [reason] = problemsOf(probe('LD', tables(section, { name, type: 'BOOL', address })), 'LD', project);
  return reason === undefined ? [] : [{ field: 'address', reason }];
}

/** The fields the translation of the language leaves out without a word: a person would write them and nothing would happen. */
function droppedFields(language: VisualLanguage, section: DeclarationSection, variable: Declaration): DeclarationRefusal[] {
  const text = (candidate: Declaration) => transpileToST(probe(language, tables(section, candidate)), language).source;
  return (['address', 'initialValue'] as const)
    .filter(
      (field) => variable[field] !== undefined && variable[field] !== '' && text(variable) === text({ ...variable, [field]: undefined }),
    )
    .map((field) => ({ field }));
}

/**
 * Why the document cannot take the declaration, or undefined when it can. `place` is where the declaration was, when it is a
 * change: what a file written by hand already had wrong does not stop a person from correcting another field of it.
 */
export function declarationRefusal(
  document: VisualDocument,
  place: DeclarationPlace | undefined,
  section: DeclarationSection,
  proposed: Declaration,
  project: readonly ProjectSourceFile[],
): DeclarationRefusal | undefined {
  const { language } = document;
  // what the document would hold: a cell that was emptied takes its field away
  const variable = tidy(proposed);
  const all = declarationsOf(document.model);
  const before = place && all.find((each) => each.section === place.section && each.index === place.index)?.variable;
  const refused = refusedFields(language, section, variable, project);
  if (refused.length > 0) {
    if (!before) return refused[0];
    const known = new Set(refusedFields(language, place.section, before, project).map(({ field }) => field));
    const fresh = refused.find(({ field }) => !known.has(field) || before[field] !== variable[field]);
    if (fresh) return fresh;
  }
  // the name beside the others: what the whole of the declarations has wrong with it that it had not without it
  const others: Tables = { inputs: [], outputs: [], local: [] };
  for (const each of all) if (each.variable !== before) others[each.section].push(each.variable);
  const rest = declaredByDiagram(document);
  const without = new Set(problemsOf(probe(language, others, rest), language, project));
  const named: Tables = { ...others, [section]: [...others[section], variable] };
  const reason = problemsOf(probe(language, named, rest), language, project).find((problem) => !without.has(problem));
  return reason === undefined || (before && before.name === variable.name) ? undefined : { field: 'name', reason };
}

/**
 * What the build says of the body of an action (LNG-033), or undefined. The body is judged alone, in a chart with the variables and the
 * steps of this one: what is wrong elsewhere in the chart is not said here.
 */
export function bodyRefusal(model: SFCModel, action: SFCAction, project: readonly ProjectSourceFile[]): string | undefined {
  const build = (body: string) =>
    problemsOf(
      JSON.stringify({
        ...model,
        name: PROBE,
        steps: model.steps.map((step, index) => ({
          ...step,
          actions: index === 0 ? [{ qualifier: 'N', actionName: action.id }] : [],
        })),
        transitions: [],
        actions: [{ ...action, body }],
      }),
      'SFC',
      project,
    );
  const without = new Set(build(';'));
  return build(action.body).find((problem) => !without.has(problem));
}

const SAMPLES: Record<'address' | 'initialValue', readonly unknown[]> = {
  address: ['%IX0.0', '%QX0.0', '%MX0.0'],
  initialValue: [true],
};
const taken = new Map<string, unknown>();

/** A value of the field that a variable of the section takes in this language, or undefined when it takes none. */
export function sampleOf(language: VisualLanguage, section: DeclarationSection, field: 'address' | 'initialValue'): unknown {
  const key = `${language} ${section} ${field}`;
  if (!taken.has(key))
    taken.set(
      key,
      SAMPLES[field].find((value) => refusedFields(language, section, { name: OTHER_NAME, type: 'BOOL', [field]: value }, []).length === 0),
    );
  return taken.get(key);
}

const libraryTypes = new Map<string, string[]>();

/**
 * The types a variable of the section can have: the elementary ones and the blocks of the library that the build accepts there, then
 * those of the project (`names`), which are asked with its files.
 */
export function typesOf(
  language: VisualLanguage,
  section: DeclarationSection,
  names: readonly string[],
  project: readonly ProjectSourceFile[],
): string[] {
  const accepted = (files: readonly ProjectSourceFile[]) => (type: string) =>
    problemsOf(probe(language, tables(section, { name: OTHER_NAME, type })), language, files).length === 0;
  const key = `${language} ${section}`;
  if (!libraryTypes.has(key))
    libraryTypes.set(key, [...new Set<string>([...Object.values(DataType), ...getAllFBNames()])].filter(accepted([])));
  return [...libraryTypes.get(key)!, ...names.filter(accepted(project))];
}

/** The initial value a person typed, as the file holds it: TRUE, a number and a time as what they are, any other text as it is. */
export function parseInitialValue(text: string, type: string): unknown {
  const typed = text.trim();
  if (typed === '') return undefined;
  if (/^W?STRING\b/i.test(type.trim())) return /^'(?:[^']|'')*'$/.test(typed) ? typed.slice(1, -1).replaceAll("''", "'") : typed;
  const value = parseConstant(typed)?.value;
  // a whole number the file cannot hold exactly stays as it was written
  return value === undefined || (typeof value === 'number' && !Number.isSafeInteger(value) && Number.isInteger(value)) ? typed : value;
}

export function initialValueText(value: unknown, type: string): string {
  if (value === undefined || value === null) return '';
  if (typeof value === 'boolean') return value ? 'TRUE' : 'FALSE';
  return typeof value === 'string' && /^W?STRING\b/i.test(type.trim()) ? `'${value.replaceAll("'", "''")}'` : String(value);
}
