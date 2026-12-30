/**
 * The messages of the compiler that the application shows in the language of the interface. Every text here is the one the
 * compiler gives now: when its wording changes and the catalog does not, the message stays in English and this file fails.
 */
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'bun:test';
import { checkProject, WARNING_CODES } from '@zplc/compiler';

import { box, coil, contact, ldFile, rungsFile, variable } from '../transpiler/ldFunctionFixture';
import { compileSingleFileWithTask, transpileToST } from '../compiler/index';
import type { FBDModel } from '../models/fbd';
import { INTEGER_LITERAL, judgeConnection, pinTypeProblem } from '../models/pinTypes';
import { compilerCompile } from '../cli/toolApi';
import { globalListMessage } from '../project/unlistedSources';
import { compileScenario } from '../test-engine';
import { diagramWarnings } from '../transpiler/diagramWarnings';
import { compilerMessageText, matchedTemplate, type TemplateKey } from './compilerMessageText';

// The messages of the reference page, one for each code: the tests of the compiler hold each to what a build says. The package
// does not export them, and a literal path would put the sources of the compiler under the type rules of this one.
const EXAMPLES = join(import.meta.dir, '../../../zplc-compiler/src/compiler/error-examples.ts');
const { ERROR_EXAMPLES } = (await import(EXAMPLES)) as { ERROR_EXAMPLES: Record<string, { message: string }> };

/** The first message of the compiler for `statement`, in a program with a variable of each type. */
function real(statement: string, before = '', more = '', options: { strictTypes?: boolean } = {}): string {
  const content =
    `${before}PROGRAM P\nVAR\n  d : DATE; e : DATE; dt : DT; t : TIME; n : DINT; q : BOOL; r : REAL; b : BOOL; s : STRING; w : WORD; ws ` +
    `: WSTRING;${more}\n` +
    `END_VAR\n  ${statement}\nEND_PROGRAM\n`;
  const reportWarnings = WARNING_CODES.filter((code) => code !== 'UNUSED_VARIABLE' && code !== 'WRITE_ONLY_VARIABLE');
  const found = checkProject([{ ref: 'src/main.st', content }], { reportWarnings, ...options });
  expect(found.length).toBeGreaterThan(0);
  return found[0]!.message;
}

/** The first message of the compiler for this whole file. */
const file = (content: string): string => checkProject([{ ref: 'src/main.st', content }], { reportWarnings: 'all' })[0]!.message;
const declared = (text: string) => file(`PROGRAM P\nVAR\n  ${text}\nEND_VAR\nEND_PROGRAM\n`);

type Json = Record<string, unknown>;
const DECLARED = {
  local: [variable('Go', 'BOOL'), variable('N', 'INT'), variable('Hold', 'TON'), variable('Count', 'CTU')],
  inputs: [variable('In', 'BOOL')],
  outputs: [variable('Lamp', 'BOOL')],
};
const ld = (...series: Json[]) => transpileToST(JSON.stringify(ldFile(DECLARED, ...series)), 'LD').errors;
type Rungs = Parameters<typeof rungsFile>[1];
/** The errors of these rungs; `wires` sets whether a cell of the first one, `row,col`, has a wire. */
function ldRungs(rungs: Rungs, wires: Record<string, boolean> = {}): string[] {
  const model = rungsFile(DECLARED, rungs) as { rungs: Array<{ grid: Array<Array<{ hasWire: boolean }>> }> };
  for (const [cell, hasWire] of Object.entries(wires)) {
    const [row, col] = cell.split(',').map(Number);
    model.rungs[0]!.grid[row!]![col!]!.hasWire = hasWire;
  }
  return transpileToST(JSON.stringify(model), 'LD').errors;
}
/** Why the editor refuses a wire from an output of one type to an input of another. */
function refusedWire(from: string, to: string, change: { type?: string; pin?: string; to?: string; taken?: boolean } = {}): string {
  const wire = { from: { block: 'from', port: 'OUT' }, to: { block: 'to', port: 'IN' } };
  const model = {
    variables: { local: [], outputs: [] },
    blocks: [
      { id: 'from', type: 'TON', outputs: [{ name: 'OUT', type: from }] },
      { id: 'to', type: change.type ?? 'TON', inputs: [{ name: 'IN', type: to }], outputs: [{ name: 'OUT', type: to }] },
    ],
    connections: change.taken ? [{ id: 'w', ...wire }] : [],
  } as unknown as FBDModel;
  return judgeConnection(model, wire.from, { block: change.to ?? 'to', port: change.pin ?? 'IN' }).reason ?? '';
}
/** An empty diagram of the language that declares this variable. */
const declaring = (language: 'LD' | 'FBD' | 'SFC', one: Json, section = 'local') =>
  JSON.stringify({
    name: 'main',
    ...{
      LD: { rungs: [] },
      FBD: { blocks: [], connections: [] },
      SFC: { steps: [{ id: 's', name: 'Wait', isInitial: true, position: { x: 0, y: 0 } }], transitions: [], actions: [] },
    }[language],
    variables: { local: [], inputs: [], outputs: [], [section]: [one] },
  });
/** What the build says of a chart with this action and this condition. */
function chartSays(body: string, condition: string): string {
  const chart = JSON.parse(declaring('SFC', { name: 'Motor', type: 'BOOL' })) as Record<string, Json[]>;
  const model = {
    ...chart,
    variables: { local: [variable('Motor', 'BOOL'), variable('Label', 'STRING')], inputs: [], outputs: [] },
    steps: [{ ...chart.steps![0], actions: [{ qualifier: 'N', actionName: 'a1' }] }],
    actions: [{ id: 'a1', name: 'a1', type: 'ST', body }],
    transitions: [{ id: 't1', fromStep: 's', toStep: 's', condition }],
  };
  try {
    compileSingleFileWithTask(JSON.stringify(model), 'SFC', { sourceRef: 'main.sfc.json' });
  } catch (error) {
    return (error as { detail: string }).detail;
  }
  return '';
}
const variables = (language: 'LD' | 'FBD' | 'SFC', one: Json, section?: string) =>
  transpileToST(declaring(language, one, section), language).errors;
const twice = (language: 'LD' | 'SFC', ...names: string[]) => {
  const model = JSON.parse(declaring(language, {})) as { variables: { local: Json[] } };
  model.variables.local = names.map((name) => ({ name, type: 'BOOL' }));
  return transpileToST(JSON.stringify(model), language).errors;
};
const warned = (language: 'LD' | 'FBD' | 'SFC', model: Json) =>
  diagramWarnings(JSON.stringify(model), language).map(({ message }) => message);
const unwired = (type: string) => warned('FBD', { blocks: [{ id: 'n1', type }] });
/** What the compiler says of a chart that declares it, once its translation is taken. */
function built(one: Json): string {
  try {
    compileSingleFileWithTask(declaring('SFC', one), 'SFC', { sourceRef: 'main.sfc.json' });
  } catch (error) {
    return (error as { detail?: string }).detail ?? String(error);
  }
  return '';
}
const block = (instance: string, fbType: string, parameters: Json) => ({ id: 'fb', type: 'function_block', fbType, instance, parameters });
const branch = (endCol: number) => [{ id: 'b1', startCol: 0, endCol, rows: [0, 1] }];

function fbd(blocks: Json[], ...wires: Array<[from: string, to: string, port: string]>): string[] {
  const connections = wires.map(([from, to, port], index) => ({
    id: `w${index}`,
    from: { block: from, port: 'OUT' },
    to: { block: to, port },
  }));
  const variables = { local: DECLARED.local, outputs: DECLARED.outputs };
  const placed = blocks.map((each) => ({ position: { x: 0, y: 0 }, ...each }));
  return transpileToST(JSON.stringify({ name: 'D', variables, blocks: placed, connections }), 'FBD').errors;
}

function sfc({ step = {}, transition = {}, action = {} }: { step?: Json; transition?: Json; action?: Json }): string[] {
  const position = { x: 0, y: 0 };
  const steps = [
    { id: 's1', name: 'Wait', isInitial: true, position, actions: [], ...step },
    { id: 's2', name: 'Work', isInitial: false, position, actions: [] },
  ];
  const transitions = [
    { id: 't1', fromStep: 's1', toStep: 's2', condition: 'TRUE', ...transition },
    { id: 't2', fromStep: 's2', toStep: 's1', condition: 'TRUE' },
  ];
  const actions = [{ id: 'a1', name: 'Turn', type: 'ST', body: 'Lamp := TRUE;', ...action }];
  const variables = { local: [], outputs: DECLARED.outputs };
  return transpileToST(JSON.stringify({ name: 'C', variables, steps, transitions, actions }), 'SFC').errors;
}

/** What the test engine says of a test file with this change, for a program with the output Main.Lamp and the input Main.Go. */
function scenario(change: Json, condition: Json = { 'Main.Lamp': false }): string {
  const map = compileSingleFileWithTask(
    'PROGRAM Main\nVAR Go AT %IX0.0 : BOOL; Lamp AT %QX0.0 : BOOL; END_VAR\n  Lamp := Go;\nEND_PROGRAM\n',
    'ST',
    { programName: 'Main' },
  ).debugMap;
  const good = { schemaVersion: 1, id: 'a', tickMs: 10, durationMs: 100, events: [], expectations: [{ kind: 'AT', atMs: 0, condition }] };
  try {
    compileScenario({ ...good, ...change }, map);
  } catch (error) {
    return (error as Error).message.replace(/^Invalid test scenario: /, '');
  }
  return '';
}
const expects = (expectation: Json) =>
  scenario({ expectations: [{ kind: 'AT', atMs: 0, condition: { 'Main.Lamp': false }, ...expectation }] });

/** What a build says of an IL program with these lines; the first is line 6. */
function il(...lines: string[]): string {
  const head = 'PROGRAM P\nVAR\n  Start : BOOL; Motor : BOOL; N : INT; T1 : TON;\nEND_VAR\n\n';
  try {
    compileSingleFileWithTask(`${head}${lines.join('\n')}\nEND_PROGRAM\n`, 'IL', { programName: 'P' });
  } catch (error) {
    return (error as { detail: string }).detail;
  }
  return '';
}

const withOutput = (section: string) =>
  `FUNCTION F : INT\nVAR_INPUT x : INT; END_VAR\n${section} rest : INT; END_VAR\n  F := x; rest := x;\nEND_FUNCTION\n`;

/** The warnings of a build of a project with these options and files beside its program. */
async function builtWarnings(options: object, files: Record<string, string> = {}): Promise<string[]> {
  const root = await mkdtemp(join(tmpdir(), 'zplc-warnings-'));
  try {
    const tasks = [{ name: 'Main', trigger: 'cyclic', interval_ms: 10, priority: 1, programs: ['Main.st'] }];
    const project = { schemaVersion: 2, name: 'P', version: '1.0.0', tasks, ...options };
    for (const [path, content] of Object.entries({
      'zplc.json': JSON.stringify(project),
      'src/Main.st': 'PROGRAM Main\nEND_PROGRAM\n',
      ...files,
    })) {
      await mkdir(dirname(join(root, path)), { recursive: true });
      await writeFile(join(root, path), content);
    }
    return (await compilerCompile(root)).evidence.diagnostics.map(({ message }) => message);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

/** For each text of the catalog: how the compiler is made to say it, and words its Spanish has to hold. */
const CASES: Record<TemplateKey, [messages: () => string | string[] | Promise<string[]>, spanish: string[]]> = {
  'compiler.dateArithmetic': [
    () => real('t := d - e;'),
    ['El operador - no acepta un DATE', '/ 86400 (hasta 68 años de diferencia)', 'hasta 49 días'],
  ],
  'compiler.dateMixedOperator': [() => real('q := d > dt;'), ['El operador > no puede mezclar un DATE con un DT', 'hasta 49 días']],
  'compiler.dateMixedFunction': [() => real('dt := MAX(d, dt);'), ['MAX no puede mezclar un DATE con un DT', 'hasta 49 días']],
  'compiler.noConversion': [() => real('dt := d;'), ['ninguna función convierte DATE en DT', 'declare ambos con el mismo tipo']],
  'compiler.shiftReal': [() => real('r := SHL(r, 1);'), ['SHL no acepta un valor de tipo REAL', 'use * o /', 'REAL_TO_DINT']],
  'compiler.shiftBool': [() => real('b := ROL(b, 1);'), ['ROL no acepta un valor de tipo BOOL', 'BOOL_TO_WORD']],
  'compiler.shiftText': [() => real('w := SHR(s, 1);'), ['SHR no acepta un valor de tipo STRING']],
  'compiler.shiftCountConvert': [() => real('w := ROR(w, r);'), ['la cantidad N de ROR debe ser un entero', 'REAL_TO_INT']],
  'compiler.shiftCount': [() => real('w := SHL(w, d);'), ['la cantidad N de SHL debe ser un entero', 'DATE']],
  'compiler.functionOutput': [
    () => real('n := F(1);', withOutput('VAR_OUTPUT')),
    ["El VAR_OUTPUT 'rest' de la FUNCTION F", 'use un FUNCTION_BLOCK'],
  ],
  // the first typing errors
  'compiler.oneExpression': [
    () => chartSays('Motor := TRUE;', 'Motor Motor'),
    ["No se esperaba 'Motor' después de la condición", 'un operador, como AND u OR'],
  ],
  'compiler.expectedMember': [() => real('q := s.;'), ["Falta el nombre de un miembro después del punto, antes de ';'"]],
  'compiler.expectedAddress': [() => declared('Lamp AT : BOOL;'), ["Falta la dirección después de AT, por ejemplo %IX0.0, antes de ':'"]],
  'compiler.expectedBase': [
    () => file('FUNCTION_BLOCK F EXTENDS\nVAR\n n : INT;\nEND_VAR\nEND_FUNCTION_BLOCK\n'),
    ["Falta el nombre de un FUNCTION_BLOCK después de EXTENDS, antes de 'VAR'"],
  ],
  'compiler.expectedBounds': [() => declared('A : ARRAY[1] OF INT;'), ["Falta .. entre los límites del ARRAY, antes de ']'"]],
  'compiler.expectedCounter': [
    () => real('FOR 1 TO 2 DO n := 1; END_FOR;'),
    ["Falta la variable que cuenta las vueltas del FOR, antes de '1'"],
  ],
  'compiler.expectedMethod': [
    () => file('INTERFACE I\nVAR\nEND_VAR\nEND_INTERFACE\n'),
    ["Una INTERFACE solo contiene métodos: falta METHOD antes de 'VAR'"],
  ],
  'compiler.expectedTagEnd': [() => declared('A : INT {publish;'), ["Falta }, que cierra la etiqueta, antes de ';'"]],
  'compiler.expectedAfter': [() => real('n := 5'), ["Falta ; antes de 'END_PROGRAM'"]],
  'compiler.expected': [() => file('PROGRAM P\n'), ['Falta END_PROGRAM antes del final del archivo']],
  'compiler.expectedCloser': [() => real('IF b THEN n := 1;'), ["Falta END_IF, que cierra el IF de la línea 5, antes de 'END_PROGRAM'"]],
  'compiler.splitWord': [() => real('IF b THEN n := 1; END IF;'), ["Escriba END_IF como una sola palabra, no 'END IF'"]],
  'compiler.expectedElsif': [
    () => real('IF b THEN n := 1; ELSE IF q THEN n := 2; END_IF;'),
    ['escriba ELSIF para seguir el primero', 'el IF de la línea 5'],
  ],
  'compiler.expectedName': [() => declared('IF : BOOL;'), ["se encontró 'IF'", 'empieza con una letra', 'falta END_VAR']],
  'compiler.expectedAssign': [() => real('b = TRUE;'), ['Falta := después del nombre', '= solo compara']],
  'compiler.expectedValue': [() => real('n := ;'), ["Falta un valor antes de ';'"]],
  'compiler.expectedStatement': [() => real(')'), ['Se esperaba una instrucción', "se encontró ')'"]],
  'compiler.expectedType': [() => declared('Lamp : ;'), ['Falta el tipo de la variable']],
  'compiler.expectedUnit': [() => file('PROGRM P\nEND_PROGRAM\n'), ['El archivo debe seguir con VAR_GLOBAL', "se encontró 'PROGRM'"]],
  'compiler.unexpectedCharacter': [() => real('n := @;'), ["El carácter '@' no es parte del lenguaje"]],
  'compiler.openComment': [() => real('(* open'), ['El comentario que se abre con (* nunca se cierra con *)']],
  'compiler.openText': [() => real("s := 'open;"), ['Falta el apóstrofo que cierra el texto']],
  'compiler.openWideText': [() => real('ws := "open;'), ['Faltan las comillas dobles que cierran el texto antes del fin de la línea']],
  'compiler.openWideTextAtEnd': [() => file('PROGRAM P\nVAR ws : WSTRING; END_VAR\n  ws := "open'), ['antes del final del archivo']],
  'compiler.timeEmpty': [() => real('t := T#;'), ['Falta la duración después de #', 'T#500ms']],
  'compiler.invalidTime': [() => real('t := T#5x;'), ['5x no es una duración válida', 'T#500ms']],
  'compiler.timeUnit': [() => real('t := T#500;'), ['500 no tiene unidad: escriba 500ms o 500s']],
  'compiler.timeOrder': [() => real('t := T#1m1h;'), ['cada unidad una sola vez, de la mayor a la menor']],
  'compiler.timeFraction': [() => real('t := T#1.5h30m;'), ['solo la última parte puede tener decimales']],
  'compiler.timeWhole': [() => real('t := T#1.5ms;'), ['no es una cantidad entera de milisegundos']],
  'compiler.timeNegative': [() => real('t := T#-1s;'), ['es negativo']],
  'compiler.timeRange': [() => real('t := T#50d;'), ['está fuera de rango']],
  // names
  'compiler.unknownIdentifier': [
    () => real('n := nobody;'),
    ["El nombre 'nobody' no está declarado. Declárelo en un bloque VAR o, en un diagrama, en sus " + 'declaraciones'],
  ],
  'compiler.unknownIdentifierNear': [
    () => file('PROGRAM P\nVAR Lamp : BOOL; END_VAR\n  Lampp := TRUE;\nEND_PROGRAM\n'),
    ["El nombre 'Lampp' no está declarado. Declárelo en un bloque VAR o, en un diagrama, en sus declaraciones. Nombres parecidos: Lamp"],
  ],
  'compiler.callOfBlock': [() => real('TON(IN := b);'), ["'TON' es un bloque de función, no una función", 'Block1(...)']],
  'compiler.textLiteral': [() => real('s := "x";'), ["No se puede asignar un texto WSTRING a 's'"]],
  'compiler.notText': [() => real('s := 5;'), ["No se puede asignar a 's', de tipo STRING, un valor que no es un texto"]],
  'compiler.textMix': [() => real('s := ws;'), ["No se puede asignar a 's', de tipo STRING, un texto del otro tipo"]],
  'compiler.initialValue': [() => declared("W : WSTRING := 'a b';"), ["'W', de tipo WSTRING, no puede tener el valor inicial 'a b'"]],
  'compiler.wideCompare': [() => real('b := ws = ws;'), ['no se puede comparar un WSTRING']],
  'compiler.unknownType': [() => declared('Lamp : BOOLL;'), ["El tipo 'BOOLL' de la declaración de 'Lamp' no existe"]],
  'compiler.noFunctionNear': [() => real('r := SQR(r);'), ["No existe la función 'SQR'. Nombres parecidos: ", 'SQRT']],
  'compiler.noFunction': [() => real('n := QQQQQQQQQQ(1);'), ["No existe la función 'QQQQQQQQQQ'"]],
  'compiler.noCallNear': [() => real('tn(IN := b);'), ["instancia de bloque de función 'tn'. Nombres parecidos: "]],
  'compiler.noCall': [() => real('QQQQQQQQQQ(IN := b);'), ["instancia de bloque de función 'QQQQQQQQQQ'"]],
  'compiler.unknownMember': [() => ERROR_EXAMPLES.UNKNOWN_MEMBER!.message, ["'TON' no tiene ningún miembro 'Nope'"]],
  'compiler.declaredTwice': [() => declared('X : INT; X : INT;'), ["El nombre 'X' ya está declarado"]],
  'compiler.unusedVariable': [() => declared('Lamp : BOOL;'), ["La variable 'Lamp' de PROGRAM P está declarada y nunca se usa"]],
  'compiler.missingParameter': [() => ERROR_EXAMPLES.MISSING_ARGUMENT!.message, ["La llamada a la función 'Twice'", "'V'"]],
  'compiler.noParameter': [() => ERROR_EXAMPLES.UNKNOWN_PARAMETER!.message, ["La función 'Twice'", "'W'"]],
  'compiler.notParameterOf': [() => real('Timer(IM := b);', '', ' Timer : TON;'), ["'Timer' (TON) no tiene ningún parámetro 'IM'"]],
  'compiler.noProgram': [() => ERROR_EXAMPLES.NO_PROGRAM!.message, ['No hay ningún programa', 'PROGRAM']],
  'compiler.assignConstant': [() => ERROR_EXAMPLES.ASSIGNMENT_TO_CONSTANT!.message, ["a la constante 'K'"]],
  // types
  'compiler.convert': [() => real('b := n;'), ['un valor de tipo DINT donde se espera BOOL', 'DINT_TO_BOOL']],
  'compiler.convertText': [() => real('n := s;'), ['un valor de tipo STRING donde se espera DINT', 'solo con una función']],
  'compiler.condition': [() => real('IF n THEN n := 1; END_IF;'), ['Una condición debe ser BOOL y esta es DINT', 'por ejemplo x <> 0']],
  'compiler.operatorNumbers': [() => real('b := b + b;'), ['El operador + acepta números']],
  'compiler.operatorBits': [() => real('r := r AND r;'), ['El operador AND acepta BOOL', 'REAL']],
  'compiler.compareBool': [() => real('b := b > n;'), ['No se puede comparar un BOOL con un valor de tipo DINT']],
  'compiler.constantRange': [() => ERROR_EXAMPLES.CONSTANT_OUT_OF_RANGE!.message, ['La constante 300 no cabe en SINT (de -128 a 127)']],
  // Ladder
  'compiler.contactEmpty': [() => ld(contact('c1', ''), coil('k', 'Lamp')), ["El contacto 'c1' no tiene variable"]],
  'compiler.contact': [() => ld(contact('c1', 'N'), coil('k', 'Lamp')), ["El contacto 'c1' necesita", "'N' no lo es"]],
  'compiler.contactOutput': [() => ld(contact('c1', 'Hold.ET'), coil('k', 'Lamp')), ['una salida BOOL', "'Hold.ET'"]],
  'compiler.coilEmpty': [() => ld(contact('c1', 'Go'), coil('k', '')), ["La bobina 'k' no tiene variable"]],
  'compiler.coilUndeclared': [() => ld(contact('c1', 'Go'), coil('k', 'Motor')), ["La bobina 'k'", "'Motor' no lo está"]],
  'compiler.coilType': [() => ld(contact('c1', 'Go'), coil('k', 'N')), ["La bobina 'k'", "'N' es de otro tipo"]],
  'compiler.coilInput': [() => ld(contact('c1', 'Go'), coil('k', 'In')), ["no puede escribir 'In'"]],
  'compiler.blockInstance': [() => ld(block('T9', 'TON', {})), ["La instancia 'T9'", 'con el tipo TON']],
  'compiler.blockPower': [() => ld(block('Hold', 'TON', { PT: 'CONNECTED' })), ["La entrada 'PT'", 'la energía del peldaño']],
  'compiler.blockTime': [() => ld(block('Hold', 'TON', { PT: '5x' })), ["La entrada 'PT'", 'T#500ms']],
  'compiler.blockInput': [() => ld(block('Count', 'CTU', { PV: 'x' })), ["La entrada 'PV'", 'de tipo INT']],
  'compiler.boxOutput': [() => ld(box('f', 'ADD', ['N', 'N'])), ["La caja de función 'f' (ADD) necesita una variable de salida"]],
  'compiler.operandEmpty': [() => ld(box('f', 'ADD', ['', 'N'], 'N')), ["de la caja de función 'f' (ADD) está vacía"]],
  'compiler.operandUnknown': [() => ld(box('f', 'ADD', ['Zed', 'N'], 'N')), ["tiene 'Zed', que no es una variable declarada"]],
  'compiler.coilAndBox': [
    () =>
      ldRungs([
        { cols: 1, grid: [[coil('k', 'Lamp')]] },
        { cols: 1, grid: [[box('f', 'SEL', ['Go', 'Go', 'Go'], 'Lamp')]] },
      ]),
    ["Más de un elemento escribe 'Lamp'", 'una bobina (', 'una caja de función ('],
  ],
  'compiler.writtenTwice': [
    () =>
      ldRungs([
        { cols: 1, grid: [[coil('k', 'Lamp')]] },
        { cols: 1, grid: [[coil('k', 'Lamp')]] },
      ]),
    ["Más de un elemento escribe 'Lamp': use una sola bobina"],
  ],
  'compiler.branchEmpty': [
    () =>
      ldRungs([
        {
          cols: 2,
          grid: [
            [contact('c1', 'Go'), coil('k', 'Lamp')],
            [null, null],
          ],
          branches: branch(0),
        },
      ]),
    ['Peldaño 1, fila 2: este camino de la rama no tiene ningún elemento'],
  ],
  'compiler.branchWire': [
    () =>
      ldRungs([
        {
          cols: 3,
          grid: [
            [contact('c1', 'Go'), null, coil('k', 'Lamp')],
            [contact('c2', 'Go'), null, null],
          ],
          branches: branch(1),
        },
      ]),
    ['Peldaño 1, fila 2, columna 2: el camino de la rama no tiene cable aquí'],
  ],
  'compiler.outsideBranch': [
    () =>
      ldRungs([
        {
          cols: 3,
          grid: [
            [contact('c1', 'Go'), null, coil('k', 'Lamp')],
            [contact('c2', 'Go'), null, contact('c3', 'Go')],
          ],
          branches: branch(0),
        },
      ]),
    ['Peldaño 1, fila 2, columna 3: ningún cable llega a este elemento'],
  ],
  // a branch that names no parent and leaves from a row that another one has already joined
  'compiler.branchDead': [
    () =>
      ldRungs(
        [
          {
            cols: 3,
            grid: [
              [contact('c1', 'Go'), null, coil('k', 'Lamp')],
              [contact('c2', 'Go'), contact('c3', 'Go'), null],
              [null, contact('c4', 'Go'), null],
            ],
            branches: [...branch(0), { id: 'b2', startCol: 1, endCol: 1, rows: [1, 2] }],
          },
        ],
        { '1,1': true, '2,1': true },
      ),
    ['Peldaño 1, fila 2, columna 2: aquí comienza una rama y ningún cable lleva energía'],
  ],
  // what is wrong with a declaration (LNG-031)
  'compiler.variableType': [
    () => variables('LD', { name: 'Lamp', type: 'BOLO' }),
    ["Variable 'Lamp' (Local): el tipo 'BOLO' no se admite en LD"],
  ],
  'compiler.variableArea': [
    () => variables('LD', { name: 'Lamp', type: 'BOOL', address: '%IX0.0' }),
    ["Variable 'Lamp' (Local): su dirección debe comenzar con %M"],
  ],
  'compiler.variableAddress': [
    () => variables('LD', { name: 'Lamp', type: 'BOOL', address: '%Z' }),
    ["Variable 'Lamp' (Local): su dirección no es válida: %Z"],
  ],
  'compiler.address': [
    () => variables('FBD', { name: 'Lamp', type: 'BOOL', address: '%Z' }),
    ["Variable 'Lamp' (Local): Esta dirección no es válida: %Z"],
  ],
  'compiler.bitAddress': [
    () => built({ name: 'Lamp', type: 'INT', address: '%MX0.0' }),
    ['La dirección de un solo bit es para una variable BOOL'],
  ],
  'compiler.workAddress': [() => built({ name: 'Lamp', type: 'TON', address: '%MW0' }), ['El programa ya usa esa dirección %M']],
  'compiler.blockAddress': [() => variables('LD', { name: 'Hold', type: 'TON', address: '%MW0' }), ["El bloque 'Hold' no lleva dirección"]],
  'compiler.blockInitial': [() => variables('LD', { name: 'Hold', type: 'TON', initialValue: 1 }), ["El bloque 'Hold' no lleva valor"]],
  'compiler.initialNone': [
    () => variables('LD', { name: 'Lamp', type: 'BOOL', initialValue: true }, 'outputs'),
    ["Variable 'Lamp' (Salida): en esta sección no lleva valor inicial"],
  ],
  'compiler.initialLiteral': [() => variables('LD', { name: 'B', type: 'BYTE', initialValue: 2.5 }), ['debe ser un literal BYTE']],
  'compiler.initialNotLiteral': [() => variables('LD', { name: 'B', type: 'BYTE', initialValue: 'x' }), ["'x' no es un literal BYTE"]],
  'compiler.initialRange': [() => variables('LD', { name: 'B', type: 'BYTE', initialValue: 300 }), ["'300' no cabe en BYTE (de 0 a 255)"]],
  'compiler.initialInteger': [() => variables('LD', { name: 'N', type: 'INT', initialValue: 'x' }), ['un entero que quepa en INT']],
  'compiler.initialReal': [() => variables('LD', { name: 'R', type: 'REAL', initialValue: 'x' }), ['debe ser un número REAL']],
  'compiler.initialType': [() => variables('LD', { name: 'Lamp', type: 'BOOL', initialValue: 3 }), ['su valor inicial debe ser BOOL']],
  'compiler.initialUnsupported': [
    () => variables('LD', { name: 'D', type: 'DATE', initialValue: 'x' }),
    ['el tipo DATE no lleva valor inicial'],
  ],
  'compiler.initialNotTime': [
    () => variables('FBD', { name: 'D', type: 'TIME', initialValue: 'T#1x' }),
    ["'T#1x' comienza como un tiempo y no lo es"],
  ],
  'compiler.sfcComment': [() => variables('SFC', { name: 'Lamp', type: 'BOOL', comment: 'a *) b' }), ['de la variable Lamp no puede']],
  'compiler.fbdComment': [() => variables('FBD', { name: 'Lamp', type: 'BOOL', comment: 'a *) b' }), ['no puede contener (* ni *)']],
  'compiler.variableComment': [() => variables('LD', { name: 'Lamp', type: 'BOOL', comment: 'a *) b' }), ['no puede contener (* ni *)']],
  'compiler.ldName': [() => variables('LD', { name: 'IF', type: 'BOOL' }), ["El nombre 'IF' (Local) no es un identificador"]],
  'compiler.ldTypeName': [() => variables('LD', { name: 'Lamp', type: '2x' }), ["El tipo '2x' (Local) no es un identificador"]],
  'compiler.fbdName': [() => variables('FBD', { name: '2L', type: 'BOOL' }), ["Variable '2L' (Local): su nombre no es un identificador"]],
  'compiler.fbdTypeName': [() => variables('FBD', { name: 'Lamp', type: '2x' }), ["'2x' no es el nombre de un tipo"]],
  'compiler.fbdLocalAddress': [
    () => variables('FBD', { name: 'Lamp', type: 'BOOL', address: '%QX0.0' }),
    ["Variable 'Lamp' (Local): una variable local no lleva dirección"],
  ],
  'compiler.sfcName': [() => variables('SFC', { name: '2L', type: 'BOOL' }), ['debe ser un identificador']],
  'compiler.sfcKeyword': [() => variables('SFC', { name: 'IF', type: 'BOOL' }), ['es una palabra reservada']],
  'compiler.sfcTypeName': [() => variables('SFC', { name: 'Lamp', type: '2x' }), ['El tipo de la variable Lamp no es']],
  'compiler.rungWire': [
    () => ldRungs([{ cols: 3, grid: [[contact('c1', 'Go'), null, coil('k', 'Lamp')]] }], { '0,1': false }),
    ['Peldaño 1, fila 1, columna 2: la primera fila no tiene cable aquí'],
  ],
  'compiler.looseWire': [
    () =>
      ldRungs(
        [
          {
            cols: 2,
            grid: [
              [contact('c1', 'Go'), coil('k', 'Lamp')],
              [null, null],
            ],
          },
        ],
        { '1,0': true },
      ),
    ['Peldaño 1, fila 2, columna 1: esta celda no está en ninguna rama'],
  ],
  // FBD and SFC
  'compiler.fbdUnwired': [() => fbd([{ id: 'n1', type: 'NOT' }]), ["La entrada 'IN' del bloque 'n1' (NOT) no está cableada"]],
  'compiler.fbdNoVariable': [
    () =>
      fbd(
        [
          { id: 'i1', type: 'input', variableName: 'Go' },
          { id: 'o1', type: 'output' },
        ],
        ['i1', 'o1', 'IN'],
      ),
    ["El bloque 'o1' (output) no tiene variable"],
  ],
  'compiler.fbdNoInstance': [() => fbd([{ id: 't1', type: 'TON' }]), ["El bloque 't1' (TON) no tiene nombre de instancia"]],
  'compiler.fbdNoInputs': [() => fbd([{ id: 'a1', type: 'AND', inputs: [] }]), ["El bloque 'a1' (AND) no tiene entradas"]],
  'compiler.fbdMixed': [
    () =>
      fbd(
        [
          { id: 'i1', type: 'input', variableName: 'Go' },
          { id: 'i2', type: 'input', variableName: 'N' },
          { id: 'a1', type: 'AND' },
        ],
        ['i1', 'a1', 'IN1'],
        ['i2', 'a1', 'IN2'],
      ),
    ["Las entradas del bloque 'a1' (AND) mezclan BOOL con INT"],
  ],
  'compiler.sfcNoCondition': [() => sfc({ transition: { condition: ' ' } }), ["La transición 't1' no tiene condición"]],
  'compiler.sfcUnknownStep': [() => sfc({ transition: { toStep: 's9' } }), ["nombra el paso 's9', que no existe"]],
  'compiler.sfcNoAction': [
    () => sfc({ step: { actions: [{ actionName: 'a9', qualifier: 'N' }] } }),
    ["La acción 'a9' del paso 's1' no existe"],
  ],
  'compiler.sfcActionTime': [
    () => sfc({ step: { actions: [{ actionName: 'a1', qualifier: 'L' }] } }),
    ['El calificador L', 'necesita un tiempo, por ejemplo T#2s'],
  ],
  'compiler.sfcEmptyAction': [() => sfc({ action: { body: ' ' } }), ["La acción 'a1' no tiene instrucciones"]],
  'compiler.sfcStepTwice': [() => sfc({ step: { name: 'Work' } }), ["Hay dos pasos con el nombre 'Work'"]],
  'compiler.sfcActionUnnamed': [
    () => sfc({ step: { actions: [{ actionName: '', qualifier: 'N' }] } }),
    ["Una acción del paso 's1' no tiene nombre"],
  ],
  'compiler.sfcActionNameEmpty': [() => sfc({ action: { name: '' } })[0]!, ["La acción 'a1' no tiene nombre"]],
  'compiler.sfcActionMany': [
    () => {
      const action = { id: 'a1', name: 'Turn', type: 'ST', body: 'Lamp := TRUE;' };
      const position = { x: 0, y: 0 };
      const steps = [{ id: 's1', name: 'Wait', isInitial: true, position, actions: [{ actionName: 'Turn', qualifier: 'N' }] }];
      return transpileToST(
        JSON.stringify({
          name: 'C',
          variables: { local: [], outputs: DECLARED.outputs },
          steps,
          transitions: [],
          actions: [action, { ...action, id: 'a2' }],
        }),
        'SFC',
      ).errors;
    },
    ["ejecuta la acción 'Turn' y hay más de una con ese nombre"],
  ],
  'compiler.sfcActionName': [() => sfc({ action: { name: 'Turn on' } }), ['El nombre de una acción lleva solo letras']],
  'compiler.sfcActionKeyword': [() => sfc({ action: { name: 'IF' } }), ['una acción no puede ser una palabra del lenguaje']],
  'compiler.sfcStepName': [() => sfc({ step: { name: 'Wait here' } }), ['El nombre de un paso lleva solo letras']],
  'compiler.sfcStepKeyword': [() => sfc({ step: { name: 'IF' } }), ['un paso no puede ser una palabra del lenguaje']],
  'compiler.sfcStepWritten': [
    () => sfc({ action: { body: 'Wait.X := TRUE;' } }),
    ["La acción 'a1' escribe 'Wait.X', que solo se puede leer"],
  ],
  'compiler.sfcBodyComment': [() => sfc({ action: { body: '(* c *)' } }), ["La acción 'a1' no puede llevar comentarios"]],
  'compiler.sfcBodyWord': [() => sfc({ action: { body: 'RETURN;' } }), ["La acción 'a1' no puede llevar RETURN"]],
  'compiler.sfcBodyBranch': [() => sfc({ action: { body: 'ELSE' } }), ["En la acción 'a1', ELSE está fuera de un IF"]],
  'compiler.sfcBodyUntil': [() => sfc({ action: { body: 'UNTIL TRUE' } }), ['UNTIL está fuera de un REPEAT']],
  'compiler.sfcBodyUnmatched': [() => sfc({ action: { body: 'END_IF;' } }), ["En la acción 'a1', END_IF no cierra nada"]],
  'compiler.sfcBodyOpen': [() => sfc({ action: { body: 'IF Lamp THEN' } }), ["En la acción 'a1' falta cerrar IF"]],
  'compiler.sfcConditionComment': [
    () => sfc({ transition: { condition: '(* c *) TRUE' } }),
    ["transición 't1' no puede llevar comentarios"],
  ],
  'compiler.sfcConditionSingle': [() => sfc({ transition: { condition: 'Lamp; Lamp' } }), ['debe ser una sola expresión']],
  'compiler.sfcConditionOpen': [() => sfc({ transition: { condition: '(Lamp' } }), ["transición 't1' falta cerrar un paréntesis"]],
  'compiler.sfcConditionClose': [() => sfc({ transition: { condition: 'Lamp)' } }), ['sobra un paréntesis de cierre']],
  'compiler.boxOutputUnknown': [
    () => ld(box('f', 'MOVE', ['N'], 'Nobody')),
    ["La salida de la caja de función 'f' necesita una variable declarada, y 'Nobody' no lo está"],
  ],
  'compiler.sfcNoInitial': [() => sfc({ step: { isInitial: false } }), ['no tiene paso inicial']],
  'compiler.sfcDeclaredAgain': [() => twice('SFC', 'Go', 'Go'), ["La variable 'Go' ya está declarada"]],
  'compiler.declaredAgain': [() => twice('LD', 'Go', 'Go'), ["La variable 'Go' está declarada dos veces"]],
  'compiler.declaredCase': [() => twice('LD', 'Go', 'GO'), ["La variable 'GO' ya está declarada"]],
  'compiler.fbdUnknown': [() => fbd([{ id: 'n1', type: 'MIXER' }]), ["El bloque 'n1' (MIXER) no existe"]],
  // the warnings of a diagram that builds
  'compiler.rungEmpty': [() => warned('LD', rungsFile(DECLARED, [{ cols: 1, grid: [[null]] }])), ["El peldaño 'r1' está vacío"]],
  'compiler.rungLost': [() => warned('LD', ldFile(DECLARED, contact('c1', 'Go'))), ["El peldaño 'r1' no escribe nada"]],
  'compiler.contactBare': [
    () =>
      warned(
        'LD',
        rungsFile(DECLARED, [
          {
            cols: 2,
            grid: [
              [null, coil('k', 'Lamp')],
              [contact('c1', 'Go'), null],
            ],
            branches: branch(0),
          },
        ]),
      ),
    ["El contacto 'c1' no tiene efecto"],
  ],
  'compiler.contactAfter': [
    () => warned('LD', ldFile(DECLARED, contact('c1', 'Go'), coil('k', 'Lamp'), contact('c2', 'Go'))),
    ["El contacto 'c2' está después de la bobina"],
  ],
  'compiler.secondInitial': [
    () => warned('SFC', { steps: ['a', 'b'].map((id) => ({ id, isInitial: true })) }),
    ["El paso 'b' es un segundo paso inicial"],
  ],
  'compiler.stepUnreached': [
    () => warned('SFC', { steps: ['a', 'b'].map((id) => ({ id, isInitial: id === 'a' })) }),
    ["El paso 'b' nunca está activo"],
  ],
  'compiler.writtenByTwo': [
    () =>
      warned('FBD', {
        blocks: ['a', 'b'].map((id) => ({ id, type: 'output', variableName: 'Lamp' })),
        connections: ['a', 'b'].map((block) => ({ to: { block, port: 'IN' } })),
      }),
    ["El bloque FBD 'b' (output) escribe 'Lamp', que también escribe otro bloque"],
  ],
  'compiler.noPriority': [
    () => warned('SFC', { transitions: ['a', 'b'].map((id) => ({ id, fromStep: 's' })) }),
    ["La transición 'b' sale del mismo paso que la transición 'a'", 'Dé a cada una su propia prioridad'],
  ],
  'compiler.wireNotReadPins': [
    () =>
      fbd(
        [
          { id: 'v', type: 'variable', variableName: 'N' },
          { id: 'l', type: 'LIMIT', inputs: ['MN', 'IN', 'MX', 'X'].map((name) => ({ name, type: 'INT' })) },
        ],
        ['v', 'l', 'X'],
      ),
    ["no lee la entrada 'X'", 'Quite el cable o llévelo a MN, IN, MX'],
  ],
  'compiler.wireNotReadChain': [
    () =>
      fbd(
        [
          { id: 'v', type: 'variable', variableName: 'N' },
          { id: 'm', type: 'MAX', inputs: ['IN1', 'IN2', 'IN3'].map((name) => ({ name, type: 'INT' })) },
        ],
        ['v', 'm', 'IN1'],
        ['v', 'm', 'IN2'],
        ['v', 'm', 'IN3'],
      ),
    ["no lee la entrada 'IN3'", 'encadene otro bloque MAX: cada uno lee dos'],
  ],
  'compiler.sfcTimePrefix': [
    () => sfc({ step: { actions: [{ qualifier: 'L', actionName: 'a1', time: '2s' }] } }),
    ["del paso 's1' se escribe T#2s, y dice 2s"],
  ],
  'compiler.sfcAlias': [() => sfc({ step: { name: 'S2' } }), ["Dos pasos comparten el nombre 's2'"]],
  'compiler.branchInvalidId': [
    () => ldRungs([{ cols: 1, grid: [[coil('k', 'Lamp')]], branches: branch(9) }]),
    ["Una rama del peldaño 'r1' no es válida ('b1' en el archivo)"],
  ],
  'compiler.branchInvalid': [
    () => ldRungs([{ cols: 1, grid: [[coil('k', 'Lamp')]], branches: [{}] }]),
    ["Una rama del peldaño 'r1' no es válida: quítela"],
  ],
  // the warnings of a build
  'compiler.hexLiteral': [() => real('n := 0xFF;'), ['0xFF no es de IEC 61131-3', 'escriba 16#FF']],
  'compiler.realLiteral': [() => real('r := 1e3;'), ['1e3 no es de IEC 61131-3', 'escriba 1.0e3']],
  'compiler.narrowingReal': [() => real('r := lr;', '', ' lr : LREAL;'), ['Conversión implícita de LREAL a REAL', 'use LREAL_TO_REAL']],
  'compiler.narrowing': [() => real('i := n;', '', ' i : INT;'), ['Conversión implícita de DINT a INT', 'solo sus 16 bits más bajos']],
  'compiler.narrowingRealStrict': [
    () => real('r := lr;', '', ' lr : LREAL;', { strictTypes: true }),
    ['Conversión implícita de LREAL a REAL', 'Es un error porque compiler.strictTypes está activado'],
  ],
  'compiler.narrowingStrict': [
    () => real('i := n;', '', ' i : INT;', { strictTypes: true }),
    ['Conversión implícita de DINT a INT', 'Es un error porque compiler.strictTypes está activado'],
  ],
  'compiler.unreachable': [() => real('RETURN;\n  n := 1;'), ['Esta instrucción nunca se ejecuta', 'RETURN, EXIT o CONTINUE']],
  'compiler.writeOnly': [
    () => file('PROGRAM P\nVAR\n  Old : INT;\nEND_VAR\n  Old := 1;\nEND_PROGRAM\n'),
    ["La variable 'Old' de PROGRAM P se escribe y nunca se lee"],
  ],
  'compiler.watchdogReset': [
    () => real('WATCHDOG_RESET();'),
    ['WATCHDOG_RESET() no hace nada: el runtime alimenta el watchdog', 'quite la llamada'],
  ],
  'compiler.optimizationIgnored': [
    () => builtWarnings({ compiler: { optimization: 'size' } }),
    ["compiler.optimization 'size' no cambia nada", "use 'none'"],
  ],
  'compiler.notListed': [() => builtWarnings({}, { 'lib/Extra.st': '' }), ["'lib/Extra.st' no se compila", 'libraries de zplc.json']],
  'compiler.programNotRun': [
    () => builtWarnings({}, { 'src/Idle.st': 'PROGRAM Idle\nEND_PROGRAM\n' }),
    ["El programa 'Idle' no se compila", 'ninguna tarea lo ejecuta'],
  ],
  'compiler.blockNotUsed': [
    () => builtWarnings({}, { 'src/Spare.st': 'FUNCTION_BLOCK Spare\nVAR x : BOOL; END_VAR\n  x := TRUE;\nEND_FUNCTION_BLOCK\n' }),
    ["El bloque de función 'Spare' no se compila", 'ningún programa lo usa'],
  ],
  'compiler.globalListNotRead': [
    () => globalListMessage('src/globals.gvl', 'src/globals.st'),
    ["La compilación no lee 'src/globals.gvl'", "por ejemplo 'src/globals.st'"],
  ],
  // why a wire is refused while it is drawn
  'compiler.wireEndGone': [() => refusedWire('BOOL', 'BOOL', { to: 'gone' }), ['un extremo del cable no está en el diagrama']],
  'compiler.wireOutputs': [() => refusedWire('BOOL', 'BOOL', { pin: 'OUT' }), ['dos salidas no se unen']],
  'compiler.wireEnds': [() => refusedWire('BOOL', 'BOOL', { pin: 'none' }), ['un cable une una salida con una entrada']],
  'compiler.wireTaken': [() => refusedWire('BOOL', 'BOOL', { taken: true }), ["la entrada 'to.IN' ya tiene un cable"]],
  'compiler.selectsNoString': [() => refusedWire('STRING', 'ANY', { type: 'MUX' }), ['MUX no elige entre textos STRING']],
  'compiler.pinNumber': [() => refusedWire('BOOL', 'ANY_NUM', { type: 'NEG' }), ["la entrada 'IN' es BOOL; NEG toma un número"]],
  'compiler.pinInteger': [() => refusedWire('REAL', 'ANY_INT', { type: 'SHL' }), ["la entrada 'IN' es REAL; SHL toma un entero"]],
  'compiler.pinBits': [() => refusedWire('BOOL', 'ANY_BIT', { type: 'SHL' }), ["la entrada 'IN' es BOOL; SHL toma una cadena de bits"]],
  'compiler.constantInto': [() => pinTypeProblem(INTEGER_LITERAL, 'ANY_STRING')!, ['una constante entera no entra en ANY_STRING']],
  'compiler.constantOwnType': [() => pinTypeProblem(INTEGER_LITERAL, 'TIME')!, ['TIME solo toma su propio tipo']],
  'compiler.realToInteger': [
    () => refusedWire('REAL', 'INT'),
    ["'from.OUT' no puede llegar a 'to.IN': REAL es un número real", 'REAL_TO_INT'],
  ],
  'compiler.pinConvert': [() => refusedWire('BOOL', 'INT'), ['BOOL no se convierte por sí solo en INT', 'con BOOL_TO_INT']],
  'compiler.pinConvertAny': [() => refusedWire('BOOL', 'ANY_NUM'), ['BOOL no se convierte por sí solo en ANY_NUM']],
  'compiler.wireNotReadNot': [
    () =>
      fbd(
        [
          { id: 'v', type: 'variable', variableName: 'B' },
          { id: 'n', type: 'NOT', inputs: ['IN', 'IN2'].map((name) => ({ name, type: 'BOOL' })) },
        ],
        ['v', 'n', 'IN'],
        ['v', 'n', 'IN2'],
      ),
    ["no lee la entrada 'IN2'", 'Un NOT tiene una sola entrada: elimine el bloque y ponga un NOT nuevo en su lugar'],
  ],
  'compiler.wireNotRead': [
    () =>
      fbd(
        [
          { id: 'v', type: 'variable', variableName: 'N' },
          { id: 'c', type: 'constant', value: 1, inputs: [{ name: 'X', type: 'INT' }] },
        ],
        ['v', 'c', 'X'],
      ),
    ["Bloque FBD 'c' (constant): no lee la entrada 'X', así que el cable que llega a ella no hace nada. Quite el cable"],
  ],
  'compiler.effectNoStart': [() => unwired('TON'), ["El bloque 'n1' (TON) no tiene cable en IN: el temporizador nunca arranca"]],
  'compiler.effectNoTime': [
    () => warned('LD', ldFile(DECLARED, block('Hold', 'TON', { IN: 'CONNECTED' }))),
    ["El bloque de función 'fb' no tiene valor en PT: el tiempo es cero"],
  ],
  'compiler.effectNoCount': [() => unwired('CTU'), ['el contador nunca cuenta']],
  'compiler.effectLimit': [() => unwired('CTUD'), ['así que QU es TRUE desde el principio']],
  'compiler.effectNoLoad': [() => unwired('CTD'), ['el contador no tiene nada que cargar']],
  'compiler.effectNoEdge': [() => unwired('R_TRIG'), ['el bloque nunca ve un flanco']],
  // IL
  'compiler.il.undeclared': [() => il('LD Stat', 'ST Motor'), ["Línea 6: 'Stat' no está declarado"]],
  'compiler.il.memberType': [() => il('LD T1.X'), ["Línea 6: no se puede determinar el tipo de 'T1.X': TON no tiene ningún miembro 'X'"]],
  'compiler.il.mnemonic': [() => il('LDD Start'), ["Línea y columna 6:1: 'LDD' no es un operador de IL"]],
  'compiler.il.operand': [() => il('LD', 'ST Motor'), ["Falta el operando antes de 'ST'"]],
  'compiler.il.operator': [() => il('LD Start,'), ["se encontró ','"]],
  'compiler.il.noLoad': [() => il('AND Start'), ['AND usa el acumulador antes de que un LD lo cargue']],
  'compiler.il.label': [() => il('JMP fin'), ["JMP salta a la etiqueta 'fin', que no existe"]],
  'compiler.il.labelTwice': [() => il('a: LD Start', 'a: LD Start'), ["la etiqueta 'a' ya está en la línea 6"]],
  'compiler.il.boolNeeded': [() => il('LD N', 'JMPC a', 'a: LD Start'), ['JMPC necesita un acumulador BOOL']],
  'compiler.il.store': [() => il('LD N', 'ST Motor'), ["ST guarda un acumulador INT en 'Motor', que es BOOL"]],
  'compiler.il.combine': [() => il('LD Start', 'ADD N'), ["ADD no puede combinar un acumulador BOOL con 'N', que es INT"]],
  'compiler.il.input': [() => il('LD Start', 'CAL T1(INN := Start)'), ["'INN' no es una entrada de 'T1' (TON)"]],
  'compiler.il.closed': [() => il('LD Start', 'AND( Start', 'ST Motor'), ['nunca se cierra']],
  'compiler.il.opened': [() => il('LD Start', ')'), ['no cierra ninguno']],
  'compiler.il.variable': [() => il('LD N', 'ST 5'), ["ST necesita una variable y '5' es un valor"]],
  'compiler.il.boolVariable': [() => il('LD Start', 'S N'), ["S necesita una variable BOOL y 'N' es INT"]],
  'compiler.il.openText': [() => il("LD 'abc"), ['Falta el apóstrofo que cierra el texto']],
  // test files
  'compiler.test.signalNoTask': [
    () => scenario({}, { 'Fill.Lamp': true }),
    ['no existe la señal Fill.Lamp: ninguna tarea ejecuta un programa Fill (los nombres distinguen mayúsculas y minúsculas)'],
  ],
  'compiler.test.signal': [() => scenario({}, { 'Main.Lmap': true }), ['el programa no tiene la señal Main.Lmap']],
  'compiler.test.align': [() => expects({ atMs: 5 }), ['expectations[0].atMs debe ser múltiplo de tickMs']],
  'compiler.test.integer': [() => expects({ atMs: -1 }), ['expectations[0].atMs debe ser un entero']],
  'compiler.test.boolean': [() => scenario({}, { 'Main.Lamp': 'on' }), ['Main.Lamp debe ser true o false']],
  'compiler.test.bool': [() => scenario({}, { 'Main.Go': true }), ['Main.Go debe ser una señal BOOL de OPI']],
  'compiler.test.keys': [() => expects({ kindd: 'AT' }), ['expectations[0] tiene nombres que una prueba no usa']],
  'compiler.test.signalName': [() => scenario({}, { 'Main Lamp': true }), ['Programa.Variable']],
  'compiler.test.duration': [() => scenario({ durationMs: 95 }), ['durationMs debe ser mayor que cero y múltiplo de tickMs']],
  'compiler.test.window': [
    () => scenario({ expectations: [{ kind: 'FOR', fromMs: 50, forMs: 100, condition: { 'Main.Lamp': false } }] }),
    ['expectations[0] termina después de durationMs'],
  ],
};

describe('the messages of the compiler in the language of the interface', () => {
  it.each(Object.entries(CASES))('%s is the text the compiler gives, and it is shown in Spanish', async (key, [messages, spanish]) => {
    const said = [await messages()].flat();
    const text = said.find((each) => matchedTemplate(each) === key)!;
    expect(text, `${key}: ${said.join(' | ')}`).toBeDefined();
    const shown = compilerMessageText(text, 'es');
    for (const words of spanish) expect(shown).toContain(words);
    expect(shown).not.toMatch(/\{\w+\}/);
    expect(shown).not.toMatch(/\b(the|must|cannot|does not)\b/);
    expect(compilerMessageText(text, 'en')).toBe(text.replace(/; a branch of the rung is .*/, ''));
  });

  it('a VAR_IN_OUT of a function has the same text', () => {
    expect(compilerMessageText(real('n := F(1);', withOutput('VAR_IN_OUT')), 'es')).toContain("El VAR_IN_OUT 'rest' de la FUNCTION F");
  });

  it('a message about a diagram keeps the name of its element, and the note about the position is translated', () => {
    const diagram = ldFile(
      { local: [variable('Go', 'BOOL'), variable('A', 'DATE'), variable('B', 'DATE'), variable('Gap', 'TIME')] },
      contact('go', 'Go'),
      box('fn', 'SUB', ['A', 'B'], 'Gap'),
    );
    let text = '';
    try {
      compileSingleFileWithTask(JSON.stringify(diagram), 'LD', { sourceRef: 'main.ld.json' });
    } catch (error) {
      text = (error as { detail: string }).detail;
    }
    const shown = compilerMessageText(text, 'es');
    expect(shown).toStartWith("Peldaño 'r1', celda 0,1: ");
    expect(shown).toContain('El operador - no acepta un DATE');
    expect(shown).toEndWith('(posición en el texto estructurado generado)');
  });

  it('an element on no branch is one problem, and only an agent reads what a branch looks like in the file', () => {
    const lost = ldRungs([
      {
        cols: 2,
        grid: [
          [contact('c1', 'Go'), coil('k', 'Lamp')],
          [contact('c2', 'Go'), null],
        ],
      },
    ]);
    expect(lost).toHaveLength(1);
    expect(lost[0]).toContain('{"id": "b1"');
    expect(compilerMessageText(lost[0]!, 'en')).toBe(
      'Rung 1, row 2, column 1: no wire reaches this element. Move it onto a wire, or delete it',
    );
    expect(compilerMessageText(lost[0]!, 'es')).toBe(
      'Peldaño 1, fila 2, columna 1: ningún cable llega a este elemento. Muévalo a un cable o elimínelo',
    );
  });

  it('what a message says about its place is translated too, and one whose place is not known is not half translated', () => {
    expect(compilerMessageText("Compilation of 'P' failed: Expected expression, got ';'", 'es')).toStartWith(
      "No se pudo compilar 'P': Falta",
    );
    const condition = sfc({ transition: { condition: '@' } })[0]!;
    expect(compilerMessageText(condition, 'es')).toBe(
      "La condición de la transición 't1' no es válida: línea y columna 1:1: El carácter '@' no es parte del lenguaje",
    );
    const body = sfc({ action: { body: '@' } })[0]!;
    expect(compilerMessageText(body, 'es')).toBe(
      "Las instrucciones de la acción 'a1' no son válidas: línea y columna 1:1: El carácter '@' no es parte del lenguaje",
    );
    const time = sfc({ step: { actions: [{ qualifier: 'L', actionName: 'a1', time: 'T#2' }] } })[0]!;
    expect(compilerMessageText(time, 'es')).toBe(
      "El tiempo de una acción L del paso 's1' no es válido: T#2 no tiene unidad: escriba 2ms o 2s",
    );
    const initial = variables('LD', { name: 'T1', type: 'TIME', initialValue: 'T#2' })[0]!;
    expect(compilerMessageText(initial, 'es')).toBe(
      "Variable 'T1' (Local): su valor inicial no es un tiempo válido: T#2 no tiene unidad: escriba 2ms o 2s",
    );
    const other = "Somewhere else: Unknown identifier 'x'";
    expect(compilerMessageText(other, 'es')).toBe(other);
  });

  it('an action or a condition that ends too soon: the build says that the text ends there, in both languages', () => {
    const said = (body: string, condition: string) =>
      [chartSays(body, condition), compilerMessageText(chartSays(body, condition), 'es')].map((text) => text.replace(/ \([^()]*\)$/, ''));
    expect(said('Motor', 'TRUE')).toEqual([
      "SFC action 'a1' body: Expected := after assignment target, got the end of the text",
      "Instrucciones de la acción 'a1': Falta := después del nombre y se encontró el final del texto: " +
        ':= da un valor a una variable; = solo compara',
    ]);
    expect(said('Motor := TRUE', 'TRUE')[1]).toBe("Instrucciones de la acción 'a1': Falta ; antes del final del texto");
    expect(said('Motor := TRUE;', 'Motor AND')).toEqual([
      "SFC transition 't1' condition: Expected expression, got the end of the text",
      "Condición de la transición 't1': Falta un valor antes del final del texto: una variable, un número o una expresión",
    ]);
    // the parenthesis is the one of the person here
    expect(said('Motor := TRUE;', '(Motor AND )')[0]).toBe("SFC transition 't1' condition: Expected expression, got ')'");
  });

  it('a condition of more than one expression: the parenthesis that the translation closes is not asked of the person', () => {
    const said = (condition: string) =>
      chartSays('Motor := TRUE;', condition).replace(/^SFC transition 't1' condition: | \([^()]*\)$/g, '');
    const unexpected = (found: string) =>
      `Unexpected '${found}' after the condition: it is one expression, so join its parts with an operator, such as AND or OR`;
    expect(said('Motor Motor')).toBe(unexpected('Motor'));
    expect(said('(Motor) 5')).toBe(unexpected('5'));
    expect(said("Label = ')(' Motor")).toBe(unexpected('Motor'));
    expect(said('Motor AND\nMotor Motor')).toBe(unexpected('Motor'));
    // the person opened this one, and did not close it before the second name
    expect(said('(Motor Motor)')).toBe("Expected ) after expression, got 'Motor'");
    expect(said('Motor AND\n(Motor Motor)')).toBe("Expected ) after expression, got 'Motor'");
  });

  describe('a step in a message has the name that the person reads on the chart, not a word of the translation', () => {
    const chart = (condition: string, body = 'Motor := TRUE;', extra: Array<ReturnType<typeof variable>> = []) => ({
      name: 'Main',
      variables: { local: [variable('Motor', 'BOOL'), ...extra], inputs: [], outputs: [] },
      steps: [
        { id: 'step_init', name: 'Init', isInitial: true, position: { x: 0, y: 0 }, actions: ['N', 'S', 'P'].map(does) },
        { id: 'step_go', name: 'Run', isInitial: false, position: { x: 0, y: 200 }, actions: [] },
      ],
      actions: [{ id: 'act_1', name: 'act', type: 'ST', body }],
      transitions: [{ id: 'tr_1', fromStep: 'step_init', toStep: 'step_go', condition, position: { x: 0, y: 100 } }],
    });
    const does = (qualifier: string) => ({ qualifier, actionName: 'act' });
    const said = (...what: Parameters<typeof chart>): string[] => {
      try {
        compileSingleFileWithTask(JSON.stringify(chart(...what)), 'SFC', { sourceRef: 'main.sfc.json' });
      } catch (error) {
        const { detail } = error as { detail: string };
        return (['en', 'es'] as const).map((locale) =>
          compilerMessageText(detail, locale).replace(/^(SFC|Condición|Instrucciones)[^:]*: | \([^()]*\)$/g, ''),
        );
      }
      return [];
    };

    it('in a condition and in an action, for the flag and for the time of a step', () => {
      expect(said('Motor Init.X')[1]).toStartWith("No se esperaba 'Init.X' después de la condición");
      expect(said('Motor step_init.x')[0]).toStartWith("Unexpected 'Init.X' after the condition");
      expect(said('Motor Run.T')[1]).toStartWith("No se esperaba 'Run.T' después de la condición");
      expect(said('Run.T.Y')[0]).toStartWith("Cannot access member 'Y' of 'Run.T'");
      expect(said('Init.X(Motor)')).toEqual(["There is no function 'Init.X'", "No existe la función 'Init.X'"]);
      expect(said('Motor', 'Motor := Run.X Init.X;')).toEqual(["Expected ; after assignment, got 'Init.X'", "Falta ; antes de 'Init.X'"]);
    });

    it('a variable that the person called like one of those words, for a step that the chart has not, stays as it is', () => {
      const own = [variable('T_step_run', 'BOOL')];
      expect(said('Motor T_step_run', undefined, own)[0]).toStartWith("Unexpected 'T_step_run' after the condition");
      expect(said('Motor', 'Motor := TRUE T_step_run;', own)[1]).toBe("Falta ; antes de 'T_step_run'");
    });

    it('of the names it offers for a wrong one, none is a word that only the translation uses', () => {
      expect(said('X_step_ini')).toEqual([
        "Unknown identifier 'X_step_ini'. Declare it in a VAR block, or in a diagram in its declarations. " +
          'Nearest valid names: Init.X, Init.T, Run.X',
        "El nombre 'X_step_ini' no está declarado. Declárelo en un bloque VAR o, en un diagrama, en sus " +
          'declaraciones. Nombres parecidos: Init.X, Init.T, Run.X',
      ]);
      for (const wrong of ['F_tr_1', 'C_tr_1', '_S_act_2'])
        expect(said(wrong)[0]).not.toMatch(/_F_tr_1|_C_tr_1|_S_act_1|_XP_step_init|Nearest valid names: *$/);
      // a near name of the person is still offered
      expect(said('Moto')[0]).toBe(
        "Unknown identifier 'Moto'. Declare it in a VAR block, or in a diagram in its declarations. " + 'Nearest valid names: Motor',
      );
    });
  });

  it('a message with no text of its own is shown first, as it is, and the Spanish sentence of its code below', () => {
    const silent = Object.entries(ERROR_EXAMPLES).filter(([code, { message }]) => {
      const shown = compilerMessageText(message, 'es', code);
      if (matchedTemplate(message)) return shown === message || shown.includes('\n');
      const [original, sentence] = shown.split('\n');
      return original !== message || sentence!.includes('`') || sentence === message;
    });
    expect(silent.map(([code]) => code)).toEqual([]);
    const { message } = ERROR_EXAMPLES.JUMP_OUTSIDE_LOOP!;
    expect(compilerMessageText(message, 'es', 'JUMP_OUTSIDE_LOOP')).toStartWith(`${message}\n`);
    expect(compilerMessageText(message, 'en', 'JUMP_OUTSIDE_LOOP')).toBe(message);
    expect(compilerMessageText(message, 'es', 'ST_WARNING')).toBe(message);
    expect(compilerMessageText('', 'es')).toBe('');
    const [first, sentence] = compilerMessageText('a mismatch with no text here', 'es', 'TYPE_MISMATCH').split('\n');
    expect(first).toBe('a mismatch with no text here');
    expect(sentence).not.toContain('DATE');
  });
});
