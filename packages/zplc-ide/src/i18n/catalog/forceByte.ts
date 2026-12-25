/** A force holds the whole byte of a BOOL (`%I0.1`), so it holds the other variables of that byte too: what is said before, during and after. */
export const forceByteEn = {
  'forceByte.simulation': 'The simulation holds {name} at {value} until you release the force, whatever the program does.',
  'forceByte.alsoHeld.one':
    'A force holds a whole byte, so {names} keeps its present value too: until you release the force, neither the program nor its input changes it.',
  'forceByte.alsoHeld.other':
    'A force holds a whole byte, so {names} keep their present values too: until you release the force, neither the program nor their inputs change them.',
  'forceByte.held': 'Held',
  'forceByte.heldHint':
    'Not forced, but the force on {names} holds the whole byte. This value does not change until you release that force. To change it, force this variable too.',
  'forceByte.stillHeld':
    '{name} keeps its value for now, because the force on {names} holds the whole byte. It is free when you release that force too.',
  'forceByte.alsoFreed.one': '{names}, held in the same byte, can change at once too.',
  'forceByte.alsoFreed.other': '{names}, held in the same byte, can change at once too.',
  'forceByte.announceStillHeld': '{path} is no longer forced, but the force on {names} still holds its value',
  'forceByte.unreadable': 'ZPLC could not read the byte of this variable, so it sent nothing. Try again.',
  'forceByte.inTheWay': 'ZPLC sent nothing: the force on {names} holds this byte. Release that force first.',
} as const;

export const forceByteEs: Record<keyof typeof forceByteEn, string> = {
  'forceByte.simulation': 'La simulación mantiene {name} en {value} hasta que se libere el forzado, sin importar lo que haga el programa.',
  'forceByte.alsoHeld.one':
    'Un forzado mantiene un byte completo, así que {names} también conserva su valor actual: hasta que se libere el forzado, no lo cambian ni el programa ni su entrada.',
  'forceByte.alsoHeld.other':
    'Un forzado mantiene un byte completo, así que {names} también conservan sus valores actuales: hasta que se libere el forzado, no los cambian ni el programa ni sus entradas.',
  'forceByte.held': 'Retenido',
  'forceByte.heldHint':
    'No está forzado, pero el forzado de {names} mantiene el byte completo. Este valor no cambia hasta que se libere ese forzado. Para cambiarlo, fuerce también esta variable.',
  'forceByte.stillHeld':
    '{name} conserva su valor por ahora, porque el forzado de {names} mantiene el byte completo. Queda libre cuando se libere también ese forzado.',
  'forceByte.alsoFreed.one': '{names}, retenido en el mismo byte, también puede cambiar de inmediato.',
  'forceByte.alsoFreed.other': '{names}, retenidos en el mismo byte, también pueden cambiar de inmediato.',
  'forceByte.announceStillHeld': '{path} ya no está forzado, pero el forzado de {names} todavía mantiene su valor',
  'forceByte.unreadable': 'ZPLC no pudo leer el byte de esta variable, así que no envió nada. Inténtelo de nuevo.',
  'forceByte.inTheWay': 'ZPLC no envió nada: el forzado de {names} mantiene este byte. Libere primero ese forzado.',
};
