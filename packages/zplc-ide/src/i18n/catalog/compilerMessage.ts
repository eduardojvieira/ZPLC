/**
 * Messages of the compiler that the application shows in Spanish. The English text is the exact text of the compiler, with
 * its values as markers: src/langsvc/compilerMessageText.ts recognises a message by it, so the two change together
 * (compilerMessageText.test.ts). Keys `compiler.*`.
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
  'compiler.generatedPosition': '(posición en el texto estructurado generado)',
};
