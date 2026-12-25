/**
 * The messages of the compiler that the application shows in the language of the interface. Every text here is the one the
 * compiler gives now: when its wording changes and the catalog does not, the message stays in English and this file fails.
 */
import { join } from 'node:path';
import { describe, expect, it } from 'bun:test';
import { checkProject } from '@zplc/compiler';

import { box, coil, contact, ldFile, rungsFile, variable } from '../transpiler/ldFunctionFixture';
import { compileSingleFileWithTask, transpileToST } from '../compiler/index';
import { compileScenario } from '../test-engine';
import { compilerMessageText, matchedTemplate, type TemplateKey } from './compilerMessageText';

// The messages of the reference page, one for each code: the tests of the compiler hold each to what a build says. The package
// does not export them, and a literal path would put the sources of the compiler under the type rules of this one.
const EXAMPLES = join(import.meta.dir, '../../../zplc-compiler/src/compiler/error-examples.ts');
const { ERROR_EXAMPLES } = (await import(EXAMPLES)) as { ERROR_EXAMPLES: Record<string, { message: string }> };

/** The first message of the compiler for `statement`, in a program with a variable of each type. */
function real(statement: string, before = '', more = ''): string {
  const content =
    `${before}PROGRAM P\nVAR\n  d : DATE; e : DATE; dt : DT; t : TIME; n : DINT; q : BOOL; r : REAL; b : BOOL; s : STRING; w : WORD; ws ` +
    `: WSTRING;${more}\n` +
    `END_VAR\n  ${statement}\nEND_PROGRAM\n`;
  const found = checkProject([{ ref: 'src/main.st', content }], { reportWarnings: ['FUNCTION_OUTPUT_NOT_READABLE'] });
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

/** For each text of the catalog: how the compiler is made to say it, and words its Spanish has to hold. */
const CASES: Record<TemplateKey, [messages: () => string | string[], spanish: string[]]> = {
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
  'compiler.unknownIdentifier': [() => real('n := nobody;'), ["El nombre 'nobody' no está declarado"]],
  'compiler.unknownIdentifierNear': [
    () => file('PROGRAM P\nVAR Lamp : BOOL; END_VAR\n  Lampp := TRUE;\nEND_PROGRAM\n'),
    ["El nombre 'Lampp' no está declarado. Nombres parecidos: Lamp"],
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
    ["Más de un elemento escribe 'LAMP'", 'una bobina (', 'una caja de función ('],
  ],
  'compiler.writtenTwice': [
    () =>
      ldRungs([
        { cols: 1, grid: [[coil('k', 'Lamp')]] },
        { cols: 1, grid: [[coil('k', 'Lamp')]] },
      ]),
    ["Más de un elemento escribe 'LAMP'"],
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
    ["La rama 'b1' del peldaño 'r1' necesita un elemento en la fila 1"],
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
    ["La rama 'b1' del peldaño 'r1' debe estar cableada"],
  ],
  'compiler.outsideBranch': [
    () =>
      ldRungs([
        {
          cols: 2,
          grid: [
            [contact('c1', 'Go'), coil('k', 'Lamp')],
            [contact('c2', 'Go'), null],
          ],
        },
      ]),
    ["El elemento 'c2' de la fila 1 del peldaño 'r1'", 'las columnas que abarca'],
  ],
  'compiler.rungWire': [
    () => ldRungs([{ cols: 3, grid: [[contact('c1', 'Go'), null, coil('k', 'Lamp')]] }], { '0,1': false }),
    ["La fila 0 del peldaño 'r1' debe estar cableada"],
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
    ['tiene un cable suelto en la columna 0'],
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
  it.each(Object.entries(CASES))('%s is the text the compiler gives, and it is shown in Spanish', (key, [messages, spanish]) => {
    const said = [messages()].flat();
    const text = said.find((each) => matchedTemplate(each) === key)!;
    expect(text, `${key}: ${said.join(' | ')}`).toBeDefined();
    const shown = compilerMessageText(text, 'es');
    for (const words of spanish) expect(shown).toContain(words);
    expect(shown).not.toMatch(/\{\w+\}/);
    expect(shown).not.toMatch(/\b(the|must|cannot|does not)\b/);
    expect(compilerMessageText(text, 'en')).toBe(text);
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
    const other = "Somewhere else: Unknown identifier 'x'";
    expect(compilerMessageText(other, 'es')).toBe(other);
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
