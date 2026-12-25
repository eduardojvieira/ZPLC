/**
 * Messages of the compiler that the application shows in Spanish. The English text is the exact text of the compiler, with
 * its values as markers: src/langsvc/compilerMessageText.ts recognises a message by it, so the two change together
 * (compilerMessageText.test.ts). The first text that fits is taken, so one that begins like a longer one comes after it.
 * An ellipsis stands for words that the Spanish leaves out. Keys `compiler.*`; those of `compiler.at.*` say where, before a
 * message. A message with no text here is shown over the Spanish sentence of its code (`ERROR_CODE_TABLE`).
 */
export const compilerMessageEn = {
  'compiler.dateArithmetic':
    'Type mismatch: the operator {operator} does not take a DATE. For the days between two dates write (UDINT_TO_DINT(d) - ' +
    'UDINT_TO_DINT(e)) / 86400 (up to 68 years apart); for the next day: SEL(TRUE, d, UDINT_TO_DINT(d) + 86400). ' +
    'In LD or FBD, place a block written ' +
    'in Structured Text that does it. For a date with its time use DATE_AND_TIME (DT): the difference of two is a TIME, right up ' +
    'to 49 days',
  'compiler.dateMixedOperator':
    'Type mismatch: the operator {operator} cannot mix a DATE with a {type}: a DATE counts seconds and a {type} counts ' +
    'milliseconds. Give it DATE values only, or, for a date with its time, DATE_AND_TIME (DT) values only: the difference of two ' +
    'is a TIME, right up to 49 days',
  'compiler.dateMixedFunction':
    'Type mismatch: {name} cannot mix a DATE with a {type}: a DATE counts seconds and a {type} counts milliseconds. Give it DATE ' +
    'values only, or, for a date with its time, DATE_AND_TIME (DT) values only: the difference of two is a TIME, right up to 49 days',
  'compiler.noConversion':
    'Type mismatch: a value of type {from} cannot be used where {to} is expected. IEC 61131-3 converts implicitly only to a wider ' +
    'type of the same kind; no function converts {from} to {to}: declare both with the same type',
  'compiler.shiftReal':
    '{name} does not take a value of type {type} as IN: it moves the bits of an integer or a bit string. To multiply or divide by ' +
    'a power of two use * or /, or convert it first, for example with {type}_TO_DINT',
  'compiler.shiftBool':
    '{name} does not take a value of type {type} as IN: it moves the bits of an integer or a bit string. Give it an integer or a ' +
    'bit string, or convert it first, for example with {type}_TO_WORD',
  'compiler.shiftText':
    '{name} does not take a value of type {type} as IN: it moves the bits of an integer or a bit string. Give it an integer or a ' +
    'bit string',
  'compiler.shiftCountConvert':
    'the count N of {name} must be an integer and this is a value of type {type}: give an integer, or convert it first, for ' +
    'example with {type}_TO_INT',
  'compiler.shiftCount': 'the count N of {name} must be an integer and this is a value of type {type}: give an integer',
  'compiler.functionOutput':
    "The {section} '{variable}' of FUNCTION {owner} is never connected to the caller: no call of a function can bind or read it " +
    'yet. Return the value as the result of the function, or use a FUNCTION_BLOCK',
  'compiler.expectedElsif':
    "Expected END_IF for the IF of line {line}, got '{found}'. ELSE IF opens a second IF with its own END_IF: write ELSIF to continue the first one",
  'compiler.splitWord': "Write {word} as one word, not '{found}'",
  'compiler.expectedCloser': "Expected {wanted} for the {word} of line {line}, got '{found}'",
  'compiler.expectedAssign': "Expected := after assignment target, got '{found}'",
  'compiler.expectedValue': "Expected expression, got '{found}'",
  'compiler.expectedStatement': "Expected statement, got '{found}'",
  'compiler.expectedType': "Expected type name, got '{found}'",
  'compiler.expectedUnit': "Expected VAR_GLOBAL, FUNCTION, FUNCTION_BLOCK, PROGRAM, TYPE or INTERFACE, got '{found}'",
  'compiler.il.operand': "Expected operand, got '{found}'",
  'compiler.il.operator': "Expected an IL operator, got '{found}'",
  'compiler.expectedAfter': "Expected {wanted} after …, got '{found}'",
  'compiler.expectedName': "Expected … name, got '{found}'",
  'compiler.expected': "Expected {wanted}, got '{found}'",
  'compiler.unexpectedCharacter': "Unexpected character: '{character}'",
  'compiler.openComment': 'Unterminated comment: the comment opened by {open} is never closed with {close}',
  'compiler.openText': 'Unterminated string literal (newline in string)',
  'compiler.il.openText': 'Unterminated string literal',
  'compiler.openWideText': 'Unterminated wstring literal (newline in string)',
  'compiler.openWideTextAtEnd': 'Unterminated wstring literal',
  'compiler.timeEmpty': 'Invalid time literal: write a number and a unit after #, as in T#500ms',
  'compiler.timeUnit': 'Invalid time literal: {value} (it has no unit: write {ms} or {s})',
  'compiler.timeOrder': 'Invalid time literal: {value} (each unit at most once, in descending order from days to nanoseconds)',
  'compiler.timeFraction': 'Invalid time literal: {value} (only the last component may have a fraction)',
  'compiler.invalidTime': 'Invalid time literal: {value}',
  'compiler.timeWhole': 'Time literal {value} is not a whole number of milliseconds: TIME has a resolution of 1 ms',
  'compiler.timeNegative': 'Time literal {value} is negative: TIME is an unsigned millisecond count, 0 to … ms',
  'compiler.timeRange': 'Time literal {value} is out of range: TIME holds 0 to … ms',
  'compiler.unknownIdentifierNear': "Unknown identifier '{name}'. Nearest valid names:",
  'compiler.unknownIdentifier': "Unknown identifier '{name}'",
  'compiler.unknownType': "Unknown type '{type}' in the declaration of '{name}'",
  'compiler.noFunctionNear': "There is no function '{name}'. Nearest valid names:",
  'compiler.noFunction': "There is no function '{name}'",
  'compiler.noCallNear': "There is no function or function block instance '{name}'. Nearest valid names:",
  'compiler.noCall': "There is no function or function block instance '{name}'",
  'compiler.unknownMember': "Unknown member '{member}' on … '{owner}'. Its members:",
  'compiler.callOfBlock':
    "'{name}' is a function block, not a function: declare an instance of it, for example '{example}' in VAR, and call",
  'compiler.declaredTwice': "Symbol '{name}' already defined",
  'compiler.unusedVariable': "The variable '{name}' of {kind} {owner} is declared and never used",
  'compiler.missingParameter': "Function '{name}' is called without its parameter '{parameter}'",
  'compiler.noParameter': "Function '{name}' has no input parameter '{parameter}'",
  'compiler.notParameterOf': "'{parameter}' is not a parameter of {type} (instance '{instance}')",
  'compiler.noProgram': 'No program found in source',
  'compiler.assignConstant': "Cannot assign to constant '{name}'",
  'compiler.convert':
    'Type mismatch: a value of type {from} cannot be used where {to} is expected. IEC 61131-3 converts implicitly only to a wider type of the same kind; convert it explicitly, for example with {conversion}',
  'compiler.convertText':
    'Type mismatch: a value of type {from} cannot be used where {to} is expected. A STRING or WSTRING is text, and IEC 61131-3 converts a text to a number, a BOOL or a time, and back, only through a function',
  'compiler.textLiteral': "Cannot assign a {kind} literal to '{name}' of type {type}",
  'compiler.notText': "Cannot assign … to '{name}' of type {type}: it is not a string",
  'compiler.textMix': "Cannot assign … to '{name}' of type {type}: STRING and WSTRING do not mix",
  'compiler.initialValue': "'{name}' of type {type} cannot be initialised with",
  'compiler.wideCompare': 'A WSTRING cannot be compared yet',
  'compiler.condition': 'Type mismatch: a condition is a BOOL and this is a {type}; compare it, for example',
  'compiler.operatorNumbers': 'Type mismatch: the operator {operator} takes numbers and this is a BOOL',
  'compiler.operatorBits': 'Type mismatch: the operator {operator} takes BOOL or bit strings and this is a {type}',
  'compiler.compareBool': 'Type mismatch: a BOOL cannot be compared with a {type}',
  'compiler.constantRange': 'The constant {constant} does not fit {type} ({low} to {high})',
  'compiler.contactEmpty': "Contact '{id}' '' must reference a declared BOOL variable",
  'compiler.contact': "Contact '{id}' '{variable}' must reference a declared BOOL variable",
  'compiler.contactOutput': "Contact '{id}' '{variable}' must reference a BOOL FB output",
  'compiler.coilEmpty': "Coil '{id}' '' must reference a declared variable",
  'compiler.coilUndeclared': "Coil '{id}' '{variable}' must reference a declared variable",
  'compiler.coilType': "Coil '{id}' '{variable}' must reference a declared BOOL variable",
  'compiler.coilInput': "Coil '{id}' '{variable}' must not write a VAR_INPUT",
  'compiler.blockInstance': "Function block '{id}' instance '{instance}' must be declared as {type}",
  'compiler.blockTime': "Function block '{id}' input '{port}' must be TIME",
  'compiler.blockInput': "Function block '{id}' input '{port}' must be a {type} literal or matching symbol",
  'compiler.boxOutput': "Function '{id}' ({name}) needs an output variable",
  'compiler.operandEmpty': "Function '{id}' ({name}) operand {pin} is empty",
  'compiler.operandUnknown': "Function '{id}' ({name}) operand {pin} '{operand}' is neither a declared variable nor a literal",
  'compiler.coilAndBox': "Multiple writers target '{name}': a coil ({coil}) and a function box ({box})",
  'compiler.writtenTwice': "Multiple writers target '{name}'",
  'compiler.branchEmpty': "Rung '{rung}' branch '{branch}' row {row} must contain an element",
  'compiler.branchWire': "Rung '{rung}' branch '{branch}' must be wired across row {row}",
  'compiler.outsideBranch':
    'Rung \'{rung}\' row {row} element \'{id}\' must be inside a branch; a branch of the rung is {"id": "b1", "startCol": 1, ' +
    '"endCol": 1, "rows": [0, 1]}: the columns it spans, and the row it leaves from followed by its parallel rows',
  'compiler.rungWire': "Rung '{rung}' row 0 must be wired continuously through column {column}",
  'compiler.looseWire': "Rung '{rung}' row {row} has orphaned wiring at column {column}",
  'compiler.fbdUnwired': "FBD block '{id}' ({type}): input '{port}' is not wired",
  'compiler.fbdNoVariable': "FBD block '{id}' ({type}): it has no variable name",
  'compiler.fbdNoInstance': "FBD block '{id}' ({type}): it has no instance name",
  'compiler.fbdNoInputs': "FBD block '{id}' ({type}): it has no inputs",
  'compiler.fbdMixed': "FBD block '{id}' ({type}): its inputs mix BOOL with {other}",
  'compiler.sfcNoCondition': "Transition '{id}' condition must be non-empty",
  'compiler.sfcUnknownStep': "Transition '{id}' references an unknown step '{step}'",
  'compiler.sfcNoAction': "Step '{id}' action '{action}' does not resolve",
  'compiler.sfcActionTime': "Step '{id}' {qualifier} action qualifier needs a time, such as T#2s",
  'compiler.sfcEmptyAction': "Action '{id}' body must be a non-empty string",
  'compiler.sfcStepTwice': "Duplicate step name '{name}' makes .T references ambiguous",
  // what the test engine finds in a test file (TST-009)
  'compiler.il.undeclared': "'{name}' is not declared; declare it in a VAR block of this program",
  'compiler.il.memberType': "the type of '{value}' cannot be determined ({type} has no member '{member}' that the accumulator can hold)",
  'compiler.il.mnemonic': "Unknown mnemonic '{name}'",
  'compiler.il.noLoad': '{operator} reads the accumulator before any LD has loaded it',
  'compiler.il.label': "{operator} jumps to unknown label '{label}'",
  'compiler.il.labelTwice': "label '{label}' is already defined at line {first}",
  'compiler.il.boolNeeded': '{operator} needs a BOOL accumulator, it holds {type}',
  'compiler.il.store': "{operator} stores a {from} accumulator in '{name}' of type {to}",
  'compiler.il.combine': "{operator} cannot combine a {from} accumulator with '{name}' of type {to}",
  'compiler.il.input': "'{input}' is not an input of {type} '{name}'",
  'compiler.il.closed': '{operator}( is never closed',
  'compiler.il.opened': "')' has no matching opening parenthesis",
  'compiler.il.variable': "{operator} needs a variable, '{value}' is a literal",
  'compiler.il.boolVariable': "{operator} needs a BOOL variable, '{name}' is {type}",
  'compiler.test.signal': 'unknown signal {signal}',
  'compiler.test.align': '{place} must align to tickMs',
  'compiler.test.integer': '{place} must be a non-negative integer',
  'compiler.test.boolean': '{place} must be boolean',
  'compiler.test.bool': '{signal} must be a BOOL {region} signal',
  'compiler.test.keys': '{place} has invalid keys',
  'compiler.test.signalName': '{place} must be a POU.variable signal, or the name of a global',
  'compiler.test.duration': 'durationMs must be positive and align to tickMs',
  'compiler.test.window': '{place} window exceeds durationMs',
  'compiler.at.compilation': "Compilation of '{name}' failed: ",
  'compiler.at.cell': "LD rung '{rung}', cell {cell}: ",
  'compiler.at.block': "FBD block '{id}': ",
  'compiler.at.step': "SFC step '{id}': ",
  'compiler.at.transition': "SFC transition '{id}' condition: ",
  'compiler.at.action': "SFC action '{id}' body: ",
  'compiler.at.conditionInvalid': "Transition '{id}' condition is invalid: ",
  'compiler.at.actionInvalid': "Action '{id}' body is invalid: ",
  'compiler.at.rung': "LD rung '{rung}': ",
  'compiler.at.ilLine': 'IL line {line}: ',
  'compiler.at.ilLexer': 'IL lexer error at {position}: ',
  'compiler.at.ilParser': 'IL parse error at {position}: ',
  'compiler.at.lexer': 'Lexer error at {position}: ',
  'compiler.at.parser': 'Parse error at {position}: ',
  'compiler.generatedPosition': '(position in the generated Structured Text)',
} as const;

export const compilerMessageEs: Record<keyof typeof compilerMessageEn, string> = {
  'compiler.dateArithmetic':
    'El operador {operator} no acepta un DATE. Para los días entre dos fechas escriba (UDINT_TO_DINT(d) - UDINT_TO_DINT(e)) / ' +
    '86400 (hasta 68 años de diferencia); para el día siguiente: SEL(TRUE, d, UDINT_TO_DINT(d) + 86400). En LD o ' +
    'FBD, coloque un bloque escrito en texto ' +
    'estructurado que lo haga. Para una fecha con su hora use DATE_AND_TIME (DT): la diferencia de dos es un TIME, correcta hasta ' +
    '49 días',
  'compiler.dateMixedOperator':
    'El operador {operator} no puede mezclar un DATE con un {type}: un DATE cuenta segundos y un {type} cuenta milisegundos. Use ' +
    'solo valores DATE o, para una fecha con su hora, solo valores DATE_AND_TIME (DT): la diferencia de dos es un TIME, correcta ' +
    'hasta 49 días',
  'compiler.dateMixedFunction':
    '{name} no puede mezclar un DATE con un {type}: un DATE cuenta segundos y un {type} cuenta milisegundos. Use solo valores DATE ' +
    'o, para una fecha con su hora, solo valores DATE_AND_TIME (DT): la diferencia de dos es un TIME, correcta hasta 49 días',
  'compiler.noConversion':
    'No se puede usar un valor de tipo {from} donde se espera {to}. IEC 61131-3 convierte de forma implícita solo a un tipo más ' +
    'ancho de la misma clase, y ninguna función convierte {from} en {to}: declare ambos con el mismo tipo',
  'compiler.shiftReal':
    '{name} no acepta un valor de tipo {type} como IN: mueve los bits de un entero o de una cadena de bits. Para multiplicar o ' +
    'dividir por una potencia de dos use * o /, o conviértalo antes, por ejemplo con {type}_TO_DINT',
  'compiler.shiftBool':
    '{name} no acepta un valor de tipo {type} como IN: mueve los bits de un entero o de una cadena de bits. Use un entero o una ' +
    'cadena de bits, o conviértalo antes, por ejemplo con {type}_TO_WORD',
  'compiler.shiftText':
    '{name} no acepta un valor de tipo {type} como IN: mueve los bits de un entero o de una cadena de bits. Use un entero o una ' +
    'cadena de bits',
  'compiler.shiftCountConvert':
    'la cantidad N de {name} debe ser un entero y este es un valor de tipo {type}: use un entero, o conviértalo antes, por ejemplo ' +
    'con {type}_TO_INT',
  'compiler.shiftCount': 'la cantidad N de {name} debe ser un entero y este es un valor de tipo {type}: use un entero',
  'compiler.functionOutput':
    "El {section} '{variable}' de la FUNCTION {owner} no se conecta con quien la llama: todavía ninguna llamada a una función puede " +
    'enlazarlo ni leerlo. Devuelva el valor como resultado de la función, o use un FUNCTION_BLOCK',
  'compiler.expectedElsif':
    "Falta END_IF, que cierra el IF de la línea {line}, antes de '{found}'. ELSE IF abre un segundo IF con su propio END_IF: escriba ELSIF para seguir el primero",
  'compiler.splitWord': "Escriba {word} como una sola palabra, no '{found}'",
  'compiler.expectedCloser': "Falta {wanted}, que cierra el {word} de la línea {line}, antes de '{found}'",
  'compiler.expectedAssign': "Falta := después del nombre y se encontró '{found}': := da un valor a una variable; = solo compara",
  'compiler.expectedValue': "Falta un valor antes de '{found}': una variable, un número o una expresión",
  'compiler.expectedStatement': "Se esperaba una instrucción, como una asignación o un IF, y se encontró '{found}'",
  'compiler.expectedType': "Falta el tipo de la variable, por ejemplo BOOL o INT, antes de '{found}'",
  'compiler.expectedUnit':
    "El archivo debe seguir con VAR_GLOBAL, FUNCTION, FUNCTION_BLOCK, PROGRAM, TYPE o INTERFACE, y se encontró '{found}'",
  'compiler.il.operand': "Falta el operando antes de '{found}'",
  'compiler.il.operator': "Se esperaba un operador de IL, como LD o ST, y se encontró '{found}'",
  'compiler.expectedAfter': "Falta {wanted} antes de '{found}'",
  'compiler.expectedName':
    "Se esperaba un nombre y se encontró '{found}'. Un nombre empieza con una letra y no es una palabra del lenguaje; si ya terminaron las declaraciones, falta END_VAR",
  'compiler.expected': "Falta {wanted} antes de '{found}'",
  'compiler.unexpectedCharacter': "El carácter '{character}' no es parte del lenguaje",
  'compiler.openComment': 'El comentario que se abre con {open} nunca se cierra con {close}',
  'compiler.openText': 'Falta el apóstrofo que cierra el texto antes del fin de la línea',
  'compiler.il.openText': 'Falta el apóstrofo que cierra el texto antes del fin de la línea',
  'compiler.openWideText': 'Faltan las comillas dobles que cierran el texto antes del fin de la línea',
  'compiler.openWideTextAtEnd': 'Faltan las comillas dobles que cierran el texto antes del final del archivo',
  'compiler.timeEmpty': 'Falta la duración después de #: escriba, por ejemplo, T#500ms o T#2s',
  'compiler.timeUnit': '{value} no tiene unidad: escriba {ms} o {s}',
  'compiler.timeOrder': '{value} no es una duración válida: escriba cada unidad una sola vez, de la mayor a la menor, por ejemplo T#1h30m',
  'compiler.timeFraction': '{value} no es una duración válida: solo la última parte puede tener decimales, por ejemplo T#1m30.5s',
  'compiler.invalidTime': '{value} no es una duración válida: escriba, por ejemplo, T#500ms o T#2s',
  'compiler.timeWhole': '{value} no es una cantidad entera de milisegundos: un TIME avanza de a 1 ms',
  'compiler.timeNegative': '{value} es negativo: un TIME va de 0 a 4294967295 ms',
  'compiler.timeRange': '{value} está fuera de rango: un TIME va de 0 a 4294967295 ms',
  'compiler.unknownIdentifierNear': "El nombre '{name}' no está declarado. Nombres parecidos:",
  'compiler.unknownIdentifier': "El nombre '{name}' no está declarado: declárelo o corrija cómo está escrito",
  'compiler.unknownType': "El tipo '{type}' de la declaración de '{name}' no existe",
  'compiler.noFunctionNear': "No existe la función '{name}'. Nombres parecidos:",
  'compiler.noFunction': "No existe la función '{name}'",
  'compiler.noCallNear': "No existe ninguna función ni instancia de bloque de función '{name}'. Nombres parecidos:",
  'compiler.noCall': "No existe ninguna función ni instancia de bloque de función '{name}'",
  'compiler.unknownMember': "'{owner}' no tiene ningún miembro '{member}'. Tiene:",
  'compiler.callOfBlock':
    "'{name}' es un bloque de función, no una función: declare una instancia, por ejemplo '{example}' en VAR, y llame a",
  'compiler.declaredTwice': "El nombre '{name}' ya está declarado",
  'compiler.unusedVariable': "La variable '{name}' de {kind} {owner} está declarada y nunca se usa",
  'compiler.missingParameter': "La llamada a la función '{name}' no tiene su parámetro '{parameter}'",
  'compiler.noParameter': "La función '{name}' no tiene ningún parámetro de entrada '{parameter}'",
  'compiler.notParameterOf': "'{instance}' ({type}) no tiene ningún parámetro '{parameter}'",
  'compiler.noProgram': 'No hay ningún programa: escriba uno entre PROGRAM y END_PROGRAM',
  'compiler.assignConstant': "No se puede asignar un valor a la constante '{name}'",
  'compiler.convert':
    'No se puede usar un valor de tipo {from} donde se espera {to}. IEC 61131-3 convierte de forma implícita solo a un tipo más ancho de la misma clase: conviértalo de forma explícita, por ejemplo con {conversion}',
  'compiler.convertText':
    'No se puede usar un valor de tipo {from} donde se espera {to}. STRING y WSTRING son texto, e IEC 61131-3 convierte entre un texto y un número, un BOOL o un tiempo solo con una función',
  'compiler.textLiteral':
    "No se puede asignar un texto {kind} a '{name}', que es {type}: un texto STRING va entre apóstrofos y uno WSTRING entre comillas dobles",
  'compiler.notText': "No se puede asignar a '{name}', de tipo {type}, un valor que no es un texto",
  'compiler.textMix': "No se puede asignar a '{name}', de tipo {type}, un texto del otro tipo: STRING y WSTRING no se mezclan",
  'compiler.initialValue': "'{name}', de tipo {type}, no puede tener el valor inicial",
  'compiler.wideCompare': 'Todavía no se puede comparar un WSTRING',
  'compiler.condition': 'Una condición debe ser BOOL y esta es {type}: compárela, por ejemplo',
  'compiler.operatorNumbers': 'El operador {operator} acepta números y este valor es BOOL',
  'compiler.operatorBits': 'El operador {operator} acepta BOOL o cadenas de bits y este valor es {type}',
  'compiler.compareBool': 'No se puede comparar un BOOL con un valor de tipo {type}',
  'compiler.constantRange': 'La constante {constant} no cabe en {type} (de {low} a {high})',
  'compiler.contactEmpty': "El contacto '{id}' no tiene variable: elija una variable BOOL declarada",
  'compiler.contact': "El contacto '{id}' necesita una variable BOOL declarada, y '{variable}' no lo es",
  'compiler.contactOutput': "El contacto '{id}' necesita una salida BOOL de un bloque de función, y '{variable}' no lo es",
  'compiler.coilEmpty': "La bobina '{id}' no tiene variable: elija una variable BOOL declarada",
  'compiler.coilUndeclared': "La bobina '{id}' necesita una variable declarada, y '{variable}' no lo está",
  'compiler.coilType': "La bobina '{id}' necesita una variable BOOL, y '{variable}' es de otro tipo",
  'compiler.coilInput': "La bobina '{id}' no puede escribir '{variable}', que es una entrada (VAR_INPUT)",
  'compiler.blockInstance': "La instancia '{instance}' del bloque de función '{id}' debe estar declarada con el tipo {type}",
  'compiler.blockTime': "La entrada '{port}' del bloque de función '{id}' debe ser una duración, por ejemplo T#500ms",
  'compiler.blockInput': "La entrada '{port}' del bloque de función '{id}' debe ser un valor o una variable de tipo {type}",
  'compiler.boxOutput': "La caja de función '{id}' ({name}) necesita una variable de salida",
  'compiler.operandEmpty': "La entrada {pin} de la caja de función '{id}' ({name}) está vacía",
  'compiler.operandUnknown':
    "La entrada {pin} de la caja de función '{id}' ({name}) tiene '{operand}', que no es una variable declarada ni un valor",
  'compiler.coilAndBox': "Más de un elemento escribe '{name}': una bobina ({coil}) y una caja de función ({box})",
  'compiler.writtenTwice': "Más de un elemento escribe '{name}': deje uno solo",
  'compiler.branchEmpty': "La rama '{branch}' del peldaño '{rung}' necesita un elemento en la fila {row}",
  'compiler.branchWire': "La rama '{branch}' del peldaño '{rung}' debe estar cableada a lo largo de la fila {row}",
  'compiler.outsideBranch':
    'El elemento \'{id}\' de la fila {row} del peldaño \'{rung}\' debe estar dentro de una rama; una rama del peldaño es {"id": "b1", ' +
    '"startCol": 1, "endCol": 1, "rows": [0, 1]}: las columnas que abarca, y la fila de la que sale seguida de sus filas paralelas',
  'compiler.rungWire': "La fila 0 del peldaño '{rung}' debe estar cableada sin cortes hasta la columna {column}",
  'compiler.looseWire': "La fila {row} del peldaño '{rung}' tiene un cable suelto en la columna {column}",
  'compiler.fbdUnwired': "La entrada '{port}' del bloque '{id}' ({type}) no está cableada",
  'compiler.fbdNoVariable': "El bloque '{id}' ({type}) no tiene variable",
  'compiler.fbdNoInstance': "El bloque '{id}' ({type}) no tiene nombre de instancia",
  'compiler.fbdNoInputs': "El bloque '{id}' ({type}) no tiene entradas",
  'compiler.fbdMixed': "Las entradas del bloque '{id}' ({type}) mezclan BOOL con {other}",
  'compiler.sfcNoCondition': "La transición '{id}' no tiene condición",
  'compiler.sfcUnknownStep': "La transición '{id}' nombra el paso '{step}', que no existe",
  'compiler.sfcNoAction': "La acción '{action}' del paso '{id}' no existe",
  'compiler.sfcActionTime': "El calificador {qualifier} de una acción del paso '{id}' necesita un tiempo, por ejemplo T#2s",
  'compiler.sfcEmptyAction': "La acción '{id}' no tiene instrucciones",
  'compiler.sfcStepTwice': "Hay dos pasos con el nombre '{name}': dé a cada paso un nombre distinto",
  'compiler.il.undeclared': "'{name}' no está declarado: declárelo en un bloque VAR de este programa",
  'compiler.il.memberType':
    "no se puede determinar el tipo de '{value}': {type} no tiene ningún miembro '{member}' que quepa en el acumulador",
  'compiler.il.mnemonic': "'{name}' no es un operador de IL",
  'compiler.il.noLoad': '{operator} usa el acumulador antes de que un LD lo cargue',
  'compiler.il.label': "{operator} salta a la etiqueta '{label}', que no existe",
  'compiler.il.labelTwice': "la etiqueta '{label}' ya está en la línea {first}",
  'compiler.il.boolNeeded': '{operator} necesita un acumulador BOOL y este tiene {type}',
  'compiler.il.store': "{operator} guarda un acumulador {from} en '{name}', que es {to}",
  'compiler.il.combine': "{operator} no puede combinar un acumulador {from} con '{name}', que es {to}",
  'compiler.il.input': "'{input}' no es una entrada de '{name}' ({type})",
  'compiler.il.closed': 'el paréntesis de {operator}( nunca se cierra',
  'compiler.il.opened': 'el paréntesis ) no cierra ninguno',
  'compiler.il.variable': "{operator} necesita una variable y '{value}' es un valor",
  'compiler.il.boolVariable': "{operator} necesita una variable BOOL y '{name}' es {type}",
  'compiler.test.signal': 'el programa no tiene la señal {signal}',
  'compiler.test.align': '{place} debe ser múltiplo de tickMs',
  'compiler.test.integer': '{place} debe ser un entero, cero o mayor',
  'compiler.test.boolean': '{place} debe ser true o false',
  'compiler.test.bool': '{signal} debe ser una señal BOOL de {region}',
  'compiler.test.keys': '{place} tiene nombres que una prueba no usa',
  'compiler.test.signalName': '{place} debe ser una señal escrita como Programa.Variable, o el nombre de una global',
  'compiler.test.duration': 'durationMs debe ser mayor que cero y múltiplo de tickMs',
  'compiler.test.window': '{place} termina después de durationMs',
  'compiler.at.compilation': "No se pudo compilar '{name}': ",
  'compiler.at.cell': "Peldaño '{rung}', celda {cell}: ",
  'compiler.at.block': "Bloque '{id}': ",
  'compiler.at.step': "Paso '{id}': ",
  'compiler.at.transition': "Condición de la transición '{id}': ",
  'compiler.at.action': "Instrucciones de la acción '{id}': ",
  'compiler.at.conditionInvalid': "La condición de la transición '{id}' no es válida: ",
  'compiler.at.actionInvalid': "Las instrucciones de la acción '{id}' no son válidas: ",
  'compiler.at.rung': "Peldaño '{rung}': ",
  'compiler.at.ilLine': 'Línea {line}: ',
  'compiler.at.ilLexer': 'Línea y columna {position}: ',
  'compiler.at.ilParser': 'Línea y columna {position}: ',
  'compiler.at.lexer': 'línea y columna {position}: ',
  'compiler.at.parser': 'línea y columna {position}: ',
  'compiler.generatedPosition': '(posición en el texto estructurado generado)',
};
