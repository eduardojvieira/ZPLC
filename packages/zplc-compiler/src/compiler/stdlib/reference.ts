/**
 * ZPLC Standard Library - reference data (DOC-007)
 *
 * SPDX-License-Identifier: MIT
 *
 * The documentation of the registry in index.ts: what each function and each function block is for, its
 * signature or pin table, and one example. The reference pages of the site are generated from this file and
 * from the registry (tools/docs/generate_function_reference.ts); nothing here changes what the compiler does.
 *
 * Every registered name has an entry and every entry names a registered name: reference.test.ts fails
 * otherwise, and so does the generator. Every example is a program: the docs job compiles it and runs it on the
 * native runtime, and the values in `expect` are what it must hold after `scans` scans of `scanMs` milliseconds
 * (tools/docs/check-docs-samples.ts, VF-020). `expect` is a list of NAME=VALUE; NAME:TYPE=VALUE names the type
 * when the variable is of a type that the checker cannot read (a TIME read as UDINT).
 *
 * The type conversions (`<FROM>_TO_<TO>`, 240 of them) are not listed here: they are generated from
 * CONVERSION_TYPES (conversions.ts), and the example of each source type calls every conversion of it.
 *
 * Spanish text: neutral register, impersonal forms (decision D-10).
 */

export interface Example {
    /** The declarations and the statements of the program; the page wraps them in PROGRAM ... END_PROGRAM. */
    source: string;
    /** What the program holds after `scans` scans: a list of NAME=VALUE. */
    expect: string;
    scans?: number;
    /** Milliseconds of virtual time per scan; 10 when absent. */
    scanMs?: number;
}

export interface Described {
    category: string;
    en: string;
    es: string;
    example: Example;
}

export interface FunctionDoc extends Described {
    /** Parameter names and IEC types, in call order. A variadic function lists the fixed part and the first extras. */
    params: Array<[name: string, type: string]>;
    returns: string;
    /** Set when the registry takes any number of arguments from `params.length` on. */
    variadic?: boolean;
}

export interface PinDoc {
    name: string;
    /** IEC type: BOOL, USINT, UINT, INT, DINT, REAL, TIME or STRING. */
    type: string;
    en: string;
    es: string;
    /** The value of the pin in a new instance when it is not the zero of its type. */
    initial?: string;
}

export interface BlockDoc extends Described {
    /** The pins an ST program can read or write, in the order of the registry. */
    pins: PinDoc[];
}

export interface Category {
    id: string;
    en: string;
    es: string;
}

export const FUNCTION_CATEGORIES: Category[] = [
    { id: 'selection', en: 'Selection and limits', es: 'Selección y límites' },
    { id: 'logic', en: 'Logic', es: 'Lógica' },
    { id: 'bitwise', en: 'Bit shifts and bitwise logic', es: 'Desplazamientos y lógica de bits' },
    { id: 'arithmetic', en: 'Arithmetic', es: 'Aritmética' },
    { id: 'rounding', en: 'Rounding', es: 'Redondeo' },
    { id: 'trigonometry', en: 'Trigonometry', es: 'Trigonometría' },
    { id: 'logarithm', en: 'Logarithms and exponentials', es: 'Logaritmos y exponenciales' },
    { id: 'scaling', en: 'Scaling', es: 'Escalado' },
    { id: 'strings', en: 'Strings', es: 'Cadenas' },
    { id: 'system', en: 'System', es: 'Sistema' },
];

export const BLOCK_CATEGORIES: Category[] = [
    { id: 'timers', en: 'Timers', es: 'Temporizadores' },
    { id: 'counters', en: 'Counters', es: 'Contadores' },
    { id: 'bistables', en: 'Bistables and edge detectors', es: 'Biestables y detectores de flanco' },
    { id: 'generators', en: 'Pulse generators', es: 'Generadores de pulsos' },
    { id: 'process', en: 'Process control', es: 'Control de proceso' },
    { id: 'buffers', en: 'Buffers', es: 'Memorias intermedias' },
    { id: 'modbus', en: 'Modbus', es: 'Modbus' },
    { id: 'mqtt', en: 'MQTT', es: 'MQTT' },
    { id: 'cloud', en: 'Cloud and Sparkplug B', es: 'Nube y Sparkplug B' },
];

const fn = (
    category: string,
    params: Array<[string, string]>,
    returns: string,
    en: string,
    es: string,
    source: string,
    expect: string,
    more: Partial<Pick<FunctionDoc, 'variadic'> & Pick<Example, 'scans' | 'scanMs'>> = {},
): FunctionDoc => ({
    category,
    params,
    returns,
    en,
    es,
    ...(more.variadic ? { variadic: true } : {}),
    example: {
        source: source.trim(),
        expect,
        ...(more.scans ? { scans: more.scans } : {}),
        ...(more.scanMs ? { scanMs: more.scanMs } : {}),
    },
});

export const FUNCTION_DOCS: Record<string, FunctionDoc> = {
    MAX: fn(
        'selection',
        [
            ['IN1', 'ANY_NUM'],
            ['IN2', 'ANY_NUM'],
        ],
        'ANY_NUM',
        'Returns the larger of two values.',
        'Devuelve el mayor de dos valores.',
        'VAR\n    Result : INT;\nEND_VAR\n\nResult := MAX(3, 7);',
        'Result=7',
    ),
    MIN: fn(
        'selection',
        [
            ['IN1', 'ANY_NUM'],
            ['IN2', 'ANY_NUM'],
        ],
        'ANY_NUM',
        'Returns the smaller of two values.',
        'Devuelve el menor de dos valores.',
        'VAR\n    Result : INT;\nEND_VAR\n\nResult := MIN(3, 7);',
        'Result=3',
    ),
    LIMIT: fn(
        'selection',
        [
            ['MN', 'ANY_NUM'],
            ['IN', 'ANY_NUM'],
            ['MX', 'ANY_NUM'],
        ],
        'ANY_NUM',
        'Clamps IN between the minimum MN and the maximum MX.',
        'Limita IN entre el mínimo MN y el máximo MX.',
        'VAR\n    Result : INT;\nEND_VAR\n\nResult := LIMIT(0, 15, 10);',
        'Result=10',
    ),
    SEL: fn(
        'selection',
        [
            ['G', 'BOOL'],
            ['IN0', 'ANY'],
            ['IN1', 'ANY'],
        ],
        'ANY',
        'Returns IN0 when G is FALSE and IN1 when G is TRUE. IN0 and IN1 take any elementary type. In Structured Text SEL also ' +
            'selects strings into a STRING; FBD and Ladder refuse STRING on its inputs, so use an IF in Structured Text there.',
        'Devuelve IN0 cuando G es FALSE e IN1 cuando G es TRUE. IN0 e IN1 admiten cualquier tipo elemental. En texto estructurado SEL ' +
            'también selecciona cadenas en un STRING; FBD y Ladder rechazan STRING en sus entradas, así que allí use un IF en texto ' +
            'estructurado.',
        'VAR\n    Choice : BOOL := TRUE;\n    Result : INT;\nEND_VAR\n\nResult := SEL(Choice, 10, 20);',
        'Result=20',
    ),
    MUX: fn(
        'selection',
        [
            ['K', 'INT'],
            ['IN0', 'ANY'],
            ['IN1', 'ANY'],
        ],
        'ANY',
        'Returns the input that K selects: IN0 for 0, IN1 for 1, and so on, up to eight inputs. The inputs take any elementary type. ' +
            'In Structured Text MUX also selects strings into a STRING; FBD and Ladder refuse STRING on its inputs, so use an IF in ' +
            'Structured Text there.',
        'Devuelve la entrada que selecciona K: IN0 para 0, IN1 para 1, y así hasta ocho entradas. Las entradas admiten cualquier tipo ' +
            'elemental. En texto estructurado MUX también selecciona cadenas en un STRING; FBD y Ladder rechazan STRING en sus ' +
            'entradas, así que allí use un IF en texto estructurado.',
        'VAR\n    Result : INT;\nEND_VAR\n\nResult := MUX(2, 10, 20, 30);',
        'Result=30',
        { variadic: true },
    ),
    NAND: fn(
        'logic',
        [
            ['IN1', 'BOOL'],
            ['IN2', 'BOOL'],
        ],
        'BOOL',
        'Returns NOT (IN1 AND IN2): FALSE only when both inputs are TRUE.',
        'Devuelve NOT (IN1 AND IN2): FALSE solo cuando ambas entradas son TRUE.',
        'VAR\n    Result : BOOL;\nEND_VAR\n\nResult := NAND(TRUE, TRUE);',
        'Result=FALSE',
    ),
    NOR: fn(
        'logic',
        [
            ['IN1', 'BOOL'],
            ['IN2', 'BOOL'],
        ],
        'BOOL',
        'Returns NOT (IN1 OR IN2): TRUE only when both inputs are FALSE.',
        'Devuelve NOT (IN1 OR IN2): TRUE solo cuando ambas entradas son FALSE.',
        'VAR\n    Result : BOOL;\nEND_VAR\n\nResult := NOR(FALSE, FALSE);',
        'Result=TRUE',
    ),
    ROL: fn(
        'bitwise',
        [
            ['IN', 'DWORD'],
            ['N', 'INT'],
        ],
        'DWORD',
        'Rotates the 32 bits of IN left by N places; the bits that leave on the left enter on the right.' +
            ' An untyped integer literal is 32 bits wide: ROL(16#8000, 1) assigned to a WORD gives 0, and ROL(WORD#16#8000, 1) gives 1.',
        'Rota a la izquierda N posiciones los 32 bits de IN; los bits que salen por la izquierda entran por la derecha.' +
            ' Un literal entero sin tipo mide 32 bits: ROL(16#8000, 1) asignado a una WORD da 0, y ROL(WORD#16#8000, 1) da 1.',
        'VAR\n    Value : DWORD := 16#80000001;\n    Result : DWORD;\nEND_VAR\n\nResult := ROL(Value, 1);',
        'Result=3',
    ),
    ROR: fn(
        'bitwise',
        [
            ['IN', 'DWORD'],
            ['N', 'INT'],
        ],
        'DWORD',
        'Rotates the 32 bits of IN right by N places; the bits that leave on the right enter on the left.' +
            ' An untyped integer literal is 32 bits wide:' +
            ' ROR(16#0001, 1) assigned to a WORD gives 0, and ROR(WORD#16#0001, 1) gives 16#8000.',
        'Rota a la derecha N posiciones los 32 bits de IN; los bits que salen por la derecha entran por la izquierda.' +
            ' Un literal entero sin tipo mide 32 bits: ROR(16#0001, 1) asignado a una WORD da 0, y ROR(WORD#16#0001, 1) da 16#8000.',
        'VAR\n    Result : DWORD;\nEND_VAR\n\nResult := ROR(16#00000003, 1);',
        'Result=2147483649',
    ),
    SHL: fn(
        'bitwise',
        [
            ['IN', 'ANY_BIT'],
            ['N', 'INT'],
        ],
        'ANY_BIT',
        'Shifts IN left by N places; zeros enter on the right.' +
            ' An untyped integer literal is 32 bits wide: SHL(16#8000, 1) is computed in 32 bits.' +
            ' Write WORD#16#8000 to work within 16 bits.',
        'Desplaza IN a la izquierda N posiciones; entran ceros por la derecha.' +
            ' Un literal entero sin tipo mide 32 bits: SHL(16#8000, 1) se calcula en 32 bits.' +
            ' Escriba WORD#16#8000 para trabajar dentro de 16 bits.',
        'VAR\n    Result : WORD;\nEND_VAR\n\nResult := SHL(16#0001, 4);',
        'Result=16',
    ),
    SHR: fn(
        'bitwise',
        [
            ['IN', 'ANY_BIT'],
            ['N', 'INT'],
        ],
        'ANY_BIT',
        'Shifts IN right by N places; zeros enter on the left.' +
            ' An untyped integer literal is 32 bits wide: SHR(16#8000, 1) is computed in 32 bits.' +
            ' Write WORD#16#8000 to work within 16 bits.',
        'Desplaza IN a la derecha N posiciones; entran ceros por la izquierda.' +
            ' Un literal entero sin tipo mide 32 bits: SHR(16#8000, 1) se calcula en 32 bits.' +
            ' Escriba WORD#16#8000 para trabajar dentro de 16 bits.',
        'VAR\n    Result : WORD;\nEND_VAR\n\nResult := SHR(16#0010, 4);',
        'Result=1',
    ),
    AND_WORD: fn(
        'bitwise',
        [
            ['IN1', 'WORD'],
            ['IN2', 'WORD'],
        ],
        'WORD',
        'Bitwise AND of two 16-bit words.',
        'AND bit a bit de dos palabras de 16 bits.',
        'VAR\n    Result : WORD;\nEND_VAR\n\nResult := AND_WORD(16#FF0F, 16#0FF0);',
        'Result=3840',
    ),
    OR_WORD: fn(
        'bitwise',
        [
            ['IN1', 'WORD'],
            ['IN2', 'WORD'],
        ],
        'WORD',
        'Bitwise OR of two 16-bit words.',
        'OR bit a bit de dos palabras de 16 bits.',
        'VAR\n    Result : WORD;\nEND_VAR\n\nResult := OR_WORD(16#F000, 16#000F);',
        'Result=61455',
    ),
    XOR_WORD: fn(
        'bitwise',
        [
            ['IN1', 'WORD'],
            ['IN2', 'WORD'],
        ],
        'WORD',
        'Bitwise exclusive OR of two 16-bit words.',
        'OR exclusivo bit a bit de dos palabras de 16 bits.',
        'VAR\n    Result : WORD;\nEND_VAR\n\nResult := XOR_WORD(16#FF00, 16#0FF0);',
        'Result=61680',
    ),
    NOT_WORD: fn(
        'bitwise',
        [['IN', 'WORD']],
        'WORD',
        'Bitwise complement of a 16-bit word.',
        'Complemento bit a bit de una palabra de 16 bits.',
        'VAR\n    Result : WORD;\nEND_VAR\n\nResult := NOT_WORD(16#00FF);',
        'Result=65280',
    ),
    AND_DWORD: fn(
        'bitwise',
        [
            ['IN1', 'DWORD'],
            ['IN2', 'DWORD'],
        ],
        'DWORD',
        'Bitwise AND of two 32-bit words.',
        'AND bit a bit de dos palabras de 32 bits.',
        'VAR\n    Result : DWORD;\nEND_VAR\n\nResult := AND_DWORD(16#FFFF0000, 16#0FF00FF0);',
        'Result=267386880',
    ),
    OR_DWORD: fn(
        'bitwise',
        [
            ['IN1', 'DWORD'],
            ['IN2', 'DWORD'],
        ],
        'DWORD',
        'Bitwise OR of two 32-bit words.',
        'OR bit a bit de dos palabras de 32 bits.',
        'VAR\n    Result : DWORD;\nEND_VAR\n\nResult := OR_DWORD(16#00FF0000, 16#000000FF);',
        'Result=16711935',
    ),
    XOR_DWORD: fn(
        'bitwise',
        [
            ['IN1', 'DWORD'],
            ['IN2', 'DWORD'],
        ],
        'DWORD',
        'Bitwise exclusive OR of two 32-bit words.',
        'OR exclusivo bit a bit de dos palabras de 32 bits.',
        'VAR\n    Result : DWORD;\nEND_VAR\n\nResult := XOR_DWORD(16#0000FFFF, 16#00FF00FF);',
        'Result=16776960',
    ),
    NOT_DWORD: fn(
        'bitwise',
        [['IN', 'DWORD']],
        'DWORD',
        'Bitwise complement of a 32-bit word.',
        'Complemento bit a bit de una palabra de 32 bits.',
        'VAR\n    Result : DWORD;\nEND_VAR\n\nResult := NOT_DWORD(16#0000FFFF);',
        'Result=4294901760',
    ),
    ABS: fn(
        'arithmetic',
        [['IN', 'ANY_NUM']],
        'ANY_NUM',
        'Returns the absolute value of an integer or of a real.',
        'Devuelve el valor absoluto de un entero o de un real.',
        'VAR\n    Result : INT;\nEND_VAR\n\nResult := ABS(-5);',
        'Result=5',
    ),
    ABSF: fn(
        'arithmetic',
        [['IN', 'REAL']],
        'REAL',
        'Returns the absolute value of a REAL.',
        'Devuelve el valor absoluto de un REAL.',
        'VAR\n    Result : REAL;\nEND_VAR\n\nResult := ABSF(-2.5);',
        'Result=2.5',
    ),
    NEG: fn(
        'arithmetic',
        [['IN', 'ANY_NUM']],
        'ANY_NUM',
        'Returns the negation of an integer, -IN.',
        'Devuelve la negación de un entero, -IN.',
        'VAR\n    Result : INT;\nEND_VAR\n\nResult := NEG(5);',
        'Result=-5',
    ),
    NEGF: fn(
        'arithmetic',
        [['IN', 'REAL']],
        'REAL',
        'Returns the negation of a REAL, -IN.',
        'Devuelve la negación de un REAL, -IN.',
        'VAR\n    Result : REAL;\nEND_VAR\n\nResult := NEGF(2.5);',
        'Result=-2.5',
    ),
    MOD: fn(
        'arithmetic',
        [
            ['IN1', 'ANY_INT'],
            ['IN2', 'ANY_INT'],
        ],
        'ANY_INT',
        'The remainder of IN1 divided by IN2. It is registered as a function, but ST reads MOD as an operator: write `IN1 MOD IN2`; the ' +
            'call form `MOD(IN1, IN2)` does not parse.',
        'El resto de dividir IN1 entre IN2. Está registrada como función, pero ST lee MOD como operador: se escribe `IN1 MOD IN2`; la ' +
            'forma de llamada `MOD(IN1, IN2)` no se analiza.',
        'VAR\n    Result : INT;\nEND_VAR\n\nResult := 17 MOD 5;',
        'Result=2',
    ),
    SQRT: fn(
        'arithmetic',
        [['IN', 'REAL']],
        'REAL',
        'Returns the square root of a REAL; 0.0 for an input of 0.0 or below.',
        'Devuelve la raíz cuadrada de un REAL; 0.0 para una entrada de 0.0 o menor.',
        'VAR\n    Result : REAL;\nEND_VAR\n\nResult := SQRT(16.0);',
        'Result=4',
    ),
    EXPT: fn(
        'arithmetic',
        [
            ['BASE', 'REAL'],
            ['EXP', 'REAL'],
        ],
        'REAL',
        'Returns BASE raised to EXP, as the operator `**` does.',
        'Devuelve BASE elevada a EXP, igual que el operador `**`.',
        'VAR\n    Result : REAL;\nEND_VAR\n\nResult := EXPT(2.0, 10.0);',
        'Result=1024',
    ),
    TRUNC: fn(
        'rounding',
        [['IN', 'REAL']],
        'REAL',
        'Removes the fractional part of a REAL, toward zero, and keeps it a REAL.',
        'Quita la parte fraccionaria de un REAL, hacia cero, y lo mantiene REAL.',
        'VAR\n    Result : REAL;\nEND_VAR\n\nResult := TRUNC(2.7);',
        'Result=2',
    ),
    ROUND: fn(
        'rounding',
        [['IN', 'REAL']],
        'REAL',
        'Rounds a REAL to the nearest whole number, an exact half away from zero, and keeps it a REAL.',
        'Redondea un REAL al entero más cercano, una mitad exacta se aleja de cero, y lo mantiene REAL.',
        'VAR\n    Result : REAL;\nEND_VAR\n\nResult := ROUND(2.5);',
        'Result=3',
    ),
    SIN: fn(
        'trigonometry',
        [['IN', 'REAL']],
        'REAL',
        'Sine of an angle in radians.',
        'Seno de un ángulo en radianes.',
        'VAR\n    Result : INT;\nEND_VAR\n\n(* sine of a quarter turn, in thousandths *)\nResult := REAL_TO_INT(SIN(1.5707964) * 1000.0);',
        'Result=1000',
    ),
    COS: fn(
        'trigonometry',
        [['IN', 'REAL']],
        'REAL',
        'Cosine of an angle in radians.',
        'Coseno de un ángulo en radianes.',
        'VAR\n    Result : REAL;\nEND_VAR\n\nResult := COS(0.0);',
        'Result=1',
    ),
    TAN: fn(
        'trigonometry',
        [['IN', 'REAL']],
        'REAL',
        'Tangent of an angle in radians.',
        'Tangente de un ángulo en radianes.',
        'VAR\n    Result : REAL;\nEND_VAR\n\nResult := TAN(0.0);',
        'Result=0',
    ),
    ASIN: fn(
        'trigonometry',
        [['IN', 'REAL']],
        'REAL',
        'Arc sine, in radians, of a value from -1.0 to 1.0.',
        'Arco seno, en radianes, de un valor de -1.0 a 1.0.',
        'VAR\n    Result : INT;\nEND_VAR\n\n(* a quarter turn, in thousandths of a radian *)\nResult := REAL_TO_INT(ASIN(1.0) * 1000.0);',
        'Result=1571',
    ),
    ACOS: fn(
        'trigonometry',
        [['IN', 'REAL']],
        'REAL',
        'Arc cosine, in radians, of a value from -1.0 to 1.0.',
        'Arco coseno, en radianes, de un valor de -1.0 a 1.0.',
        'VAR\n    Result : REAL;\nEND_VAR\n\nResult := ACOS(1.0);',
        'Result=0',
    ),
    ATAN: fn(
        'trigonometry',
        [['IN', 'REAL']],
        'REAL',
        'Arc tangent, in radians, of any REAL.',
        'Arco tangente, en radianes, de cualquier REAL.',
        'VAR\n    Result : INT;\nEND_VAR\n\n(* an eighth of a turn, in thousandths of a radian *)\nResult := REAL_TO_INT(ATAN(1.0) * ' +
            '1000.0);',
        'Result=785',
    ),
    ATAN2: fn(
        'trigonometry',
        [
            ['Y', 'REAL'],
            ['X', 'REAL'],
        ],
        'REAL',
        'Angle in radians of the point (X, Y) from the positive X axis, in the quadrant of the signs of X and Y.',
        'Ángulo en radianes del punto (X, Y) desde el eje X positivo, en el cuadrante de los signos de X e Y.',
        'VAR\n    Result : INT;\nEND_VAR\n\nResult := REAL_TO_INT(ATAN2(1.0, 1.0) * 1000.0);',
        'Result=785',
    ),
    LN: fn(
        'logarithm',
        [['IN', 'REAL']],
        'REAL',
        'Natural logarithm of a REAL.',
        'Logaritmo natural de un REAL.',
        'VAR\n    Result : REAL;\nEND_VAR\n\nResult := LN(1.0);',
        'Result=0',
    ),
    LOG: fn(
        'logarithm',
        [['IN', 'REAL']],
        'REAL',
        'Logarithm to base 10 of a REAL.',
        'Logaritmo en base 10 de un REAL.',
        'VAR\n    Result : INT;\nEND_VAR\n\nResult := REAL_TO_INT(LOG(1000.0));',
        'Result=3',
    ),
    EXP: fn(
        'logarithm',
        [['IN', 'REAL']],
        'REAL',
        'The number e raised to IN.',
        'El número e elevado a IN.',
        'VAR\n    Result : REAL;\nEND_VAR\n\nResult := EXP(0.0);',
        'Result=1',
    ),
    NORM_X: fn(
        'scaling',
        [
            ['MIN', 'REAL'],
            ['X', 'REAL'],
            ['MAX', 'REAL'],
        ],
        'REAL',
        'Maps X from the range MIN to MAX onto 0.0 to 1.0; 0.0 when the range is empty.',
        'Lleva X del rango MIN a MAX al rango 0.0 a 1.0; 0.0 cuando el rango es vacío.',
        'VAR\n    Result : REAL;\nEND_VAR\n\nResult := NORM_X(0.0, 25.0, 100.0);',
        'Result=0.25',
    ),
    SCALE_X: fn(
        'scaling',
        [
            ['MIN', 'REAL'],
            ['X', 'REAL'],
            ['MAX', 'REAL'],
        ],
        'REAL',
        'Maps X from 0.0 to 1.0 onto the range MIN to MAX: MIN + X * (MAX - MIN).',
        'Lleva X del rango 0.0 a 1.0 al rango MIN a MAX: MIN + X * (MAX - MIN).',
        'VAR\n    Result : REAL;\nEND_VAR\n\nResult := SCALE_X(0.0, 0.5, 200.0);',
        'Result=100',
    ),
    UPTIME: fn(
        'system',
        [],
        'DINT',
        'Milliseconds since the runtime started.',
        'Milisegundos desde que arrancó el runtime.',
        'VAR\n    Up : DINT;\n    Running : BOOL;\nEND_VAR\n\nUp := UPTIME();\nRunning := Up >= 100;',
        'Running=TRUE',
        { scans: 30 },
    ),
    CYCLE_TIME: fn(
        'system',
        [],
        'DINT',
        'Microseconds that the previous scan of the task took.',
        'Microsegundos que tomó el scan anterior de la tarea.',
        'VAR\n    Last : DINT;\n    Valid : BOOL;\nEND_VAR\n\nLast := CYCLE_TIME();\nValid := Last >= 0;',
        'Valid=TRUE',
        { scans: 3 },
    ),
    WATCHDOG_RESET: fn(
        'system',
        [],
        'VOID',
        'A compatibility stub: it does nothing and is not a safety control.',
        'Un resto de compatibilidad: no hace nada y no es un control de seguridad.',
        'VAR\n    Count : INT;\nEND_VAR\n\nWATCHDOG_RESET();\nCount := Count + 1;',
        'Count=1',
    ),
    LEN: fn(
        'strings',
        [['S', 'STRING']],
        'INT',
        'Number of characters of a string. The result is an INT: stored in a REAL or an LREAL it converts, as an INT variable does.',
        'Cantidad de caracteres de una cadena. El resultado es un INT: guardado en un REAL o un LREAL se convierte, igual que una ' +
            'variable INT.',
        "VAR\n    Result : INT;\nEND_VAR\n\nResult := LEN('HELLO');",
        'Result=5',
    ),
    CONCAT: fn(
        'strings',
        [
            ['S1', 'STRING'],
            ['S2', 'STRING'],
        ],
        'STRING',
        'Joins S2 to the end of S1. It takes exactly two STRING arguments: any other type, or any other number of arguments, is a ' +
            'build error that names the argument or the count. To join three strings nest the calls, CONCAT(CONCAT(A, B), C).',
        'Une S2 al final de S1. Toma exactamente dos argumentos STRING: cualquier otro tipo, o cualquier otra cantidad de argumentos, ' +
            'es un error de compilación que nombra el argumento o la cantidad. Para unir tres cadenas se anidan las llamadas, ' +
            'CONCAT(CONCAT(A, B), C).',
        "VAR\n    Text : STRING;\n    Same : BOOL;\nEND_VAR\n\nText := CONCAT('AB', 'CD');\nSame := EQ_STRING(Text, 'ABCD');",
        'Same=TRUE',
    ),
    LEFT: fn(
        'strings',
        [
            ['S', 'STRING'],
            ['N', 'INT'],
        ],
        'STRING',
        'The N leftmost characters of S.',
        'Los N caracteres de más a la izquierda de S.',
        "VAR\n    Text : STRING;\n    Same : BOOL;\nEND_VAR\n\nText := LEFT('HELLO', 2);\nSame := EQ_STRING(Text, 'HE');",
        'Same=TRUE',
    ),
    RIGHT: fn(
        'strings',
        [
            ['S', 'STRING'],
            ['N', 'INT'],
        ],
        'STRING',
        'The N rightmost characters of S.',
        'Los N caracteres de más a la derecha de S.',
        "VAR\n    Text : STRING;\n    Same : BOOL;\nEND_VAR\n\nText := RIGHT('HELLO', 2);\nSame := EQ_STRING(Text, 'LO');",
        'Same=TRUE',
    ),
    MID: fn(
        'strings',
        [
            ['S', 'STRING'],
            ['POS', 'INT'],
            ['N', 'INT'],
        ],
        'STRING',
        'N characters of S from the 1-based position POS. The position comes before the count, which is the reverse of IEC 61131-3.',
        'N caracteres de S desde la posición POS, base 1. La posición va antes de la cantidad, al revés que en IEC 61131-3.',
        "VAR\n    Text : STRING;\n    Same : BOOL;\nEND_VAR\n\nText := MID('HELLO', 2, 3);\nSame := EQ_STRING(Text, 'ELL');",
        'Same=TRUE',
    ),
    FIND: fn(
        'strings',
        [
            ['S1', 'STRING'],
            ['S2', 'STRING'],
        ],
        'INT',
        'The 1-based position of the first S2 inside S1, or 0 when it is not there. The result is an INT, as for LEN.',
        'La posición, base 1, de la primera aparición de S2 dentro de S1, o 0 si no está. El resultado es un INT, como en LEN.',
        "VAR\n    Result : INT;\nEND_VAR\n\nResult := FIND('HELLO', 'L');",
        'Result=3',
    ),
    INSERT: fn(
        'strings',
        [
            ['S1', 'STRING'],
            ['S2', 'STRING'],
            ['POS', 'INT'],
        ],
        'STRING',
        'A new string with S2 inserted into S1 after the POS-th character; S1 does not change.',
        'Una cadena nueva con S2 insertada en S1 después del carácter POS; S1 no cambia.',
        "VAR\n    Text : STRING;\n    Same : BOOL;\nEND_VAR\n\nText := INSERT('AB', 'X', 1);\nSame := EQ_STRING(Text, 'AXB');",
        'Same=TRUE',
    ),
    DELETE: fn(
        'strings',
        [
            ['S', 'STRING'],
            ['POS', 'INT'],
            ['N', 'INT'],
        ],
        'STRING',
        'S without N characters from the 1-based position POS. The position comes before the count, which is the reverse of IEC 61131-3.',
        'S sin N caracteres desde la posición POS, base 1. La posición va antes de la cantidad, al revés que en IEC 61131-3.',
        "VAR\n    Text : STRING;\n    Same : BOOL;\nEND_VAR\n\nText := DELETE('HELLO', 2, 2);\nSame := EQ_STRING(Text, 'HLO');",
        'Same=TRUE',
    ),
    REPLACE: fn(
        'strings',
        [
            ['S1', 'STRING'],
            ['S2', 'STRING'],
            ['POS', 'INT'],
            ['N', 'INT'],
        ],
        'STRING',
        'S1 with N characters from the 1-based position POS replaced by S2. The position comes before the count, which is the reverse of ' +
            'IEC 61131-3.',
        'S1 con N caracteres desde la posición POS, base 1, reemplazados por S2. La posición va antes de la cantidad, al revés que en ' +
            'IEC 61131-3.',
        "VAR\n    Text : STRING;\n    Same : BOOL;\nEND_VAR\n\nText := REPLACE('HELLO', 'AB', 2, 3);\nSame := EQ_STRING(Text, 'HABO');",
        'Same=TRUE',
    ),
    STRCMP: fn(
        'strings',
        [
            ['S1', 'STRING'],
            ['S2', 'STRING'],
        ],
        'INT',
        'Compares two strings: -1 when S1 is before S2, 0 when they are equal, 1 when S1 is after S2. It is how two strings are ' +
            'ordered: the operators <, >, <= and >= are not defined on STRING, so write STRCMP(S1, S2) < 0. The result is an INT, as for ' +
            'LEN.',
        'Compara dos cadenas: -1 cuando S1 va antes que S2, 0 cuando son iguales, 1 cuando S1 va después de S2. Así se ordenan dos ' +
            'cadenas: los operadores <, >, <= y >= no están definidos sobre STRING, por eso se escribe STRCMP(S1, S2) < 0. El resultado ' +
            'es un INT, como en LEN.',
        "VAR\n    Result : INT;\nEND_VAR\n\nResult := STRCMP('A', 'B');",
        'Result=-1',
    ),
    COPY: fn(
        'strings',
        [
            ['SRC', 'STRING'],
            ['DST', 'STRING'],
        ],
        'STRING',
        'Copies SRC into DST and returns DST.',
        'Copia SRC en DST y devuelve DST.',
        "VAR\n    Text : STRING;\n    Same : BOOL;\nEND_VAR\n\nCOPY('HI', Text);\nSame := EQ_STRING(Text, 'HI');",
        'Same=TRUE',
    ),
    CLEAR: fn(
        'strings',
        [['S', 'STRING']],
        'STRING',
        'Makes S the empty string and returns it.',
        'Deja S como la cadena vacía y la devuelve.',
        "VAR\n    Text : STRING := 'HELLO';\n    Result : INT;\nEND_VAR\n\nCLEAR(Text);\nResult := LEN(Text);",
        'Result=0',
    ),
    EQ_STRING: fn(
        'strings',
        [
            ['S1', 'STRING'],
            ['S2', 'STRING'],
        ],
        'BOOL',
        'TRUE when the two strings are equal.',
        'TRUE cuando las dos cadenas son iguales.',
        "VAR\n    Result : BOOL;\nEND_VAR\n\nResult := EQ_STRING('A', 'A');",
        'Result=TRUE',
    ),
    NE_STRING: fn(
        'strings',
        [
            ['S1', 'STRING'],
            ['S2', 'STRING'],
        ],
        'BOOL',
        'TRUE when the two strings differ.',
        'TRUE cuando las dos cadenas difieren.',
        "VAR\n    Result : BOOL;\nEND_VAR\n\nResult := NE_STRING('A', 'B');",
        'Result=TRUE',
    ),
};

// ============================================================================
// Function blocks
// ============================================================================

const pin = (name: string, type: string, en: string, es: string, initial?: string): PinDoc => ({
    name,
    type,
    en,
    es,
    ...(initial ? { initial } : {}),
});

const block = (
    category: string,
    pins: PinDoc[],
    en: string,
    es: string,
    source: string,
    expect: string,
    more: Partial<Pick<Example, 'scans' | 'scanMs'>> = {},
): BlockDoc => ({
    category,
    pins,
    en,
    es,
    example: {
        source: source.trim(),
        expect,
        ...(more.scans ? { scans: more.scans } : {}),
        ...(more.scanMs ? { scanMs: more.scanMs } : {}),
    },
});

const TIMER_PINS = (inEn: string, inEs: string, qEn: string, qEs: string, etEn: string, etEs: string): PinDoc[] => [
    pin('IN', 'BOOL', inEn, inEs),
    pin('PT', 'TIME', 'Preset time.', 'Tiempo preseleccionado.'),
    pin('Q', 'BOOL', qEn, qEs),
    pin('ET', 'TIME', etEn, etEs),
];

/** The eight-byte handshake that every communication block starts with. */
const STATUS_CODES_EN =
    'Status code of the last request: 0 OK, 1 busy, 2 timeout, 3 no handler, 4 not connected, 5 queue full, 6 invalid address, 7 string ' +
    'overflow, 8 protocol error, 9 authentication failed, 10 service not available in this runtime.';
const STATUS_CODES_ES =
    'Código de estado de la última solicitud: 0 correcto, 1 ocupado, 2 tiempo agotado, 3 sin manejador, 4 sin conexión, 5 cola llena, 6 ' +
    'dirección inválida, 7 desborde de cadena, 8 error de protocolo, 9 autenticación fallida, 10 servicio no disponible en este runtime.';

/** The handshake of a block that makes one request for each rising EN (zplc_comm_dispatch.h). */
const HANDSHAKE: PinDoc[] = [
    pin(
        'EN',
        'BOOL',
        'A rising edge starts one request. While EN stays TRUE the result is held and nothing is repeated; EN FALSE clears DONE and ERROR.',
        'Un flanco ascendente inicia una solicitud. Mientras EN sigue en TRUE el resultado se mantiene y nada se repite; EN en FALSE ' +
            'borra DONE y ERROR.',
    ),
    pin(
        'BUSY',
        'BOOL',
        'TRUE from the rising edge until the request has finished; a request in flight completes even if EN falls.',
        'TRUE desde el flanco ascendente hasta que la solicitud termina; una solicitud en curso se completa aunque EN baje.',
    ),
    pin(
        'DONE',
        'BOOL',
        'TRUE when the request has finished without error; held while EN stays TRUE.',
        'TRUE cuando la solicitud terminó sin error; se mantiene mientras EN sigue en TRUE.',
    ),
    pin(
        'ERROR',
        'BOOL',
        'TRUE when the request failed; STATUS says why; held while EN stays TRUE.',
        'TRUE cuando la solicitud falló; STATUS dice por qué; se mantiene mientras EN sigue en TRUE.',
    ),
    pin('STATUS', 'DINT', STATUS_CODES_EN, STATUS_CODES_ES),
];

/** The handshake of a block that reports a state on every scan: the session or a subscription. */
const SERVICE_HANDSHAKE = (busyEn: string, busyEs: string, doneEn: string, doneEs: string): PinDoc[] => [
    pin(
        'EN',
        'BOOL',
        'Enable: the block reports its state on every scan while it is TRUE; FALSE clears BUSY, DONE and ERROR.',
        'Habilitación: el bloque informa su estado en cada ciclo mientras es TRUE; FALSE borra BUSY, DONE y ERROR.',
    ),
    pin('BUSY', 'BOOL', busyEn, busyEs),
    pin('DONE', 'BOOL', doneEn, doneEs),
    pin(
        'ERROR',
        'BOOL',
        'TRUE while the state cannot be reached (the session is down, or the service is not available); STATUS says why.',
        'TRUE mientras no se puede alcanzar el estado (la sesión está caída o el servicio no está disponible); STATUS dice por qué.',
    ),
    pin('STATUS', 'DINT', STATUS_CODES_EN, STATUS_CODES_ES),
];
const MODBUS_PINS = (value: PinDoc): PinDoc[] => [
    ...HANDSHAKE,
    pin('PROTO', 'USINT', 'Transport: 0 for RTU, 1 for TCP.', 'Transporte: 0 para RTU, 1 para TCP.'),
    pin('SLAVE_ID', 'UINT', 'Modbus unit identifier of the server.', 'Identificador de unidad Modbus del servidor.'),
    pin('ADDR', 'UINT', 'First address to read or write.', 'Primera dirección a leer o escribir.'),
    pin('COUNT', 'UINT', 'Number of items requested.', 'Cantidad de elementos solicitados.'),
    value,
    pin('HOST', 'STRING', 'Host name or address of the server, for TCP.', 'Nombre o dirección del servidor, para TCP.'),
    pin('PORT', 'UINT', 'TCP port of the server.', 'Puerto TCP del servidor.'),
];

const NO_PEER = (name: string, call: string): string =>
    `VAR\n    Link : ${name};\n    Failed : BOOL;\n    Code : DINT;\nEND_VAR\n\n${call}\nFailed := Link.ERROR;\nCode := Link.STATUS;`;

export const BLOCK_DOCS: Record<string, BlockDoc> = {
    TON: block(
        'timers',
        TIMER_PINS(
            'Input: the delay runs while it is TRUE.',
            'Entrada: el retardo corre mientras es TRUE.',
            'TRUE once IN has been TRUE for PT.',
            'TRUE cuando IN estuvo en TRUE durante PT.',
            'Time elapsed since IN rose; it stops at PT and is 0 while IN is FALSE.',
            'Tiempo transcurrido desde que IN subió; se detiene en PT y vale 0 mientras IN es FALSE.',
        ),
        'On-delay timer: Q goes TRUE after IN has stayed TRUE for PT, and goes FALSE as soon as IN does.',
        'Temporizador con retardo a la conexión: Q pasa a TRUE después de que IN permanece en TRUE durante PT, y pasa a FALSE en cuanto ' +
            'IN lo hace.',
        'VAR\n    Delay : TON;\n    Done : BOOL;\n    Elapsed : UDINT;\nEND_VAR\n\nDelay(IN := TRUE, PT := T#100ms);\nDone := ' +
            'Delay.Q;\nElapsed := TIME_TO_UDINT(Delay.ET);',
        'Done=TRUE Elapsed=100',
        { scans: 15 },
    ),
    TOF: block(
        'timers',
        TIMER_PINS(
            'Input: Q follows it up at once and holds PT after it falls.',
            'Entrada: Q la sigue al subir y se mantiene PT después de que baja.',
            'TRUE while IN is TRUE and for PT after IN falls.',
            'TRUE mientras IN es TRUE y durante PT después de que IN baja.',
            'Time elapsed since IN fell; it stops at PT and is 0 while IN is TRUE.',
            'Tiempo transcurrido desde que IN bajó; se detiene en PT y vale 0 mientras IN es TRUE.',
        ),
        'Off-delay timer: Q goes TRUE with IN and goes FALSE PT after IN has fallen.',
        'Temporizador con retardo a la desconexión: Q pasa a TRUE con IN y pasa a FALSE PT después de que IN bajó.',
        'VAR\n    Delay : TOF;\n    Scan : INT;\n    Hold : BOOL;\nEND_VAR\n\nScan := Scan + 1;\nDelay(IN := Scan < 3, PT := ' +
            'T#100ms);\nHold := Delay.Q;',
        'Hold=TRUE',
        { scans: 8 },
    ),
    TP: block(
        'timers',
        TIMER_PINS(
            'Input: a rising edge starts the pulse.',
            'Entrada: un flanco ascendente inicia el pulso.',
            'TRUE for exactly PT after a rising edge of IN.',
            'TRUE durante exactamente PT después de un flanco ascendente de IN.',
            'Time elapsed since the pulse started; it stops at PT.',
            'Tiempo transcurrido desde que inició el pulso; se detiene en PT.',
        ),
        'Pulse timer: a rising edge of IN gives a pulse of exactly PT that IN cannot retrigger or cut short.',
        'Temporizador de pulso: un flanco ascendente de IN da un pulso de exactamente PT que IN no puede redisparar ni acortar.',
        'VAR\n    Shot : TP;\n    Out : BOOL;\nEND_VAR\n\nShot(IN := TRUE, PT := T#100ms);\nOut := Shot.Q;',
        'Out=FALSE',
        { scans: 20 },
    ),
    CTU: block(
        'counters',
        [
            pin('CU', 'BOOL', 'Count-up input: a rising edge adds 1.', 'Entrada de conteo ascendente: un flanco ascendente suma 1.'),
            pin('R', 'BOOL', 'Reset: while TRUE, CV is 0 and nothing is counted.', 'Reinicio: mientras es TRUE, CV vale 0 y no se cuenta.'),
            pin('PV', 'INT', 'Preset value.', 'Valor preseleccionado.'),
            pin('Q', 'BOOL', 'TRUE when CV is PV or more.', 'TRUE cuando CV es PV o más.'),
            pin('CV', 'INT', 'Current value; it stops at 32767.', 'Valor actual; se detiene en 32767.'),
        ],
        'Up counter: counts the rising edges of CU.',
        'Contador ascendente: cuenta los flancos ascendentes de CU.',
        'VAR\n    Counter : CTU;\n    Scan : INT;\n    Pulse : BOOL;\n    Count : INT;\n    Reached : BOOL;\nEND_VAR\n\nScan := Scan + ' +
            '1;\nPulse := (Scan MOD 2) = 0;\nCounter(CU := Pulse, R := FALSE, PV := 3);\nCount := Counter.CV;\nReached := Counter.Q;',
        'Count=3 Reached=TRUE',
        { scans: 6 },
    ),
    CTD: block(
        'counters',
        [
            pin(
                'CD',
                'BOOL',
                'Count-down input: a rising edge subtracts 1.',
                'Entrada de conteo descendente: un flanco ascendente resta 1.',
            ),
            pin('LD', 'BOOL', 'Load: while TRUE, CV is PV and nothing is counted.', 'Carga: mientras es TRUE, CV vale PV y no se cuenta.'),
            pin('PV', 'INT', 'Preset value.', 'Valor preseleccionado.'),
            pin('Q', 'BOOL', 'TRUE when CV is 0 or less.', 'TRUE cuando CV es 0 o menos.'),
            pin('CV', 'INT', 'Current value; it stops at -32768.', 'Valor actual; se detiene en -32768.'),
        ],
        'Down counter: counts the rising edges of CD down from the preset loaded by LD.',
        'Contador descendente: cuenta hacia abajo los flancos ascendentes de CD desde el valor cargado por LD.',
        'VAR\n    Counter : CTD;\n    Scan : INT;\n    Pulse : BOOL;\n    Count : INT;\n    Empty : BOOL;\nEND_VAR\n\nScan := Scan + ' +
            '1;\nPulse := (Scan MOD 2) = 0;\nCounter(CD := Pulse, LD := Scan = 1, PV := 3);\nCount := Counter.CV;\nEmpty := Counter.Q;',
        'Count=0 Empty=TRUE',
        { scans: 7 },
    ),
    CTUD: block(
        'counters',
        [
            pin('CU', 'BOOL', 'Count-up input: a rising edge adds 1.', 'Entrada de conteo ascendente: un flanco ascendente suma 1.'),
            pin(
                'CD',
                'BOOL',
                'Count-down input: a rising edge subtracts 1.',
                'Entrada de conteo descendente: un flanco ascendente resta 1.',
            ),
            pin('R', 'BOOL', 'Reset: while TRUE, CV is 0; it wins over LD.', 'Reinicio: mientras es TRUE, CV vale 0; gana sobre LD.'),
            pin('LD', 'BOOL', 'Load: while TRUE and R is FALSE, CV is PV.', 'Carga: mientras es TRUE y R es FALSE, CV vale PV.'),
            pin('PV', 'INT', 'Preset value.', 'Valor preseleccionado.'),
            pin('QU', 'BOOL', 'TRUE when CV is PV or more.', 'TRUE cuando CV es PV o más.'),
            pin('QD', 'BOOL', 'TRUE when CV is 0 or less.', 'TRUE cuando CV es 0 o menos.'),
            pin('CV', 'INT', 'Current value; it stops at 32767 and at -32768.', 'Valor actual; se detiene en 32767 y en -32768.'),
        ],
        'Up and down counter: adds on the rising edges of CU and subtracts on those of CD.',
        'Contador ascendente y descendente: suma en los flancos ascendentes de CU y resta en los de CD.',
        'VAR\n    Counter : CTUD;\n    Scan : INT;\n    Up : BOOL;\n    Count : INT;\n    High : BOOL;\nEND_VAR\n\nScan := Scan + 1;\nUp ' +
            ':= (Scan MOD 2) = 0;\nCounter(CU := Up, CD := FALSE, R := FALSE, LD := FALSE, PV := 2);\nCount := Counter.CV;\nHigh := ' +
            'Counter.QU;',
        'Count=3 High=TRUE',
        { scans: 6 },
    ),
    R_TRIG: block(
        'bistables',
        [
            pin('CLK', 'BOOL', 'Signal to watch.', 'Señal a vigilar.'),
            pin(
                'Q',
                'BOOL',
                'TRUE for one call when CLK goes from FALSE to TRUE.',
                'TRUE durante una llamada cuando CLK pasa de FALSE a TRUE.',
            ),
        ],
        'Rising-edge detector.',
        'Detector de flanco ascendente.',
        'VAR\n    Edge : R_TRIG;\n    Scan : INT;\n    Seen : INT;\nEND_VAR\n\nScan := Scan + 1;\nEdge(CLK := Scan >= 3);\nIF Edge.Q ' +
            'THEN\n    Seen := Seen + 1;\nEND_IF;',
        'Seen=1',
        { scans: 8 },
    ),
    F_TRIG: block(
        'bistables',
        [
            pin('CLK', 'BOOL', 'Signal to watch.', 'Señal a vigilar.'),
            pin(
                'Q',
                'BOOL',
                'TRUE for one call when CLK goes from TRUE to FALSE.',
                'TRUE durante una llamada cuando CLK pasa de TRUE a FALSE.',
            ),
        ],
        'Falling-edge detector.',
        'Detector de flanco descendente.',
        'VAR\n    Edge : F_TRIG;\n    Scan : INT;\n    Seen : INT;\nEND_VAR\n\nScan := Scan + 1;\nEdge(CLK := Scan < 3);\nIF Edge.Q ' +
            'THEN\n    Seen := Seen + 1;\nEND_IF;',
        'Seen=1',
        { scans: 8 },
    ),
    RS: block(
        'bistables',
        [
            pin('S', 'BOOL', 'Set.', 'Activación.'),
            pin('R1', 'BOOL', 'Reset, dominant.', 'Desactivación, dominante.'),
            pin('Q1', 'BOOL', 'The stored value.', 'El valor almacenado.'),
        ],
        'Bistable with a dominant reset: when S and R1 are both TRUE, Q1 is FALSE.',
        'Biestable con desactivación dominante: cuando S y R1 son TRUE, Q1 es FALSE.',
        'VAR\n    Latch : RS;\n    Out : BOOL;\nEND_VAR\n\nLatch(S := TRUE, R1 := TRUE);\nOut := Latch.Q1;',
        'Out=FALSE',
    ),
    SR: block(
        'bistables',
        [
            pin('S1', 'BOOL', 'Set, dominant.', 'Activación, dominante.'),
            pin('R', 'BOOL', 'Reset.', 'Desactivación.'),
            pin('Q1', 'BOOL', 'The stored value.', 'El valor almacenado.'),
        ],
        'Bistable with a dominant set: when S1 and R are both TRUE, Q1 is TRUE.',
        'Biestable con activación dominante: cuando S1 y R son TRUE, Q1 es TRUE.',
        'VAR\n    Latch : SR;\n    Out : BOOL;\nEND_VAR\n\nLatch(S1 := TRUE, R := TRUE);\nOut := Latch.Q1;',
        'Out=TRUE',
    ),
    BLINK: block(
        'generators',
        [
            pin(
                'ENABLE',
                'BOOL',
                'While TRUE the output blinks; when it falls, Q is FALSE at once.',
                'Mientras es TRUE la salida parpadea; cuando baja, Q es FALSE de inmediato.',
            ),
            pin('T_ON', 'TIME', 'Duration of the TRUE phase.', 'Duración de la fase en TRUE.'),
            pin('T_OFF', 'TIME', 'Duration of the FALSE phase.', 'Duración de la fase en FALSE.'),
            pin('Q', 'BOOL', 'The blinking output; it starts with the TRUE phase.', 'La salida intermitente; empieza con la fase en TRUE.'),
        ],
        'Asymmetric pulse train: Q is TRUE for T_ON and FALSE for T_OFF, over and over, while ENABLE is TRUE.',
        'Tren de pulsos asimétrico: Q es TRUE durante T_ON y FALSE durante T_OFF, una y otra vez, mientras ENABLE es TRUE.',
        'VAR\n    Flasher : BLINK;\n    Out : BOOL;\nEND_VAR\n\nFlasher(ENABLE := TRUE, T_ON := T#100ms, T_OFF := T#100ms);\nOut := ' +
            'Flasher.Q;',
        'Out=FALSE',
        { scans: 13 },
    ),
    PWM: block(
        'generators',
        [
            pin('ENABLE', 'BOOL', 'While TRUE the output is modulated.', 'Mientras es TRUE la salida se modula.'),
            pin('PERIOD', 'TIME', 'Length of one cycle.', 'Duración de un ciclo.'),
            pin('DUTY', 'REAL', 'Fraction of the cycle that Q is TRUE, 0.0 to 1.0.', 'Fracción del ciclo en que Q es TRUE, de 0.0 a 1.0.'),
            pin(
                'Q',
                'BOOL',
                'The modulated output; TRUE at the start of each cycle.',
                'La salida modulada; TRUE al comienzo de cada ciclo.',
            ),
        ],
        'Pulse-width modulation: Q is TRUE for PERIOD * DUTY at the start of every PERIOD.',
        'Modulación por ancho de pulso: Q es TRUE durante PERIOD * DUTY al comienzo de cada PERIOD.',
        'VAR\n    Modulator : PWM;\n    Out : BOOL;\nEND_VAR\n\nModulator(ENABLE := TRUE, PERIOD := T#1000ms, DUTY := 0.5);\nOut := ' +
            'Modulator.Q;',
        'Out=FALSE',
        { scans: 70 },
    ),
    PULSE: block(
        'generators',
        [
            pin(
                'TRIG',
                'BOOL',
                'A rising edge starts the pulse; a trigger during the pulse is ignored.',
                'Un flanco ascendente inicia el pulso; un disparo durante el pulso se ignora.',
            ),
            pin('PT', 'TIME', 'Duration of the pulse.', 'Duración del pulso.'),
            pin('Q', 'BOOL', 'TRUE while the pulse runs.', 'TRUE mientras el pulso está en curso.'),
        ],
        'Single pulse: one pulse of PT for each rising edge of TRIG.',
        'Pulso único: un pulso de PT por cada flanco ascendente de TRIG.',
        'VAR\n    Shot : PULSE;\n    Out : BOOL;\nEND_VAR\n\nShot(TRIG := TRUE, PT := T#100ms);\nOut := Shot.Q;',
        'Out=TRUE',
        { scans: 3 },
    ),
    HYSTERESIS: block(
        'process',
        [
            pin('IN', 'REAL', 'The measured value.', 'El valor medido.'),
            pin('HIGH', 'REAL', 'Q goes TRUE when IN rises above this.', 'Q pasa a TRUE cuando IN sube por encima de este valor.'),
            pin('LOW', 'REAL', 'Q goes FALSE when IN falls below this.', 'Q pasa a FALSE cuando IN baja por debajo de este valor.'),
            pin('Q', 'BOOL', 'The switched output.', 'La salida conmutada.'),
        ],
        'Hysteresis comparator: Q goes TRUE above HIGH and FALSE below LOW, and keeps its value in between.',
        'Comparador con histéresis: Q pasa a TRUE sobre HIGH y a FALSE bajo LOW, y conserva su valor entre ambos.',
        'VAR\n    Switch : HYSTERESIS;\n    Out : BOOL;\nEND_VAR\n\nSwitch(IN := 80.0, HIGH := 75.0, LOW := 65.0);\nOut := Switch.Q;',
        'Out=TRUE',
    ),
    DEADBAND: block(
        'process',
        [
            pin('IN', 'REAL', 'The input value.', 'El valor de entrada.'),
            pin('WIDTH', 'REAL', 'Half-width of the band around the last output.', 'Semiancho de la banda alrededor de la última salida.'),
            pin(
                'OUT',
                'REAL',
                'The output: it follows IN only when IN leaves the band.',
                'La salida: sigue a IN solo cuando IN sale de la banda.',
            ),
        ],
        'Deadband: ignores changes of IN smaller than WIDTH.',
        'Banda muerta: ignora los cambios de IN menores que WIDTH.',
        'VAR\n    Filter : DEADBAND;\n    Result : REAL;\nEND_VAR\n\nFilter(IN := 10.0, WIDTH := 1.0);\nResult := Filter.OUT;',
        'Result=10',
    ),
    LAG_FILTER: block(
        'process',
        [
            pin('IN', 'REAL', 'The input value.', 'El valor de entrada.'),
            pin(
                'GAIN',
                'REAL',
                'Fraction of the difference taken on each call, 0.0 to 1.0.',
                'Fracción de la diferencia que se toma en cada llamada, de 0.0 a 1.0.',
            ),
            pin('OUT', 'REAL', 'The filtered value.', 'El valor filtrado.'),
        ],
        'First-order lag filter: OUT := OUT + GAIN * (IN - OUT) on every call.',
        'Filtro de primer orden: OUT := OUT + GAIN * (IN - OUT) en cada llamada.',
        'VAR\n    Filter : LAG_FILTER;\n    Result : REAL;\nEND_VAR\n\nFilter(IN := 100.0, GAIN := 0.5);\nResult := Filter.OUT;',
        'Result=50',
    ),
    RAMP_REAL: block(
        'process',
        [
            pin('IN', 'REAL', 'The target value.', 'El valor objetivo.'),
            pin('RATE', 'REAL', 'Largest change of OUT per call.', 'Mayor cambio de OUT por llamada.'),
            pin('OUT', 'REAL', 'The ramped value.', 'El valor con rampa.'),
        ],
        'Rate limiter: OUT moves toward IN by at most RATE on every call.',
        'Limitador de pendiente: OUT se mueve hacia IN como máximo RATE en cada llamada.',
        'VAR\n    Ramp : RAMP_REAL;\n    Result : REAL;\nEND_VAR\n\nRamp(IN := 10.0, RATE := 2.0);\nResult := Ramp.OUT;',
        'Result=2',
    ),
    INTEGRAL: block(
        'process',
        [
            pin('IN', 'REAL', 'The rate to integrate.', 'La tasa a integrar.'),
            pin('DT', 'REAL', 'Time step of a call, in seconds.', 'Paso de tiempo de una llamada, en segundos.'),
            pin('RESET', 'BOOL', 'While TRUE, OUT is 0.', 'Mientras es TRUE, OUT vale 0.'),
            pin('OUT', 'REAL', 'The accumulated value.', 'El valor acumulado.'),
        ],
        'Discrete integrator: OUT := OUT + IN * DT on every call.',
        'Integrador discreto: OUT := OUT + IN * DT en cada llamada.',
        'VAR\n    Integrator : INTEGRAL;\n    Result : REAL;\nEND_VAR\n\nIntegrator(IN := 2.0, DT := 0.5, RESET := FALSE);\nResult := ' +
            'Integrator.OUT;',
        'Result=1',
    ),
    DERIVATIVE: block(
        'process',
        [
            pin('IN', 'REAL', 'The input value.', 'El valor de entrada.'),
            pin(
                'DT',
                'REAL',
                'Time step of a call, in seconds; with 0 the output is 0.',
                'Paso de tiempo de una llamada, en segundos; con 0 la salida es 0.',
            ),
            pin('OUT', 'REAL', 'The rate of change per second.', 'La tasa de cambio por segundo.'),
        ],
        'Discrete differentiator: OUT := (IN - previous IN) / DT.',
        'Derivador discreto: OUT := (IN - IN anterior) / DT.',
        'VAR\n    Slope : DERIVATIVE;\n    Scan : INT;\n    Value : REAL;\n    Result : REAL;\nEND_VAR\n\nScan := Scan + 1;\nValue := ' +
            'INT_TO_REAL(Scan) * 4.0;\nSlope(IN := Value, DT := 2.0);\nResult := Slope.OUT;',
        'Result=2',
        { scans: 3 },
    ),
    PID_Compact: block(
        'process',
        [
            pin('SP', 'REAL', 'Setpoint.', 'Valor de consigna.'),
            pin('PV', 'REAL', 'Process variable.', 'Variable de proceso.'),
            pin('KP', 'REAL', 'Proportional gain.', 'Ganancia proporcional.'),
            pin('KI', 'REAL', 'Integral gain.', 'Ganancia integral.'),
            pin('KD', 'REAL', 'Derivative gain.', 'Ganancia derivativa.'),
            pin(
                'DT',
                'REAL',
                'Sample time of a call, in seconds; with 0 there is no derivative term.',
                'Tiempo de muestreo de una llamada, en segundos; con 0 no hay término derivativo.',
            ),
            pin('OUT_MIN', 'REAL', 'Lower limit of OUT.', 'Límite inferior de OUT.'),
            pin('OUT_MAX', 'REAL', 'Upper limit of OUT.', 'Límite superior de OUT.'),
            pin('OUT', 'REAL', 'The controller output.', 'La salida del controlador.'),
        ],
        'PID controller: OUT is KP * error + KI * integral of error + KD * change of error per second, limited to OUT_MIN and OUT_MAX. ' +
            "It is ZPLC's own block, not an equivalent of the Siemens instruction with the same name: its inputs are other ones, it does " +
            'not ' +
            'tune itself and it has no anti-windup, so the integral goes on growing while the output is at a limit.',
        'Controlador PID: OUT es KP * error + KI * integral del error + KD * variación del error por segundo, limitada a OUT_MIN y ' +
            'OUT_MAX. Es un bloque propio de ZPLC, no equivale a la instrucción del mismo nombre de Siemens: tiene otras entradas, ' +
            'no se sintoniza solo y no tiene anti-windup, así que la integral sigue creciendo mientras la salida está en un límite.',
        'VAR\n    Loop : PID_Compact;\n    Result : REAL;\nEND_VAR\n\nLoop(SP := 100.0, PV := 90.0, KP := 2.0, KI := 0.0, KD := 0.0, DT ' +
            ':= 0.1, OUT_MIN := 0.0, OUT_MAX := 100.0);\nResult := Loop.OUT;',
        'Result=20',
    ),
    FIFO: block(
        'buffers',
        [
            pin('PUSH', 'BOOL', 'A rising edge stores DATA_IN.', 'Un flanco ascendente almacena DATA_IN.'),
            pin(
                'POP',
                'BOOL',
                'A rising edge removes the oldest value into DATA_OUT.',
                'Un flanco ascendente retira el valor más antiguo hacia DATA_OUT.',
            ),
            pin('RST', 'BOOL', 'Empties the buffer.', 'Vacía la memoria intermedia.'),
            pin('DATA_IN', 'DINT', 'The value to store.', 'El valor a almacenar.'),
            pin(
                'SIZE',
                'DINT',
                'Capacity, 1 to 8; a value outside that range is read as 8.',
                'Capacidad, de 1 a 8; un valor fuera de ese rango se lee como 8.',
                '0, read as 8',
            ),
            pin('EMPTY', 'BOOL', 'TRUE when the buffer holds no value.', 'TRUE cuando la memoria intermedia no tiene valores.'),
            pin('FULL', 'BOOL', 'TRUE when the buffer holds SIZE values.', 'TRUE cuando la memoria intermedia tiene SIZE valores.'),
            pin('DATA_OUT', 'DINT', 'The last value removed.', 'El último valor retirado.'),
            pin('COUNT', 'DINT', 'Number of values stored.', 'Cantidad de valores almacenados.'),
        ],
        'First in, first out buffer of up to eight DINT values.',
        'Memoria intermedia primero en entrar, primero en salir, de hasta ocho valores DINT.',
        'VAR\n    Queue : FIFO;\n    Scan : INT;\n    First : DINT;\n    Items : DINT;\nEND_VAR\n\nScan := Scan + 1;\nQueue(PUSH := ' +
            '(Scan = 1) OR (Scan = 3), POP := Scan = 5, DATA_IN := Scan * 10);\nFirst := Queue.DATA_OUT;\nItems := Queue.COUNT;',
        'First=10 Items=1',
        { scans: 6 },
    ),
    LIFO: block(
        'buffers',
        [
            pin('PUSH', 'BOOL', 'A rising edge stores DATA_IN.', 'Un flanco ascendente almacena DATA_IN.'),
            pin(
                'POP',
                'BOOL',
                'A rising edge removes the newest value into DATA_OUT.',
                'Un flanco ascendente retira el valor más reciente hacia DATA_OUT.',
            ),
            pin('RST', 'BOOL', 'Empties the buffer.', 'Vacía la memoria intermedia.'),
            pin('DATA_IN', 'DINT', 'The value to store.', 'El valor a almacenar.'),
            pin(
                'SIZE',
                'DINT',
                'Capacity, 1 to 8; a value outside that range is read as 8.',
                'Capacidad, de 1 a 8; un valor fuera de ese rango se lee como 8.',
                '0, read as 8',
            ),
            pin('EMPTY', 'BOOL', 'TRUE when the buffer holds no value.', 'TRUE cuando la memoria intermedia no tiene valores.'),
            pin('FULL', 'BOOL', 'TRUE when the buffer holds SIZE values.', 'TRUE cuando la memoria intermedia tiene SIZE valores.'),
            pin('DATA_OUT', 'DINT', 'The last value removed.', 'El último valor retirado.'),
            pin('COUNT', 'DINT', 'Number of values stored.', 'Cantidad de valores almacenados.'),
        ],
        'Last in, first out buffer (a stack) of up to eight DINT values.',
        'Memoria intermedia último en entrar, primero en salir (una pila), de hasta ocho valores DINT.',
        'VAR\n    Stack : LIFO;\n    Scan : INT;\n    Top : DINT;\n    Items : DINT;\nEND_VAR\n\nScan := Scan + 1;\nStack(PUSH := (Scan ' +
            '= 1) OR (Scan = 3), POP := Scan = 5, DATA_IN := Scan * 10);\nTop := Stack.DATA_OUT;\nItems := Stack.COUNT;',
        'Top=30 Items=1',
        { scans: 6 },
    ),
    MB_READ_HREG: block(
        'modbus',
        MODBUS_PINS(pin('VALUE', 'UINT', 'The first register read.', 'El primer registro leído.')),
        'Reads holding registers from a Modbus server.',
        'Lee registros de retención de un servidor Modbus.',
        NO_PEER('MB_READ_HREG', "Link(EN := TRUE, PROTO := 1, SLAVE_ID := 1, ADDR := 0, COUNT := 1, HOST := '127.0.0.1', PORT := 502);"),
        'Failed=TRUE Code=3',
        { scans: 3 },
    ),
    MB_WRITE_HREG: block(
        'modbus',
        MODBUS_PINS(pin('VALUE', 'UINT', 'The first register to write.', 'El primer registro a escribir.')),
        'Writes holding registers of a Modbus server.',
        'Escribe registros de retención de un servidor Modbus.',
        NO_PEER(
            'MB_WRITE_HREG',
            "Link(EN := TRUE, PROTO := 1, SLAVE_ID := 1, ADDR := 0, COUNT := 1, VALUE := 100, HOST := '127.0.0.1', PORT := 502);",
        ),
        'Failed=TRUE Code=3',
        { scans: 3 },
    ),
    MB_READ_COIL: block(
        'modbus',
        MODBUS_PINS(pin('VALUE', 'BOOL', 'The first coil read.', 'La primera bobina leída.')),
        'Reads coils from a Modbus server.',
        'Lee bobinas de un servidor Modbus.',
        NO_PEER('MB_READ_COIL', "Link(EN := TRUE, PROTO := 1, SLAVE_ID := 1, ADDR := 0, COUNT := 1, HOST := '127.0.0.1', PORT := 502);"),
        'Failed=TRUE Code=3',
        { scans: 3 },
    ),
    MB_WRITE_COIL: block(
        'modbus',
        MODBUS_PINS(pin('VALUE', 'BOOL', 'The first coil to write.', 'La primera bobina a escribir.')),
        'Writes coils of a Modbus server.',
        'Escribe bobinas de un servidor Modbus.',
        NO_PEER(
            'MB_WRITE_COIL',
            "Link(EN := TRUE, PROTO := 1, SLAVE_ID := 1, ADDR := 0, COUNT := 1, VALUE := TRUE, HOST := '127.0.0.1', PORT := 502);",
        ),
        'Failed=TRUE Code=3',
        { scans: 3 },
    ),
    MQTT_CONNECT: block(
        'mqtt',
        [
            ...SERVICE_HANDSHAKE(
                'TRUE while the first connection attempt is in progress.',
                'TRUE mientras el primer intento de conexión está en curso.',
                'TRUE while the broker session is up.',
                'TRUE mientras la sesión con el broker está activa.',
            ),
            pin(
                'PROFILE',
                'USINT',
                'Connection profile selector. The session is the one that the device configuration defines; this pin does not change it.',
                'Selector del perfil de conexión. La sesión es la que define la configuración del dispositivo; este pin no la cambia.',
            ),
            pin('CONNECTED', 'BOOL', 'TRUE while the broker session is open.', 'TRUE mientras la sesión con el broker está abierta.'),
        ],
        'Reports the state of the MQTT session that the device configuration opens; it does not open the session itself.',
        'Informa el estado de la sesión MQTT que abre la configuración del dispositivo; no abre la sesión por sí mismo.',
        NO_PEER('MQTT_CONNECT', 'Link(EN := TRUE, PROFILE := 0);'),
        'Failed=TRUE Code=3',
        { scans: 3 },
    ),
    MQTT_PUBLISH: block(
        'mqtt',
        [
            ...HANDSHAKE,
            pin('QOS', 'USINT', 'Quality of service: 0, 1 or 2.', 'Calidad de servicio: 0, 1 o 2.'),
            pin('RETAIN', 'BOOL', 'Ask the broker to retain the message.', 'Pide al broker que retenga el mensaje.'),
            pin('TOPIC', 'STRING', 'Topic to publish to.', 'Tema donde se publica.'),
            pin('PAYLOAD', 'STRING', 'Message to publish.', 'Mensaje a publicar.'),
        ],
        'Publishes one message to a topic.',
        'Publica un mensaje en un tema.',
        NO_PEER('MQTT_PUBLISH', "Link(EN := TRUE, QOS := 0, RETAIN := FALSE, TOPIC := 'plant/a', PAYLOAD := '1');"),
        'Failed=TRUE Code=3',
        { scans: 3 },
    ),
    MQTT_SUBSCRIBE: block(
        'mqtt',
        [
            ...SERVICE_HANDSHAKE(
                'TRUE until the broker has acknowledged the subscription.',
                'TRUE hasta que el broker confirmó la suscripción.',
                'TRUE while the subscription holds.',
                'TRUE mientras la suscripción se mantiene.',
            ),
            pin('QOS', 'USINT', 'Quality of service: 0, 1 or 2.', 'Calidad de servicio: 0, 1 o 2.'),
            pin(
                'VALID',
                'BOOL',
                'TRUE for one scan when a message arrived since the last scan; PAYLOAD holds it.',
                'TRUE durante un ciclo cuando llegó un mensaje desde el ciclo anterior; PAYLOAD lo contiene.',
            ),
            pin('TOPIC', 'STRING', 'Topic to subscribe to.', 'Tema al que se suscribe.'),
            pin('PAYLOAD', 'STRING', 'The last message received.', 'El último mensaje recibido.'),
        ],
        'Subscribes to a topic and delivers its messages.',
        'Se suscribe a un tema y entrega sus mensajes.',
        NO_PEER('MQTT_SUBSCRIBE', "Link(EN := TRUE, QOS := 0, TOPIC := 'plant/cmd');"),
        'Failed=TRUE Code=3',
        { scans: 3 },
    ),
    AZURE_C2D_RECV: block(
        'cloud',
        [
            ...SERVICE_HANDSHAKE(
                'TRUE while the session with the hub is being established.',
                'TRUE mientras se establece la sesión con el hub.',
                'TRUE while the session is up and cloud-to-device messages can arrive.',
                'TRUE mientras la sesión está activa y pueden llegar mensajes de la nube al dispositivo.',
            ),
            pin('PAYLOAD', 'STRING', 'The cloud-to-device message received.', 'El mensaje de la nube al dispositivo recibido.'),
            pin(
                'VALID',
                'BOOL',
                'TRUE for one scan when a message arrived since the last scan; PAYLOAD holds it.',
                'TRUE durante un ciclo cuando llegó un mensaje desde el ciclo anterior; PAYLOAD lo contiene.',
            ),
        ],
        'Receives a cloud-to-device message of Azure IoT Hub.',
        'Recibe un mensaje de la nube al dispositivo de Azure IoT Hub.',
        NO_PEER('AZURE_C2D_RECV', 'Link(EN := TRUE);'),
        'Failed=TRUE Code=3',
        { scans: 3 },
    ),
    AZURE_DPS_PROV: block(
        'cloud',
        [
            ...HANDSHAKE,
            pin(
                'DEVICE_ID',
                'STRING',
                'Registration identifier of the device; when it is not empty it is the one used for this request.',
                'Identificador de registro del dispositivo; cuando no está vacío es el que se usa en esta solicitud.',
            ),
            pin('ASSIGNED_HUB', 'STRING', 'The hub that the service assigned.', 'El hub que asignó el servicio.'),
        ],
        'Registers the device with the Azure Device Provisioning Service.',
        'Registra el dispositivo en el servicio de aprovisionamiento de dispositivos de Azure.',
        NO_PEER('AZURE_DPS_PROV', "Link(EN := TRUE, DEVICE_ID := 'device-1');"),
        'Failed=TRUE Code=3',
        { scans: 3 },
    ),
    AZURE_EG_PUB: block(
        'cloud',
        [
            ...HANDSHAKE,
            pin('TOPIC', 'STRING', 'Event Grid topic to publish to.', 'Tema de Event Grid donde se publica.'),
            pin('EVENT_TYPE', 'STRING', 'Type of the event.', 'Tipo del evento.'),
            pin('PAYLOAD', 'STRING', 'Body of the event.', 'Cuerpo del evento.'),
        ],
        'Publishes an event to an Azure Event Grid topic.',
        'Publica un evento en un tema de Azure Event Grid.',
        NO_PEER('AZURE_EG_PUB', "Link(EN := TRUE, TOPIC := 'plant', EVENT_TYPE := 'alarm', PAYLOAD := '1');"),
        'Failed=TRUE Code=3',
        { scans: 3 },
    ),
    AWS_FLEET_PROV: block(
        'cloud',
        [
            ...HANDSHAKE,
            pin(
                'TEMPLATE_NAME',
                'STRING',
                'Name of the fleet provisioning template; when it is not empty it is the one used for this request.',
                'Nombre de la plantilla de aprovisionamiento de flota; cuando no está vacío es el que se usa en esta solicitud.',
            ),
            pin('THING_NAME', 'STRING', 'The name of the thing that the service created.', 'El nombre del objeto que creó el servicio.'),
        ],
        'Provisions the device through AWS IoT fleet provisioning.',
        'Aprovisiona el dispositivo mediante el aprovisionamiento de flota de AWS IoT.',
        NO_PEER('AWS_FLEET_PROV', "Link(EN := TRUE, TEMPLATE_NAME := 'plant');"),
        'Failed=TRUE Code=3',
        { scans: 3 },
    ),
    SPB_REBIRTH: block(
        'cloud',
        [...HANDSHAKE],
        'Asks the Sparkplug B session to publish its birth certificates again.',
        'Pide a la sesión Sparkplug B que publique de nuevo sus certificados de nacimiento.',
        NO_PEER('SPB_REBIRTH', 'Link(EN := TRUE);'),
        'Failed=TRUE Code=3',
        { scans: 3 },
    ),
};
