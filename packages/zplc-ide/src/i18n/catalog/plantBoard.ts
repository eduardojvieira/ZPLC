/** The text of the plant I/O mode, in English and in Spanish. Keys `plantIo.*` and the command title (C-M6-4, LNK-008, LNK-012). */
export const plantBoardEn = {
  'command.online.feedBoardFromPlant': 'Feed the board from the plant',
  'plantIo.unsupported.firmware':
    'This firmware speaks the text shell only, so it cannot be fed from the plant. Update the firmware to a version with plant I/O ' +
    'and connect again, or run the scene in simulation.',
  'plantIo.unsupported.reason.noCapability':
    'This firmware does not offer plant I/O. Update the firmware to a version that does, or run the scene in simulation.',
  'plantIo.exit.CLOSED': 'Plant I/O mode ended: you closed it.',
  'plantIo.exit.TIMEOUT': 'Plant I/O mode ended: the board received no frame in time.',
  'plantIo.exit.SESSION_END': 'Plant I/O mode ended: the session on the board ended.',
  'plantIo.exit.LINK_LOST': 'Plant I/O mode ended: the connection to the board was lost.',
  'plantIo.exit.RUN_CONTROL': 'Plant I/O mode ended: the program was stopped, paused or reset.',
  'plantIo.exit.FAULT': 'Plant I/O mode ended: the board reported a fault.',
  'plantIo.exit.PROTOCOL': 'Plant I/O mode ended: the board rejected a frame that did not follow the protocol.',
  'plantIo.exit.unconfirmed': 'Plant I/O mode ended: ZPLC asked the board to leave it and got no confirmation.',
  'plantIo.exit.disconnected': 'Plant I/O mode ended: the board was disconnected.',
  'plantIo.exit.project': 'Plant I/O mode ended: the project was closed or another one was opened.',
  'plantIo.exit.plant': 'Plant I/O mode ended: you chose another plant.',
  'plantIo.exit.scene': 'Plant I/O mode ended: the scene changed.',
  'plantIo.exit.map': 'Plant I/O mode ended: the plant map changed.',
  'plantIo.exit.program': 'Plant I/O mode ended: another program was loaded.',
  'plantIo.exit.tab': 'Plant I/O mode ended: the plant document was closed.',
  'plantIo.exit.window': 'Plant I/O mode ended: the window started to close.',
  'plantIo.exit.hidden': 'Plant I/O mode ended: the window was minimised or hidden, so the plant was not in view.',
  'plantIo.exit.crash': 'Plant I/O mode ended: an error closed a part of the ZPLC window.',
  'plantIo.leave.title': 'Stop feeding the board?',
  'plantIo.leave.description':
    'The plant is feeding the board, and that has to stop first. If you stop it, the board stops its program and puts its outputs at the safe level.',
  'plantIo.leave.keep': 'Keep the tab open',
  'plantIo.leave.keepWindow': 'Keep the window open',
  'plantIo.leave.keepProject': 'Keep the project open',
  'plantIo.warn.pulse':
    'The shortest sensor pulse of this scene lasts {sceneMs} ms. On this connection a pulse has to last at least {neededMs} ms to be seen for certain: up to {worstGapMs} ms pass between two answers of the board, and one scan of the program takes {scanMs} ms.',
  'plantIo.warn.pulse.title': 'The program can miss a short pulse',
  'plantIo.warn.pulse.act':
    'The mode goes on. To run the program without this limit of the connection, stop feeding the board and run the scene in simulation.',
  'plantIo.exit.pace': 'Plant I/O mode ended: the timer that paces the frames failed in ZPLC.',
  'plantIo.confirm.allBound': 'All the inputs of the program take their values from the simulated plant and not from their terminals.',
  'plantIo.confirm.bound': 'The inputs that the plant map binds take their values from the simulated plant and not from their terminals.',
  'plantIo.confirm.onTerminals': 'These inputs are not bound and keep reading their terminals: {names}.',
  'plantIo.confirm.pins':
    'The pins of the outputs stay at their safe level, which is not always off, until you turn mirroring on. ' +
    'Check that nothing connected to them can cause harm.',
  'plantIo.confirm.network':
    'This project uses Modbus or MQTT. Only the pins are held: the program runs and can still command other devices over them.',
  'plantIo.confirm.end': 'When the mode ends, for any reason, the board stops its program or leaves it paused.',
} as const;

export const plantBoardEs = {
  'command.online.feedBoardFromPlant': 'Alimentar la placa desde la planta',
  'plantIo.unsupported.firmware':
    'Este firmware solo habla el shell de texto, por lo que no se puede alimentar desde la planta. Actualice el firmware a una versión ' +
    'con E/S de planta y vuelva a conectar, o ejecute la escena en simulación.',
  'plantIo.unsupported.reason.noCapability':
    'Este firmware no ofrece E/S de planta. Actualice el firmware a una versión que la ofrezca, o ejecute la escena en simulación.',
  'plantIo.exit.CLOSED': 'El modo de E/S de planta terminó: usted lo cerró.',
  'plantIo.exit.TIMEOUT': 'El modo de E/S de planta terminó: la placa no recibió ningún frame a tiempo.',
  'plantIo.exit.SESSION_END': 'El modo de E/S de planta terminó: terminó la sesión en la placa.',
  'plantIo.exit.LINK_LOST': 'El modo de E/S de planta terminó: se perdió la conexión con la placa.',
  'plantIo.exit.RUN_CONTROL': 'El modo de E/S de planta terminó: el programa se detuvo, se pausó o se reinició.',
  'plantIo.exit.FAULT': 'El modo de E/S de planta terminó: la placa informó una falla.',
  'plantIo.exit.PROTOCOL': 'El modo de E/S de planta terminó: la placa rechazó un frame que no cumplía el protocolo.',
  'plantIo.exit.unconfirmed': 'El modo de E/S de planta terminó: ZPLC le pidió a la placa que saliera y no recibió confirmación.',
  'plantIo.exit.disconnected': 'El modo de E/S de planta terminó: se desconectó la placa.',
  'plantIo.exit.project': 'El modo de E/S de planta terminó: se cerró el proyecto o se abrió otro.',
  'plantIo.exit.plant': 'El modo de E/S de planta terminó: usted eligió otra planta.',
  'plantIo.exit.scene': 'El modo de E/S de planta terminó: la escena cambió.',
  'plantIo.exit.map': 'El modo de E/S de planta terminó: el mapa de la planta cambió.',
  'plantIo.exit.program': 'El modo de E/S de planta terminó: se cargó otro programa.',
  'plantIo.exit.tab': 'El modo de E/S de planta terminó: se cerró el documento de la planta.',
  'plantIo.exit.window': 'El modo de E/S de planta terminó: la ventana empezó a cerrarse.',
  'plantIo.exit.hidden': 'El modo de E/S de planta terminó: la ventana se minimizó o se ocultó, y la planta dejó de estar a la vista.',
  'plantIo.exit.crash': 'El modo de E/S de planta terminó: un error cerró una parte de la ventana de ZPLC.',
  'plantIo.leave.title': '¿Dejar de alimentar la placa?',
  'plantIo.leave.description':
    'La planta está alimentando la placa, y antes hay que dejar de hacerlo. Si la detiene, la placa detiene su programa y lleva sus salidas al nivel seguro.',
  'plantIo.leave.keep': 'Seguir con la pestaña abierta',
  'plantIo.leave.keepWindow': 'Seguir con la ventana abierta',
  'plantIo.leave.keepProject': 'Seguir con el proyecto abierto',
  'plantIo.warn.pulse':
    'El pulso de sensor más corto de esta escena dura {sceneMs} ms. En esta conexión un pulso tiene que durar al menos {neededMs} ms para que se vea con seguridad: pasan hasta {worstGapMs} ms entre dos respuestas de la placa, y un ciclo del programa tarda {scanMs} ms.',
  'plantIo.warn.pulse.title': 'El programa puede perder un pulso corto',
  'plantIo.warn.pulse.act':
    'El modo sigue en marcha. Para ejecutar el programa sin este límite de la conexión, deje de alimentar la placa y ejecute la escena ' +
    'en simulación.',
  'plantIo.exit.pace': 'El modo de E/S de planta terminó: falló en ZPLC el temporizador que marca el ritmo de los frames.',
  'plantIo.confirm.allBound': 'Todas las entradas del programa toman sus valores de la planta simulada y no de sus terminales.',
  'plantIo.confirm.bound': 'Las entradas que enlaza el mapa de la planta toman sus valores de la planta simulada y no de sus terminales.',
  'plantIo.confirm.onTerminals': 'Estas entradas no están enlazadas y siguen leyendo sus terminales: {names}.',
  'plantIo.confirm.pins':
    'Los pines de las salidas quedan en su nivel seguro, que no siempre es apagado, hasta que usted active la réplica. ' +
    'Compruebe que nada conectado a ellos pueda causar daño.',
  'plantIo.confirm.network':
    'Este proyecto usa Modbus o MQTT. Solo se retienen los pines: el programa se ejecuta y todavía puede mandar a otros equipos por ellos.',
  'plantIo.confirm.end': 'Cuando el modo termina, por cualquier motivo, la placa detiene su programa o lo deja en pausa.',
} as const;
