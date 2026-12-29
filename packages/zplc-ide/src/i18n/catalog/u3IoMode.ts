/** Text of milestone U3 of spec 013 for the I/O mode (plan-u3.md, Task P8). */
export const u3IoModeEn = {
  'status.ioMode.label': 'Plant I/O mode',
  'status.ioMode.starting': 'Plant I/O mode starting',
  'status.ioMode.mirroring': 'Mirroring on',
  'status.ioMode.latency': 'Plant response time',
  'status.ioMode.latencyValue': '{last} ms last, {worst} ms worst',
  'status.ioMode.latencyNone': 'Not measured yet',
  'status.ioMode.pulse': 'Short pulse can be missed',
  'status.ioMode.pulseValue': '{sceneMs} ms in the scene, {neededMs} ms needed',
  'plant.ioMode.dialog.title': 'Feed the board from the plant?',
  'plant.ioMode.confirm': 'Feed the board',
  'plant.ioMode.cancel': 'Cancel',
  'plant.ioMode.mirror': 'Mirror the outputs on the board',
  'plant.ioMode.mirrorHint': 'While this is on, the real outputs of the board move.',
  'plant.ioMode.stop': 'Stop feeding the board',
  'plant.ioMode.failed': 'Plant I/O mode is not running: {reason}.',
  'plant.ioMode.refused': 'the board refused the entry ({code})',
  'plant.ioMode.noSignal': 'no signal of the plant is mapped to the program',
  'plant.ioMode.grantMismatch': 'the board granted a frame size that does not match the entry',
  'plant.ioMode.unsupported': "This board's firmware cannot be fed from the plant: {reason}",
  'plant.ioMode.noProgram': 'Compile and load a program first: no input or output of it is known yet.',
  'plant.ioMode.boardOther': 'The board holds another program. Deploy this build to feed it from the plant.',
  'plant.ioMode.boardUnknown':
    'ZPLC does not know which program the board holds. Build again or close the “Terminal” tab so that ZPLC asks again; do not deploy to find out.',
  'plant.ioMode.boardSilent':
    'This firmware does not say which program the board holds. Only deploying this build in this connection lets you feed it from the plant.',
  'plant.ioMode.noPort': 'no board is connected',
  'plant.ioMode.failedStaysBoard': 'The board stays as it was.',
  'plant.ioMode.failedStoppedBoard':
    'The board stops its program and puts its outputs at the safe level. To go on, run the program again: it then reads the terminals of the board.',
  'plant.ioMode.pausedBoard':
    'The program stays paused or stopped on the board, with its outputs at the safe level. When it runs again, it reads the terminals of the board.',
  'plant.ioMode.mirrorRefused': 'The board did not change the mirroring of its outputs ({reason}).',
  'plant.ioMode.failedUnknownBoard':
    'It is not known whether the board started the mode. If it did, it stops its program by itself: check the program on the board.',
} as const;
export const u3IoModeEs: Record<keyof typeof u3IoModeEn, string> = {
  'status.ioMode.label': 'Modo E/S de planta',
  'status.ioMode.starting': 'Iniciando el modo E/S de planta',
  'status.ioMode.mirroring': 'Réplica de salidas activa',
  'status.ioMode.latency': 'Tiempo de respuesta de la planta',
  'status.ioMode.latencyValue': '{last} ms la última, {worst} ms la peor',
  'status.ioMode.latencyNone': 'Aún sin medir',
  'status.ioMode.pulse': 'Se puede perder un pulso corto',
  'status.ioMode.pulseValue': '{sceneMs} ms en la escena, hacen falta {neededMs} ms',
  'plant.ioMode.dialog.title': '¿Alimentar la placa desde la planta?',
  'plant.ioMode.confirm': 'Alimentar la placa',
  'plant.ioMode.cancel': 'Cancelar',
  'plant.ioMode.mirror': 'Replicar las salidas en la placa',
  'plant.ioMode.mirrorHint': 'Mientras está activa, las salidas reales de la placa se mueven.',
  'plant.ioMode.stop': 'Dejar de alimentar la placa',
  'plant.ioMode.failed': 'El modo E/S de planta no está en marcha: {reason}.',
  'plant.ioMode.refused': 'la placa rechazó la entrada ({code})',
  'plant.ioMode.noSignal': 'ninguna señal de la planta está enlazada al programa',
  'plant.ioMode.grantMismatch': 'la placa concedió un tamaño de trama que no coincide con la entrada',
  'plant.ioMode.unsupported': 'El firmware de esta placa no se puede alimentar desde la planta: {reason}',
  'plant.ioMode.noProgram': 'Compile y cargue primero un programa: aún no se conoce ninguna entrada ni salida suya.',
  'plant.ioMode.boardOther': 'La placa tiene otro programa. Cargue esta compilación para alimentarla desde la planta.',
  'plant.ioMode.boardUnknown':
    'ZPLC no sabe qué programa tiene la placa. Compile de nuevo o cierre la pestaña “Terminal” para que ZPLC vuelva a preguntar; no cargue el programa para averiguarlo.',
  'plant.ioMode.boardSilent':
    'Este firmware no indica qué programa tiene la placa. Solo cargar esta compilación en esta conexión permite alimentarla desde la planta.',
  'plant.ioMode.noPort': 'no hay una placa conectada',
  'plant.ioMode.failedStaysBoard': 'La placa queda como estaba.',
  'plant.ioMode.failedStoppedBoard':
    'La placa detiene su programa y lleva sus salidas al nivel seguro. Para seguir, ejecute el programa de nuevo: entonces lee los terminales de la placa.',
  'plant.ioMode.pausedBoard':
    'El programa queda en pausa o detenido en la placa, con sus salidas en el nivel seguro. Cuando vuelva a ejecutarse, lee los terminales de la placa.',
  'plant.ioMode.mirrorRefused': 'La placa no cambió la réplica de sus salidas ({reason}).',
  'plant.ioMode.failedUnknownBoard':
    'No se sabe si la placa inició el modo. Si lo inició, detiene su programa por sí sola: compruebe el programa en la placa.',
};
