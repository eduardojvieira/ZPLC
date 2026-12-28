/** A force holds the whole byte of a BOOL (`%I0.1`), so it holds the other variables of that byte too: what is said before, during and after. */
export const forceByteEn = {
  'forceByte.alsoHeldNames': 'Also held: {names}',
  'forceByte.alsoHeld.one':
    'A force holds a whole byte, so {names} keeps its present value too: until you release the force, neither the program nor its input changes it.',
  'forceByte.alsoHeld.other':
    'A force holds a whole byte, so {names} keep their present values too: until you release the force, neither the program nor their inputs change them.',
  'forceByte.held': 'Held',
  'forceByte.heldHint':
    'Not forced, but the force on {names} holds the whole byte. This value does not change until you release that force. To change it, force this variable too.',
  'forceByte.stillHeld':
    '{name} keeps its value for now, because the force on {names} holds the whole byte. It is free when you release that force too.',
  'forceByte.heldPlaceHint':
    'Not forced from here: the board held the whole byte {names} already. This value does not change until you press “{releaseAll}”. To change it, force this variable.',
  'forceByte.stillHeldPlace':
    '{name} keeps its value for now, because the board held the whole byte {names} already. Only “{releaseAll}” frees it.',
  'forceByte.place': 'The board held {names} already, and ZPLC cannot know which variable of it was forced. Only “{releaseAll}” frees it.',
  'forceByte.releasedTitle': 'The force on {name} is released, but its value is still held',
  'forceByte.alsoFreed.one': '{names}, held in the same byte, can change at once too.',
  'forceByte.alsoFreed.other': '{names}, held in the same byte, can change at once too.',
  'forceByte.unreadable': 'ZPLC could not read the byte of this variable, so it sent nothing. Try again.',
  'forceByte.garbled': 'The command did not reach the board whole, so it was not run and nothing changed. Check the cable and try again.',
  'forceByte.inTheWay': 'ZPLC sent nothing: the force on {names} holds this byte. Release that force first.',
  'forceBoard.releasedTitle': 'The board released a force',
  'forceBoard.releasedDetail':
    'The board released the force on {names}. From then on the program drove them. Look at the machine.',
  'forceBoard.notHeldTitle': 'This board does not hold a force from before the connection was lost',
  'forceBoard.notHeldDetail':
    'This board does not hold the force on {names} that was set before the connection was lost. Look at the machine.',
} as const;

export const forceByteEs: Record<keyof typeof forceByteEn, string> = {
  'forceByte.alsoHeldNames': 'También se retienen: {names}',
  'forceByte.alsoHeld.one':
    'Un forzado mantiene un byte completo, así que {names} también conserva su valor actual: hasta que se libere el forzado, no lo cambian ni el programa ni su entrada.',
  'forceByte.alsoHeld.other':
    'Un forzado mantiene un byte completo, así que {names} también conservan sus valores actuales: hasta que se libere el forzado, no los cambian ni el programa ni sus entradas.',
  'forceByte.held': 'Retenido',
  'forceByte.heldHint':
    'No está forzado, pero el forzado de {names} mantiene el byte completo. Este valor no cambia hasta que se libere ese forzado. Para cambiarlo, fuerce también esta variable.',
  'forceByte.stillHeld':
    '{name} conserva su valor por ahora, porque el forzado de {names} mantiene el byte completo. Queda libre cuando se libere también ese forzado.',
  'forceByte.heldPlaceHint':
    'No se forzó desde aquí: la placa ya mantenía el byte completo {names}. Este valor no cambia hasta que pulse “{releaseAll}”. Para cambiarlo, fuerce esta variable.',
  'forceByte.stillHeldPlace':
    '{name} conserva su valor por ahora, porque la placa ya mantenía el byte completo {names}. Solo “{releaseAll}” lo libera.',
  'forceByte.place': 'La placa ya mantenía {names}, y ZPLC no puede saber cuál de sus variables se forzó. Solo “{releaseAll}” lo libera.',
  'forceByte.releasedTitle': 'Se liberó el forzado de {name}, pero su valor sigue retenido',
  'forceByte.alsoFreed.one': '{names}, retenido en el mismo byte, también puede cambiar de inmediato.',
  'forceByte.alsoFreed.other': '{names}, retenidos en el mismo byte, también pueden cambiar de inmediato.',
  'forceByte.unreadable': 'ZPLC no pudo leer el byte de esta variable, así que no envió nada. Inténtelo de nuevo.',
  'forceByte.garbled':
    'El comando no llegó completo a la placa, así que no se ejecutó y nada cambió. Revise el cable e inténtelo de nuevo.',
  'forceByte.inTheWay': 'ZPLC no envió nada: el forzado de {names} mantiene este byte. Libere primero ese forzado.',
  'forceBoard.releasedTitle': 'La placa liberó un forzado',
  'forceBoard.releasedDetail':
    'La placa soltó el forzado de {names}. Desde ese momento los manejó el programa. Mire la máquina.',
  'forceBoard.notHeldTitle': 'Esta placa no mantiene un forzado de antes de perder la conexión',
  'forceBoard.notHeldDetail':
    'Esta placa no mantiene el forzado de {names} que se puso antes de perder la conexión. Mire la máquina.',
};
