/**
 * Validation of an LD model before it is transpiled to ST (LNG-002, LNG-003): the model is untrusted JSON, so every
 * field is checked, and each problem names the element it is about. Split out of ldToST.ts (IDE-014).
 */

import { branchPaths, type LDBranch, type LDCell } from '../models/ld';
import { DataType, getFB, parseIOAddress, parseTimeLiteral, TokenType } from '@zplc/compiler';
import { getFunctionBlockNamesForVisualEditors } from '../catalog/blockCatalog';
import { getDefaultPorts } from '../models/fbd';
import { findProjectBlock, type ProjectBlock } from '../models/projectBlocks';
import type { ProjectGlobal } from '../models/projectGlobals';
import {
  LD_BRANCH_SHAPE,
  LD_COIL_TYPES,
  LD_CONTACT_TYPES,
  LD_MODBUS_HELPERS,
  ldFunctionHasOutput,
  ldFunctionPins,
  ldFunctionSpec,
} from '../models/ldSupport';
import { GENERIC_CLASSES, oneGenericType, outsideClass, selectsNoString } from '../models/pinTypes';
import type { StdFunction } from '../catalog/stdFunctions';
import { rungPlace, unpoweredMessage, walkRung } from './ldPower';
import { Problems, cellElement, rungElement, rungItemElement, type SourceElementId } from '../models/sourceElements';

export type UnknownRecord = Record<string, unknown>;
interface SymbolInfo {
  variable: UnknownRecord;
  section: 'local' | 'inputs' | 'outputs' | 'global' | 'constant';
  area?: 'I' | 'Q' | 'M';
}
interface Writer {
  type: string;
  rung: number;
  element?: SourceElementId;
}

const IDENTIFIER = /^[A-Za-z_][A-Za-z0-9_]*$/;
const MEMBER_REFERENCE = /^([A-Za-z_][A-Za-z0-9_]*)\.([A-Za-z_][A-Za-z0-9_]*)$/;
const CUSTOM_MODBUS_BLOCKS = LD_MODBUS_HELPERS;
const SUPPORTED_CONTACTS: ReadonlySet<string> = new Set(LD_CONTACT_TYPES);
const SUPPORTED_COILS: ReadonlySet<string> = new Set(LD_COIL_TYPES);
/** The output of a standard block that carries the power on to the elements after it. */
export const POWER_OUTPUT: Record<string, string> = {
  TON: 'Q',
  TOF: 'Q',
  TP: 'Q',
  CTU: 'Q',
  CTD: 'Q',
  CTUD: 'QU',
  R_TRIG: 'Q',
  F_TRIG: 'Q',
  SR: 'Q1',
  RS: 'Q1',
};
const GENERATED_STATE = /^(_rung\d+_result(_\d+)?|_edge_r\d+_.*)$/i;
/**
 * The function blocks the project declares, for the transpilation in progress (LNG-008). The transpiler is
 * synchronous, so the blocks of one call are set at its start and cleared at its end.
 */
let projectBlocks: readonly ProjectBlock[] = [];
/** The global variables of the project, for the transpilation in progress (LNG-032): a rung reads and writes them by name. */
let projectGlobals: readonly ProjectGlobal[] = [];
/** The function blocks of the transpilation in progress. */
export const transpilationBlocks = (): readonly ProjectBlock[] => projectBlocks;
/** Sets what the project declares for the transpilation in progress; the transpiler clears it at its end. */
export function setTranspilationBlocks(blocks: readonly ProjectBlock[], globals: readonly ProjectGlobal[] = []): void {
  projectBlocks = blocks;
  projectGlobals = globals;
}
/** The globals join the declared names; a variable of the document with the same name is the one the rung means, as in the compiler. */
function addGlobals(symbols: Map<string, SymbolInfo>): void {
  for (const { name, type, constant } of projectGlobals)
    if (!symbols.has(key(name))) symbols.set(key(name), { variable: { name, type }, section: constant ? 'constant' : 'global' });
}
/** A function block of the project of this name. A project function is not placeable; the IEC ones are the `function` element. */
function projectBlock(name: unknown): ProjectBlock | undefined {
  const found = typeof name === 'string' ? findProjectBlock(projectBlocks, name) : undefined;
  return found?.kind === 'FUNCTION_BLOCK' ? found : undefined;
}
const ST_KEYWORDS = new Set<string>(Object.values(TokenType));
const SUPPORTED_DATA_TYPES = new Set(Object.values(DataType).map((type) => key(type)));

function isRecord(value: unknown): value is UnknownRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value);
}

function isPositiveInteger(value: unknown): value is number {
  return isInteger(value) && value > 0;
}

function isIdentifier(value: unknown): value is string {
  return typeof value === 'string' && IDENTIFIER.test(value) && !ST_KEYWORDS.has(value.toUpperCase());
}

function isTypeName(value: unknown): value is string {
  return typeof value === 'string' && IDENTIFIER.test(value);
}

function key(value: string): string {
  return value.toUpperCase();
}

function isSupportedLDType(value: unknown): value is string {
  return isTypeName(value) && (SUPPORTED_DATA_TYPES.has(key(value)) || Boolean(getFB(value)) || Boolean(projectBlock(value)));
}

function validateComment(value: unknown, subject: string, errors: Problems): void {
  if (value !== undefined && (typeof value !== 'string' || value.includes('(*') || value.includes('*)'))) {
    errors.push(`${subject} comment must not contain ST comment delimiters`);
  }
}

function validateVariable(value: unknown, section: SymbolInfo['section'], symbols: Map<string, SymbolInfo>, errors: Problems): void {
  if (!isRecord(value)) {
    errors.push(`${section} variable must be an object`);
    return;
  }
  if (!isIdentifier(value.name)) errors.push(`${section} variable name '${String(value.name)}' is not a safe identifier`);
  if (!isTypeName(value.type)) errors.push(`${section} variable type '${String(value.type)}' is not a safe identifier`);
  else if (!isSupportedLDType(value.type))
    errors.push(`${section} variable '${String(value.name)}' type '${value.type}' is not supported by LD`);
  let area: SymbolInfo['area'];
  if (typeof value.name === 'string' && isIdentifier(value.name)) {
    const existing = symbols.get(key(value.name));
    if (existing)
      errors.push(
        existing.variable.name === value.name
          ? `The variable '${value.name}' is declared twice`
          : `Duplicate variable '${value.name}' differs only by case`,
      );
    else symbols.set(key(value.name), { variable: value, section });
  }
  if (value.address !== undefined) {
    if (typeof value.address !== 'string') errors.push(`${section} variable '${String(value.name)}' address must be a string`);
    else {
      try {
        area = parseIOAddress(value.address).type;
        const expected = section === 'inputs' ? 'I' : section === 'outputs' ? 'Q' : 'M';
        if (area !== expected) errors.push(`${section} variable '${String(value.name)}' address must use %${expected}`);
      } catch (error) {
        errors.push(
          `${section} variable '${String(value.name)}' has invalid address: ${error instanceof Error ? error.message : String(error)}`,
        );
      }
    }
  }
  if (typeof value.name === 'string' && isIdentifier(value.name) && symbols.has(key(value.name))) {
    const symbol = symbols.get(key(value.name))!;
    if (symbol.variable === value) symbol.area = area;
  }
  validateComment(value.comment, `${section} variable '${String(value.name)}'`, errors);
  if (value.initialValue !== undefined) {
    if (section !== 'local') errors.push(`${section} variable '${String(value.name)}' initialValue is not supported`);
    validateInitialValue(value.initialValue, String(value.type), `${section} variable '${String(value.name)}'`, errors);
  }
  if (section === 'local' && typeof value.type === 'string' && (getFB(value.type) || projectBlock(value.type))) {
    if (value.initialValue !== undefined) errors.push(`Local FB '${String(value.name)}' initialValue is not supported`);
    if (value.address !== undefined) errors.push(`Local FB '${String(value.name)}' address is not supported`);
  }
}

const BIT_STRING_MAX: Record<string, bigint> = {
  BYTE: 255n,
  WORD: 65535n,
  DWORD: 4294967295n,
  LWORD: 18446744073709551615n,
};
const BIT_STRING_TYPED = /^([A-Za-z_]+)#(.+)$/;
const BIT_STRING_DECIMAL = /^-?\d+(?:_\d+)*$/;
const BIT_STRING_BASED = /^(2|8|16)#([0-9A-Fa-f]+(?:_[0-9A-Fa-f]+)*)$/;
const BASED_DIGIT_PATTERNS: Record<string, { valid: RegExp; prefix: string }> = {
  '2': { valid: /^[01]+$/, prefix: '0b' },
  '8': { valid: /^[0-7]+$/, prefix: '0o' },
  '16': { valid: /^[0-9A-Fa-f]+$/, prefix: '0x' },
};

function validateBitStringInitialValue(value: unknown, type: string, subject: string, errors: Problems): void {
  const max = BIT_STRING_MAX[type]!;
  let exact: bigint;
  if (typeof value === 'number') {
    if (!Number.isSafeInteger(value)) {
      errors.push(`${subject} initialValue must be a ${type} literal`);
      return;
    }
    exact = BigInt(value);
  } else if (typeof value === 'string') {
    let body = value;
    const typed = BIT_STRING_TYPED.exec(value);
    if (typed) {
      if (typed[1]!.toUpperCase() !== type) {
        errors.push(`${subject} initialValue '${value}' must be a ${type} literal`);
        return;
      }
      body = typed[2]!;
    }
    if (BIT_STRING_DECIMAL.test(body)) {
      exact = BigInt(body.replace(/_/g, ''));
    } else {
      const based = BIT_STRING_BASED.exec(body);
      const spec = based ? BASED_DIGIT_PATTERNS[based[1]!] : undefined;
      const digits = based ? based[2]!.replace(/_/g, '') : '';
      if (!spec || !spec.valid.test(digits)) {
        errors.push(`${subject} initialValue '${value}' must be a ${type} literal`);
        return;
      }
      exact = BigInt(`${spec.prefix}${digits}`);
    }
  } else {
    errors.push(`${subject} initialValue must be a ${type} literal`);
    return;
  }
  if (exact < 0n || exact > max) {
    errors.push(`${subject} initialValue '${String(value)}' is out of range for ${type} (0 to ${max})`);
  }
}

function validateInitialValue(value: unknown, type: string, subject: string, errors: Problems): void {
  const normalized = type.toUpperCase();
  if (normalized === 'BOOL' && typeof value !== 'boolean') errors.push(`${subject} initialValue must be BOOL`);
  else if (normalized in BIT_STRING_MAX) validateBitStringInitialValue(value, normalized, subject, errors);
  else if (
    ['SINT', 'USINT', 'INT', 'UINT', 'DINT', 'UDINT', 'LINT', 'ULINT'].includes(normalized) &&
    (!isInteger(value) || !integerFits(value, normalized))
  )
    errors.push(`${subject} initialValue is not representable as ${normalized}`);
  else if (['REAL', 'LREAL'].includes(normalized) && (typeof value !== 'number' || !Number.isFinite(value)))
    errors.push(`${subject} initialValue must be finite ${normalized}`);
  else if (normalized === 'TIME') {
    if (typeof value !== 'string') errors.push(`${subject} initialValue must be TIME`);
    else
      try {
        parseTimeLiteral(value);
      } catch (error) {
        errors.push(`${subject} has invalid TIME initialValue: ${error instanceof Error ? error.message : String(error)}`);
      }
  } else if (['STRING', 'WSTRING'].includes(normalized) && typeof value !== 'string')
    errors.push(`${subject} initialValue must be ${normalized}`);
  else if (
    !['BOOL', 'SINT', 'USINT', 'INT', 'UINT', 'DINT', 'UDINT', 'LINT', 'ULINT', 'REAL', 'LREAL', 'TIME', 'STRING', 'WSTRING'].includes(
      normalized,
    )
  )
    errors.push(`${subject} initialValue is unsupported for ${type}`);
}

function integerFits(value: number, type: string): boolean {
  const bounds: Record<string, [number, number]> = {
    SINT: [-128, 127],
    USINT: [0, 255],
    INT: [-32768, 32767],
    UINT: [0, 65535],
    DINT: [-2147483648, 2147483647],
    UDINT: [0, 4294967295],
    LINT: [-Number.MAX_SAFE_INTEGER, Number.MAX_SAFE_INTEGER],
    ULINT: [0, Number.MAX_SAFE_INTEGER],
  };
  const bound = bounds[type];
  return !bound || (value >= bound[0] && value <= bound[1]);
}

function resolveBoolReference(value: unknown, subject: string, symbols: Map<string, SymbolInfo>, errors: Problems): void {
  if (typeof value !== 'string') {
    errors.push(`${subject} must reference a declared BOOL variable`);
    return;
  }
  const member = value.match(MEMBER_REFERENCE);
  if (member) {
    const variable = symbols.get(key(member[1]));
    const fbType = variable && typeof variable.variable.type === 'string' ? variable.variable.type : undefined;
    const declared = fbType ? projectBlock(fbType) : undefined;
    const fb = fbType ? getFB(fbType) : undefined;
    const ports = fbType && (fb || declared) ? getDefaultPorts(fbType, declared ? [declared] : undefined) : undefined;
    const output = ports?.outputs.find((entry) => entry.name.toUpperCase() === member[2].toUpperCase());
    if (!variable || !ports || !output || output.type.toUpperCase() !== 'BOOL') {
      errors.push(`${subject} '${value}' must reference a BOOL FB output`);
    }
    return;
  }
  const variable = symbols.get(key(value));
  if (!variable || String(variable.variable.type).toUpperCase() !== 'BOOL')
    errors.push(`${subject} '${value}' must reference a declared BOOL variable`);
}

function resolveDestination(
  value: unknown,
  subject: string,
  symbols: Map<string, SymbolInfo>,
  errors: Problems,
  requireBool = false,
): void {
  const variable = isIdentifier(value) ? symbols.get(key(value)) : undefined;
  if (!variable) errors.push(`${subject} '${String(value)}' must reference a declared variable`);
  else if (variable.section === 'inputs') errors.push(`${subject} '${String(value)}' must not write a VAR_INPUT`);
  else if (variable.section === 'constant') errors.push(`${subject} '${String(value)}' must not write a VAR_GLOBAL CONSTANT`);
  else if (requireBool && String(variable.variable.type).toUpperCase() !== 'BOOL')
    errors.push(`${subject} '${String(value)}' must reference a declared BOOL variable`);
}

function typesCompatible(actual: string, expected: string): boolean {
  const normalizedActual = actual.toUpperCase();
  const normalizedExpected = expected.toUpperCase();
  return (
    normalizedExpected === 'ANY' ||
    (normalizedExpected === 'ANY_NUM' &&
      ['SINT', 'USINT', 'INT', 'UINT', 'DINT', 'UDINT', 'LINT', 'ULINT', 'REAL', 'LREAL'].includes(normalizedActual)) ||
    normalizedActual === normalizedExpected
  );
}

function validatePortValue(
  value: unknown,
  expectedType: string,
  subject: string,
  symbols: Map<string, SymbolInfo>,
  errors: Problems,
): void {
  if (value === 'CONNECTED') {
    if (expectedType.toUpperCase() !== 'BOOL') errors.push(`${subject} cannot take the power of the rung: only a BOOL input can`);
    return;
  }
  if (typeof value !== 'string') {
    errors.push(`${subject} must be a typed literal or symbol`);
    return;
  }
  const symbol = symbols.get(key(value));
  if (symbol) {
    if (!typesCompatible(String(symbol.variable.type), expectedType))
      errors.push(`${subject} type ${String(symbol.variable.type)} does not match ${expectedType}`);
    return;
  }
  const normalized = expectedType.toUpperCase();
  if (normalized === 'BOOL' && (value === 'TRUE' || value === 'FALSE')) return;
  if (normalized === 'TIME') {
    try {
      parseTimeLiteral(value);
      return;
    } catch {
      errors.push(`${subject} must be TIME`);
      return;
    }
  }
  if (['STRING', 'WSTRING'].includes(normalized) && /^'(?:''|[^'])*'$/.test(value)) return;
  if (
    (normalized === 'ANY' ||
      normalized === 'ANY_NUM' ||
      ['SINT', 'USINT', 'INT', 'UINT', 'DINT', 'UDINT', 'LINT', 'ULINT', 'REAL', 'LREAL'].includes(normalized)) &&
    /^-?\d+(?:\.\d+)?$/.test(value)
  ) {
    const number = Number(value);
    if (
      Number.isFinite(number) &&
      (normalized === 'ANY' ||
        normalized === 'ANY_NUM' ||
        !normalized.includes('INT') ||
        (isInteger(number) && integerFits(number, normalized)))
    )
      return;
  }
  errors.push(`${subject} must be a ${expectedType} literal or matching symbol`);
}

function validateModbusHelper(
  element: UnknownRecord,
  rung: UnknownRecord,
  symbols: Map<string, SymbolInfo>,
  writers: Map<string, Writer[]>,
  errors: Problems,
): void {
  const parameters = element.parameters;
  const outputs = element.outputs;
  if (!isRecord(parameters)) {
    errors.push(`Function block '${String(element.id)}' requires parameters.IN`);
    return;
  }
  for (const port of Object.keys(parameters)) {
    if (port !== 'IN' && port !== 'ADDR') errors.push(`Function block '${String(element.id)}' does not support input '${port}'`);
  }
  resolveDestination(parameters.IN, `Function block '${String(element.id)}' input 'IN'`, symbols, errors);
  if (parameters.ADDR === undefined) errors.push(`Function block '${String(element.id)}' requires parameters.ADDR`);
  if (
    parameters.ADDR !== undefined &&
    (typeof parameters.ADDR !== 'string' || !/^\d+$/.test(parameters.ADDR) || Number(parameters.ADDR) > 65535)
  ) {
    errors.push(`Function block '${String(element.id)}' input 'ADDR' must be a decimal address from 0 to 65535`);
  }
  if (outputs !== undefined && !isRecord(outputs)) {
    errors.push(`Function block '${String(element.id)}' outputs must be an object`);
    return;
  }
  for (const [port, destination] of Object.entries(isRecord(outputs) ? outputs : {})) {
    if (port !== 'OUT' && port !== 'STATUS') errors.push(`Function block '${String(element.id)}' does not support output '${port}'`);
    resolveDestination(destination, `Function block '${String(element.id)}' output '${port}'`, symbols, errors, port === 'STATUS');
    if (typeof destination === 'string' && isIdentifier(destination)) {
      const types = writers.get(key(destination)) ?? [];
      types.push({ type: 'function_block', rung: Number(rung.number), element: errors.element });
      writers.set(key(destination), types);
    }
  }
}

/**
 * A literal an operand of a function box may be (LNG-028, LNG-030): a number, a based or typed number, TRUE or FALSE, or a STRING
 * exactly as the compiler's lexer reads one (`readStringLiteral`): it ends at a quote, a quote inside it is written `''`, and it holds
 * no line break. The operand is passed to the ST as it is, so anything wider could close the literal and add statements. TIME is
 * read apart.
 */
const OPERAND_LITERAL = new RegExp(
  `^(?:${[
    String.raw`-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?`,
    String.raw`\d{1,2}#[0-9A-Fa-f_]+`,
    String.raw`[A-Za-z_]+#\d{1,2}#[0-9A-Fa-f_]+`,
    String.raw`[A-Za-z_]+#-?\d+(?:\.\d+)?`,
    'TRUE',
    'FALSE',
    String.raw`'(?:[^'\n\r]|'')*'`,
  ].join('|')})$`,
);
const STRING_LITERAL = /^'(?:[^'\n\r]|'')*'$/;
const REAL_LITERAL = /^-?\d+(?:\.\d+(?:[eE][+-]?\d+)?|[eE][+-]?\d+)$/;
const TYPED_LITERAL = /^([A-Za-z_]+)#/;

/** A function block type: its variable holds state, not a value that an operand or the output of a function can be. */
const isBlockType = (type: unknown): boolean => typeof type === 'string' && (Boolean(getFB(type)) || Boolean(projectBlock(type)));

function isTimeLiteral(value: string): boolean {
  try {
    parseTimeLiteral(value);
    return true;
  } catch {
    return false;
  }
}

function validateOperand(operand: unknown, pin: string, subject: string, symbols: Map<string, SymbolInfo>, errors: Problems): void {
  if (typeof operand !== 'string' || operand.trim() === '') {
    errors.push(`${subject} operand ${pin} is empty`);
    return;
  }
  const symbol = symbols.get(key(operand));
  if (symbol) {
    if (isBlockType(symbol.variable.type)) errors.push(`${subject} operand ${pin} '${operand}' must be a variable of an elementary type`);
    return;
  }
  // a member of a function block instance, such as Hold.ET: the ST compiler types it
  const member = operand.match(MEMBER_REFERENCE);
  if (member && symbols.has(key(member[1]))) return;
  if (OPERAND_LITERAL.test(operand) || isTimeLiteral(operand)) return;
  // an operand that starts as a string and is not one says how a string is written
  const hint = operand.startsWith("'")
    ? ": a STRING literal ends at its quote and holds no line break; write a quote inside a string as ''"
    : '';
  errors.push(`${subject} operand ${pin} '${operand}' is neither a declared variable nor a literal${hint}`);
}

/** The elementary type of an operand when the transpiler can know it: a declared variable, or a literal that says its type. */
function operandType(operand: unknown, symbols: Map<string, SymbolInfo>): string | undefined {
  if (typeof operand !== 'string') return undefined;
  const symbol = symbols.get(key(operand));
  if (symbol) return key(String(symbol.variable.type));
  if (STRING_LITERAL.test(operand)) return 'STRING';
  if (operand === 'TRUE' || operand === 'FALSE') return 'BOOL';
  if (isTimeLiteral(operand)) return 'TIME';
  const typed = operand.match(TYPED_LITERAL)?.[1];
  if (typed && SUPPORTED_DATA_TYPES.has(key(typed))) return key(typed);
  return REAL_LITERAL.test(operand) ? 'REAL' : undefined;
}

/**
 * What the compiler does not check in the call of a standard function (LNG-030), as FBD checks it (LNG-029): an operand the call
 * writes is a declared variable, and the generic operands are of their class and of one type.
 */
function validateCall(
  record: StdFunction,
  operands: readonly unknown[],
  pins: readonly string[],
  named: string,
  symbols: Map<string, SymbolInfo>,
  errors: Problems,
): void {
  const pinType = (pin: string): string => record.inputs.find(([name]) => name === pin)?.[1] ?? record.inputs[record.inputs.length - 1]![1];
  operands.forEach((operand, index) => {
    const pin = pins[index]!;
    if (!record.written.includes(pin) || typeof operand !== 'string' || symbols.has(key(operand))) return;
    if (OPERAND_LITERAL.test(operand) || isTimeLiteral(operand))
      errors.push(`${named} operand ${pin} '${operand}' is written by ${record.name}, so it has to be a declared variable, not a literal`);
  });
  const generic: string[] = [];
  let odd = false;
  operands.forEach((operand, index) => {
    const pin = pins[index]!;
    const wanted = GENERIC_CLASSES[pinType(pin)];
    const type = operandType(operand, symbols);
    if (!wanted || !type) return;
    generic.push(type);
    const outside = outsideClass(pinType(pin), type);
    if (outside) {
      odd = true;
      errors.push(
        wanted.types
          ? `${named} operand ${pin} is ${outside}, and ${record.name} takes ${wanted.takes} there`
          : `${named} operand ${pin} is STRING: ${selectsNoString(record.name)}`,
      );
    }
  });
  if (!odd && !oneGenericType(generic))
    errors.push(
      `${named}: its operands have different types (${[...new Set(generic)].join(', ')}); the box keeps the type of its operands, ` +
        'so convert one of them',
    );
}

/** The `function` element (LNG-028): a known function, one operand per pin, and an output for all but a comparison. */
function validateFunction(
  value: UnknownRecord,
  rung: UnknownRecord,
  symbols: Map<string, SymbolInfo>,
  writers: Map<string, Writer[]>,
  errors: Problems,
): void {
  const subject = `Function '${String(value.id)}'`;
  const spec = ldFunctionSpec(value.functionName);
  if (!spec) {
    errors.push(`${subject} names the unknown function '${String(value.functionName)}'`);
    return;
  }
  const named = `${subject} (${String(value.functionName)})`;
  if (!Array.isArray(value.operands)) {
    errors.push(`${subject} operands must be a list`);
    return;
  }
  // a function that takes more inputs (MUX) has its fixed pins and at least the extra inputs of the table; any other, its pins
  const variadic = spec.record?.variadic === true;
  // the most operands: the selector and the most inputs the table gives (MUX: K and eight inputs)
  const most = variadic && spec.record?.maxInputs !== undefined ? spec.record.maxInputs + 1 : Infinity;
  if (variadic ? value.operands.length < spec.pins.length : value.operands.length !== spec.pins.length) {
    errors.push(`${named} takes ${variadic ? 'at least ' : ''}${spec.pins.length} operands, found ${value.operands.length}`);
  } else if (value.operands.length > most) {
    errors.push(`${named} takes at most ${most} operands (${spec.pins[0]} and ${most - 1} inputs), found ${value.operands.length}`);
  } else {
    const pins = ldFunctionPins(spec, value.operands.length);
    value.operands.forEach((operand, index) => validateOperand(operand, pins[index]!, named, symbols, errors));
    if (spec.record) validateCall(spec.record, value.operands, pins, named, symbols, errors);
  }
  const hasOutput = value.output !== undefined && value.output !== '';
  if (!ldFunctionHasOutput(spec)) {
    if (hasOutput) errors.push(`${named} ${spec.kind === 'compare' ? 'is a comparison' : 'returns nothing'} and has no output`);
    return;
  }
  if (!hasOutput) {
    errors.push(`${named} needs an output variable`);
    return;
  }
  resolveDestination(value.output, `${subject} output`, symbols, errors);
  const target = isIdentifier(value.output) ? symbols.get(key(value.output)) : undefined;
  // a function block instance holds state, not a value a function can store
  if (target && target.section !== 'inputs' && isBlockType(target.variable.type))
    errors.push(`${subject} output '${String(value.output)}' must be a variable of an elementary type`);
  if (isIdentifier(value.output)) {
    const output = key(value.output);
    const writerTypes = writers.get(output) ?? [];
    writerTypes.push({ type: 'function', rung: Number(rung.number), element: errors.element });
    writers.set(output, writerTypes);
  }
}

function validateElement(
  value: unknown,
  rung: UnknownRecord,
  symbols: Map<string, SymbolInfo>,
  writers: Map<string, Writer[]>,
  elementIds: Set<string>,
  errors: Problems,
): void {
  if (!isRecord(value)) {
    errors.push(`Rung ${String(rung.number)} element must be an object`);
    return;
  }
  if (!isIdentifier(value.id)) errors.push(`Rung ${String(rung.number)} element id '${String(value.id)}' is not safe`);
  else if (elementIds.has(key(value.id))) errors.push(`Rung ${String(rung.number)} has duplicate element id '${value.id}'`);
  else elementIds.add(key(value.id));
  validateComment(value.comment, `Rung ${String(rung.number)} element '${String(value.id)}'`, errors);
  if (typeof value.type !== 'string') {
    errors.push(`Rung ${String(rung.number)} element '${String(value.id)}' type is required`);
    return;
  }
  if (SUPPORTED_CONTACTS.has(value.type)) {
    resolveBoolReference(value.variable, `Contact '${String(value.id)}'`, symbols, errors);
    return;
  }
  if (SUPPORTED_COILS.has(value.type)) {
    resolveDestination(value.variable, `Coil '${String(value.id)}'`, symbols, errors, true);
    if (typeof value.variable === 'string' && isIdentifier(value.variable)) {
      const output = key(value.variable);
      const writerTypes = writers.get(output) ?? [];
      writerTypes.push({ type: value.type, rung: Number(rung.number), element: errors.element });
      writers.set(output, writerTypes);
    }
    return;
  }
  if (value.type === 'left_rail' || value.type === 'right_rail') return;
  if (value.type === 'function') {
    validateFunction(value, rung, symbols, writers, errors);
    return;
  }
  if (value.type !== 'function_block') {
    errors.push(`Unsupported LD element type '${value.type}' (element '${String(value.id)}' in rung ${String(rung.number)})`);
    return;
  }
  if (!isTypeName(value.fbType) || !isIdentifier(value.instance)) {
    errors.push(`Function block '${String(value.id)}' requires a known type and instance`);
    return;
  }
  const declaredBlock = projectBlock(value.fbType);
  const known = new Set([...getFunctionBlockNamesForVisualEditors(), ...(declaredBlock ? [declaredBlock.name] : [])].map(key));
  if (!known.has(key(value.fbType))) {
    errors.push(`Function block '${value.fbType}' is not in the visual catalog`);
    return;
  }
  const fb = getFB(value.fbType);
  const instance = symbols.get(key(value.instance));
  if (
    !CUSTOM_MODBUS_BLOCKS.has(value.fbType) &&
    ((!fb && !declaredBlock) ||
      !instance ||
      instance.section !== 'local' ||
      String(instance.variable.type).toUpperCase() !== key(value.fbType))
  ) {
    errors.push(`Function block '${value.id}' instance '${value.instance}' must be declared as ${value.fbType}`);
  }
  if (CUSTOM_MODBUS_BLOCKS.has(value.fbType)) {
    validateModbusHelper(value, rung, symbols, writers, errors);
    return;
  }
  if (value.parameters !== undefined && !isRecord(value.parameters))
    errors.push(`Function block '${value.id}' parameters must be an object`);
  if (value.outputs !== undefined && !isRecord(value.outputs)) errors.push(`Function block '${value.id}' outputs must be an object`);
  const ports = getDefaultPorts(value.fbType, declaredBlock ? [declaredBlock] : undefined);
  validateFunctionBlockPorts(value, value.fbType, ports, symbols, writers, Number(rung.number), errors);
}

function validateFunctionBlockPorts(
  value: UnknownRecord,
  fbType: string,
  ports: { inputs: Array<{ name: string; type: string }>; outputs: Array<{ name: string; type: string }> },
  symbols: Map<string, SymbolInfo>,
  writers: Map<string, Writer[]>,
  rungNumber: number,
  errors: Problems,
): void {
  for (const [port, expression] of Object.entries(isRecord(value.parameters) ? value.parameters : {})) {
    if (!isIdentifier(port)) errors.push(`Function block '${value.id}' has unsafe input port '${port}'`);
    const portDef = ports.inputs.find((entry) => entry.name.toUpperCase() === port.toUpperCase());
    if (!portDef) errors.push(`Function block '${value.id}' input '${port}' is not supported by ${fbType}`);
    else validatePortValue(expression, portDef.type, `Function block '${value.id}' input '${port}'`, symbols, errors);
  }
  for (const [port, destination] of Object.entries(isRecord(value.outputs) ? value.outputs : {})) {
    if (!isIdentifier(port)) errors.push(`Function block '${value.id}' has unsafe output port '${port}'`);
    const portDef = ports.outputs.find((entry) => entry.name.toUpperCase() === port.toUpperCase());
    if (!portDef) errors.push(`Function block '${value.id}' output '${port}' is not supported by ${fbType}`);
    resolveDestination(destination, `Function block '${value.id}' output '${port}'`, symbols, errors);
    const symbol = typeof destination === 'string' ? symbols.get(key(destination)) : undefined;
    if (portDef && symbol && !typesCompatible(String(symbol.variable.type), portDef.type))
      errors.push(`Function block '${value.id}' output '${port}' type ${portDef.type} does not match ${String(symbol.variable.type)}`);
    if (typeof destination === 'string' && isIdentifier(destination)) {
      const output = key(destination);
      const writerTypes = writers.get(output) ?? [];
      writerTypes.push({ type: 'function_block', rung: rungNumber, element: errors.element });
      writers.set(output, writerTypes);
    }
  }
}

/**
 * Validates the input parameters and output bindings of a single LD function block element
 * using the same pin validation rules as transpilation.
 */
export function validateLDBlockPins(
  element: { id: string; fbType?: string; parameters?: Record<string, string>; outputs?: Record<string, string> },
  variables: { local?: unknown[]; inputs?: unknown[]; outputs?: unknown[] } | undefined,
  blocks: readonly ProjectBlock[] = [],
  globals: readonly ProjectGlobal[] = [],
): string[] {
  if (!element.fbType || CUSTOM_MODBUS_BLOCKS.has(element.fbType) || !variables) return [];
  const previous = [projectBlocks, projectGlobals] as const;
  setTranspilationBlocks(blocks, globals);
  try {
    const errors = new Problems();
    const symbols = new Map<string, SymbolInfo>();
    for (const section of ['local', 'inputs', 'outputs'] as const) {
      const values = variables[section];
      if (Array.isArray(values)) {
        for (const entry of values) {
          if (isRecord(entry) && typeof entry.name === 'string') {
            symbols.set(key(entry.name), { variable: entry, section });
          }
        }
      }
    }
    addGlobals(symbols);
    const declaredBlock = projectBlock(element.fbType);
    const ports = getDefaultPorts(element.fbType, declaredBlock ? [declaredBlock] : undefined);
    const writers = new Map<string, Writer[]>();
    validateFunctionBlockPorts(element as UnknownRecord, element.fbType, ports, symbols, writers, 0, errors);
    return [...errors.messages];
  } finally {
    setTranspilationBlocks(...previous);
  }
}

/** The id a rung is known by in a diagnostic: its id, or its place in the file when it has none. */
export function rungKeyOf(rung: UnknownRecord, index: number): string {
  return typeof rung.id === 'string' && rung.id !== '' ? rung.id : `#${index + 1}`;
}

export function validateLDForTranspilation(input: unknown): Problems {
  const errors = new Problems();
  if (!isRecord(input)) {
    errors.push('LD model must be an object');
    return errors;
  }
  if (!isIdentifier(input.name)) errors.push(`LD name '${String(input.name)}' is not a safe identifier`);
  if (!isRecord(input.variables)) errors.push('LD variables must be an object');
  if (!Array.isArray(input.rungs)) errors.push('LD rungs must be an array');
  if (errors.length > 0) return errors;
  const variables = input.variables as UnknownRecord;
  const symbols = new Map<string, SymbolInfo>();
  for (const section of ['local', 'inputs', 'outputs'] as const) {
    const values = variables[section];
    if (section !== 'inputs' && !Array.isArray(values)) errors.push(`LD variables.${section} must be an array`);
    if (values !== undefined && !Array.isArray(values)) errors.push(`LD variables.${section} must be an array`);
    if (Array.isArray(values)) values.forEach((value) => validateVariable(value, section, symbols, errors));
  }
  for (const symbol of symbols.values()) {
    if (GENERATED_STATE.test(String(symbol.variable.name)))
      errors.push(`Variable '${String(symbol.variable.name)}' collides with generated rung state`);
  }
  addGlobals(symbols);
  const rungIds = new Set<string>();
  const writers = new Map<string, Writer[]>();
  const rungs = input.rungs as unknown[];
  rungs.forEach((value, index) => {
    if (!isRecord(value)) {
      errors.push(`Rung ${index + 1} must be an object`, rungElement(`#${index + 1}`));
      return;
    }
    const rungKey = rungKeyOf(value, index);
    errors.within(rungElement(rungKey), () => {
      if (!isIdentifier(value.id)) errors.push(`Rung ${index + 1} id '${String(value.id)}' is not safe`);
      else if (rungIds.has(key(value.id))) errors.push(`Duplicate rung id '${value.id}'`);
      else rungIds.add(key(value.id));
      if (!Number.isInteger(value.number) || value.number !== index + 1)
        errors.push(`Rung '${String(value.id)}' number must be ${index + 1}`);
      validateComment(value.comment, `Rung '${String(value.id)}'`, errors);
      const hasGrid = value.grid !== undefined;
      const hasLegacy = value.elements !== undefined;
      if (hasGrid === hasLegacy) errors.push(`Rung '${String(value.id)}' must use exactly one of grid or legacy elements`);
      if (value.connections !== undefined && !Array.isArray(value.connections))
        errors.push(`Rung '${String(value.id)}' connections must be an array`);
      if (Array.isArray(value.connections) && value.connections.length > 0)
        errors.push(`Rung '${String(value.id)}' legacy connections are unsupported`);
      if (hasGrid) {
        const gridConfig = isRecord(value.gridConfig) ? value.gridConfig : undefined;
        const rows = gridConfig?.rows;
        const cols = gridConfig?.cols;
        const cellWidth = gridConfig?.cellWidth;
        const cellHeight = gridConfig?.cellHeight;
        if (
          !gridConfig ||
          !isPositiveInteger(rows) ||
          !isPositiveInteger(cols) ||
          !isPositiveInteger(cellWidth) ||
          !isPositiveInteger(cellHeight)
        )
          errors.push(`Rung '${String(value.id)}' gridConfig must contain positive integer dimensions`);
        if (!Array.isArray(value.grid)) errors.push(`Rung '${String(value.id)}' grid must be an array`);
        else {
          if (value.grid.length !== rows) errors.push(`Rung '${String(value.id)}' grid row count must match gridConfig`);
          const elementIds = new Set<string>();
          value.grid.forEach((row, rowIndex) => {
            if (!Array.isArray(row) || row.length !== cols) {
              errors.push(`Rung '${String(value.id)}' grid must be rectangular`);
              return;
            }
            row.forEach((cell, colIndex) => {
              errors.within(cellElement(rungKey, rowIndex, colIndex), () => {
                if (!isRecord(cell) || !('element' in cell)) {
                  errors.push(`Rung '${String(value.id)}' cell ${rowIndex},${colIndex} must contain element`);
                  return;
                }
                if (cell.element !== null) {
                  if (isRecord(cell.element) && (cell.element.row !== rowIndex || cell.element.col !== colIndex))
                    errors.push(`Rung '${String(value.id)}' element '${String(cell.element.id)}' coordinates must match its grid cell`);
                  validateElement(cell.element, value, symbols, writers, elementIds, errors);
                }
              });
            });
          });
          validateGridPowerPath(value, errors, rungKey);
        }
        validateBranches(value, errors);
      } else if (hasLegacy) {
        if (!Array.isArray(value.elements)) errors.push(`Rung '${String(value.id)}' elements must be an array`);
        else {
          const elementIds = new Set<string>();
          value.elements.forEach((element) => {
            const at = isRecord(element) && typeof element.id === 'string' ? rungItemElement(rungKey, element.id) : rungElement(rungKey);
            errors.within(at, () => validateElement(element, value, symbols, writers, elementIds, errors));
          });
        }
        if (value.verticalLinks !== undefined && (!Array.isArray(value.verticalLinks) || value.verticalLinks.length > 0))
          errors.push(`Rung '${String(value.id)}' verticalLinks require a grid and branches`);
      }
    });
  });
  for (const [destination, writerTypes] of writers) {
    const types = writerTypes.map((writer) => writer.type);
    const allowedSetReset =
      writerTypes.length === 2 &&
      new Set(types).size === 2 &&
      types.includes('coil_set') &&
      types.includes('coil_reset') &&
      new Set(writerTypes.map((writer) => writer.rung)).size === 2;
    // function boxes write only while their EN is on, so several may share a variable and the last in scan order wins (LNG-028)
    const onlyBoxes = types.every((type) => type === 'function');
    const coil = writerTypes.find((writer) => writer.type.startsWith('coil'));
    const box = writerTypes.find((writer) => writer.type === 'function');
    // the second writer is the one that is wrong: the first was there before it
    if (writerTypes.length < 2 || allowedSetReset || onlyBoxes) continue;
    const named =
      coil && box
        ? `: a coil (${String(coil.element)}) and a function box (${String(box.element)})`
        : ': use one coil for it, with its conditions in parallel branches, or a set coil and a reset coil in two rungs';
    // a coil and a box: report at the later of the two the message names, so Studio selects an element it mentions (LNG-003)
    const anchor = coil && box ? (writerTypes.indexOf(box) > writerTypes.indexOf(coil) ? box : coil) : writerTypes[1]!;
    errors.push(`Multiple writers target '${String(symbols.get(destination)?.variable.name ?? destination)}'${named}`, anchor.element);
  }
  return errors;
}

function branchRecords(rung: UnknownRecord): LDBranch[] {
  return (Array.isArray(rung.branches) ? rung.branches : []).filter(
    (branch): branch is LDBranch =>
      isRecord(branch) &&
      Array.isArray(branch.rows) &&
      branch.rows.length >= 2 &&
      branch.rows.every(isInteger) &&
      isInteger(branch.startCol) &&
      isInteger(branch.endCol),
  );
}

function validateGridPowerPath(rung: UnknownRecord, errors: Problems, rungKey: string): void {
  if (!Array.isArray(rung.grid) || !isRecord(rung.gridConfig) || !isInteger(rung.gridConfig.rows) || !isInteger(rung.gridConfig.cols))
    return;
  const grid = rung.grid as unknown[];
  const cols = rung.gridConfig.cols as number;
  const branches = branchRecords(rung);
  const branchAt = (row: number, col: number) =>
    branches.some((branch) => branch.rows.includes(row) && col >= branch.startCol && col <= branch.endCol);
  // an element is on a wire only on a path of a branch: the row of an inner branch is wired where that branch is (R4-03)
  const pathAt = (row: number, col: number) =>
    branches.some((branch) => col >= branch.startCol && col <= branch.endCol && branchPaths(branches, branch).includes(row));
  let structural = true;
  let requiredEnd = -1;
  grid.forEach((row, rowIndex) => {
    if (!Array.isArray(row)) {
      structural = false;
      return;
    }
    row.forEach((cell, colIndex) => {
      if (!isRecord(cell) || typeof cell.hasWire !== 'boolean') {
        errors.push(
          `Rung '${String(rung.id)}' cell ${rowIndex},${colIndex} hasWire must be boolean`,
          cellElement(rungKey, rowIndex, colIndex),
        );
        structural = false;
        return;
      }
      if (!isRecord(cell.element)) return;
      const here = cellElement(rungKey, rowIndex, colIndex);
      if (cell.element.type === 'left_rail' || cell.element.type === 'right_rail')
        errors.push(`Rung '${String(rung.id)}' rails are not allowed in a grid`, here);
      if (rowIndex === 0) requiredEnd = Math.max(requiredEnd, colIndex);
      const lost = rowIndex > 0 && !pathAt(rowIndex, colIndex);
      // a lower row in a rung with no branch is what an agent writes who does not know the shape of one: it is given (R4-27)
      const shape = lost && branches.length === 0 ? `; ${LD_BRANCH_SHAPE}` : '';
      if (!cell.hasWire || lost) errors.push(unpoweredMessage(rung, 'element', rowIndex, colIndex) + shape, here);
    });
  });
  for (const branch of branches) {
    // The main line carries the power over every branch that starts on it
    if (branch.rows[0] === 0) requiredEnd = Math.max(requiredEnd, branch.endCol);
    for (const rowIndex of branchPaths(branches, branch)) {
      const row = grid[rowIndex];
      if (!Array.isArray(row)) continue;
      const inside = row.slice(branch.startCol, branch.endCol + 1);
      if (rowIndex !== branch.rows[0] && !inside.some((cell) => isRecord(cell) && isRecord(cell.element))) {
        errors.push(
          `${rungPlace(rung, rowIndex)}: this path of the branch has no element. Put one on it, or remove the branch`,
          cellElement(rungKey, rowIndex, branch.startCol),
        );
      }
      // The power of a parallel row reaches the join only over a wire the whole way across the branch
      const lastCol =
        rowIndex === branch.rows[0]
          ? row.reduce(
              (last: number, cell, col) => (isRecord(cell) && isRecord(cell.element) && col <= branch.endCol ? col : last),
              branch.startCol,
            )
          : branch.endCol;
      for (let col = branch.startCol; col <= lastCol; col++) {
        if (!isRecord(row[col]) || row[col].hasWire !== true) {
          errors.push(`${rungPlace(rung, rowIndex, col)}: the path of the branch has no wire here`, cellElement(rungKey, rowIndex, col));
          break;
        }
      }
    }
  }
  const primaryRow = grid[0];
  if (Array.isArray(primaryRow)) {
    for (let col = 0; col <= requiredEnd; col++) {
      if (!isRecord(primaryRow[col]) || primaryRow[col].hasWire !== true)
        errors.push(`${rungPlace(rung, 0, col)}: the first row has no wire here`, cellElement(rungKey, 0, col));
    }
  }
  for (let rowIndex = 1; rowIndex < grid.length; rowIndex++) {
    const row = grid[rowIndex];
    if (!Array.isArray(row)) continue;
    row.forEach((cell, colIndex) => {
      // an element that no wire reaches is one problem, and it is already said
      if (!isRecord(cell) || isRecord(cell.element)) return;
      if ((cell.hasWire === true || cell.element !== null) && !branchAt(rowIndex, colIndex))
        errors.push(
          `${rungPlace(rung, rowIndex, colIndex)}: this cell is on no branch, so it must have no wire and no element`,
          cellElement(rungKey, rowIndex, colIndex),
        );
    });
  }
  // The power must reach every element: a branch has to start on a row that has power, and an element on
  // a row after its branch has ended is on no path at all
  if (structural && errors.length === 0) {
    walkRung(grid as LDCell[][], branches, cols, {
      rail: true,
      join: (values: boolean[]) => values.some(Boolean),
      element: (_element, _row, _col, power) => power,
      unpowered: (what, row, col) => errors.push(unpoweredMessage(rung, what, row, col), cellElement(rungKey, row, col)),
    });
  }
}

function validateBranches(rung: UnknownRecord, errors: Problems): void {
  const branches = rung.branches;
  if (rung.verticalLinks !== undefined && !Array.isArray(rung.verticalLinks))
    errors.push(`Rung '${String(rung.id)}' verticalLinks must be an array`);
  if (Array.isArray(rung.verticalLinks) && rung.verticalLinks.length > 0 && (!Array.isArray(branches) || branches.length === 0))
    errors.push(`Rung '${String(rung.id)}' verticalLinks require branches`);
  if (branches === undefined) return;
  if (!Array.isArray(branches)) {
    errors.push(`Rung '${String(rung.id)}' branches must be an array`);
    return;
  }
  const config = isRecord(rung.gridConfig) ? rung.gridConfig : {};
  const configCols = config.cols;
  const configRows = config.rows;
  const accepted: LDBranch[] = [];
  const seen = new Set<string>();
  for (const branch of branches) {
    const startCol = isRecord(branch) ? branch.startCol : undefined;
    const endCol = isRecord(branch) ? branch.endCol : undefined;
    const rows = isRecord(branch) ? branch.rows : undefined;
    if (
      !isRecord(branch) ||
      !isIdentifier(branch.id) ||
      !isInteger(startCol) ||
      !isInteger(endCol) ||
      !Array.isArray(rows) ||
      new Set(rows).size !== rows.length ||
      (branch.parentBranchId !== undefined && typeof branch.parentBranchId !== 'string') ||
      startCol < 0 ||
      endCol < startCol ||
      !isInteger(configCols) ||
      !isInteger(configRows) ||
      endCol >= configCols ||
      rows.length < 2 ||
      rows.some((row) => !isInteger(row) || row < 0 || row >= configRows)
    ) {
      errors.push(
        `Rung '${String(rung.id)}' has an invalid branch${isRecord(branch) && typeof branch.id === 'string' ? ` '${branch.id}'` : ''}; ` +
          LD_BRANCH_SHAPE,
      );
      continue;
    }
    if (seen.has(key(branch.id))) errors.push(`Rung '${String(rung.id)}' has duplicate branch id '${branch.id}'`);
    seen.add(key(branch.id));
    accepted.push(branch as unknown as LDBranch);
  }
  const contains = (outer: LDBranch, inner: LDBranch) => outer.startCol <= inner.startCol && inner.endCol <= outer.endCol;
  for (const branch of accepted) {
    if (branch.parentBranchId === undefined) continue;
    const parent = accepted.find((candidate) => key(candidate.id) === key(branch.parentBranchId!));
    if (!parent) errors.push(`Rung '${String(rung.id)}' branch '${branch.id}' names an unknown parent '${branch.parentBranchId}'`);
    else if (!contains(parent, branch) || !parent.rows.includes(branch.rows[0])) {
      errors.push(`Rung '${String(rung.id)}' branch '${branch.id}' does not fit inside its parent '${parent.id}'`);
    }
  }
  // Branches nest (the inner one names the outer as its parent) or stand apart: any other overlap has no meaning
  const ancestors = (branch: LDBranch): Set<string> => {
    const found = new Set<string>();
    for (let next = branch.parentBranchId; next !== undefined && !found.has(key(next));) {
      found.add(key(next));
      next = accepted.find((candidate) => key(candidate.id) === key(next!))?.parentBranchId;
    }
    return found;
  };
  for (let i = 0; i < accepted.length; i++) {
    for (let j = i + 1; j < accepted.length; j++) {
      const a = accepted[i];
      const b = accepted[j];
      const overlap = a.startCol <= b.endCol && b.startCol <= a.endCol;
      if (overlap && !ancestors(a).has(key(b.id)) && !ancestors(b).has(key(a.id))) {
        errors.push(`Rung '${String(rung.id)}' has overlapping branches '${a.id}' and '${b.id}'`);
      }
    }
  }
}
