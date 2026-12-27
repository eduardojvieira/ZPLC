/** Why the simulation or the board did not do what was asked (WE-06, WE-07), or why ZPLC sent no program (WE-20), in English and in Spanish. Keys `refusal.*`. */
export const refusalEn = {
  'refusal.simulation.PROGRAM_LOAD_FAILED': 'The simulation could not load the program. Build it again.',
  'refusal.simulation.INVALID_REQUEST': 'The simulation did not understand the request. Restart the simulation.',
  'refusal.simulation.INVALID_STATE': 'The simulation cannot do this now. Stop the program and press “Run” again.',
  'refusal.simulation.STALE_PROGRAM': 'Another program was loaded in the meantime. Try again.',
  'refusal.simulation.FORCE_ACTIVE': 'The value is forced. Release the force first.',
  'refusal.simulation.GENERATION_EXHAUSTED': 'The simulation cannot load more programs. Restart the simulation.',
  'refusal.simulation.COMMIT_UNKNOWN': 'The simulation does not know whether it stored the program. Restart the simulation.',
  'refusal.simulation.RUNTIME_FAILURE': 'The simulation failed while it did this. Restart the simulation.',
  'refusal.simulation.BREAKPOINTS_ONE_TASK':
    'the simulation stops at breakpoints only in a program with one task, and this one has several',
  'refusal.board.state': 'The board cannot do this now. If its program stopped with a fault, press “{reset}” first.',
  'refusal.board.busy': 'The board is busy. Try again.',
  'refusal.board.stopCancelled': 'The command was cancelled because “Stop” was pressed first.',
  'refusal.board.stopInterrupted': 'The command was interrupted when “Stop” was pressed. Whether the board applied it is not known.',
  'refusal.board.timeout': 'The board did not answer. Check the cable and look at the board: its program may be running.',
  'refusal.board.other': 'The board refused it ({code}).',
  'refusal.board.answered': 'The board answered: {text}',
  'refusal.board.forcesStillHeld.one':
    'The board still holds {count} force from before the link was lost. Release all forces, or wait until the board lets go of them, and try again.',
  'refusal.board.forcesStillHeld.other':
    'The board still holds {count} forces from before the link was lost. Release all forces, or wait until the board lets go of them, and try again.',
  'refusal.title.run': 'The program did not start',
  'refusal.title.pause': 'The program did not pause',
  'refusal.title.resume': 'The program did not resume',
  'refusal.title.step': 'The step did not run',
  'refusal.title.stop': 'Stop was not confirmed',
  'refusal.title.reset': 'Reset was not confirmed',
  'refusal.lost.title.pause': 'Pause was not confirmed',
  'refusal.lost.title.release': 'The release of the forces was not confirmed',
  'refusal.lost.detail':
    'The connection to the board was lost before it answered. Its program may be running with its outputs on. Look at the machine, and connect the board again to know its state.',
  'refusal.lost.detail.release':
    'The connection to the board was lost before it answered. Its program may be running with its outputs on, and it may still hold forced values. Look at the machine, and connect the board again to know its state.',
  'refusal.title.modeChange': 'The target did not change',
  'refusal.title.breakpoints': 'The program will not stop at the breakpoints',
  'refusal.title.modbus': 'The change of the Modbus address was not confirmed',
  'refusal.title.deploy': 'ZPLC did not send the program',
  'refusal.title.deployRefused': 'The board did not take the program',
  'refusal.title.deployInterrupted': 'Stop interrupted the deploy',
  'refusal.deploy.ZPLC_DEVICE_RUNNING':
    'The program of the board started while the question said that it was stopped. Nothing was sent. Deploy again to stop it.',
  'refusal.deploy.ZPLC_DEVICE_STOP_FAILED':
    'The board did not confirm that it stopped, so nothing was sent. Check whether its program is running.',
  'refusal.deploy.ZPLC_DEVICE_STOP_INTERRUPTED_KEPT':
    'Stop interrupted the deploy before its last part was sent. The board keeps the program it had.',
  'refusal.deploy.ZPLC_DEVICE_STOP_INTERRUPTED_UNKNOWN':
    'Stop interrupted the deploy after its last part was sent. Whether the board holds the new program is not known; inspect the board before running it.',
  'refusal.deploy.ZPLC_DEVICE_PROGRAM_KEPT': 'The board is stopped and holds the same program as before this deploy.',
  'refusal.deploy.ZPLC_DEVICE_PROGRAM_REFUSED': 'The board has no program to run.',
  'refusal.deploy.ZPLC_DEVICE_PROJECT_TARGET_MISSING': 'The project has no board. Choose one in the project settings and build again.',
  'refusal.deploy.ZPLC_DEVICE_PROJECT_TARGET_UNKNOWN':
    'This version of ZPLC does not know the board of the project. Choose another board in the project settings.',
  'refusal.deploy.ZPLC_DEVICE_BOARD_PROFILE_MISMATCH':
    'The project is for another board. Choose the board of the project in its settings, or connect the right board.',
  'refusal.deploy.ZPLC_DEVICE_BOARD_PROFILE_UNKNOWN':
    'This version of ZPLC does not know the connected board. Connect a supported board or install the ZPLC firmware on this one.',
  'refusal.deploy.ZPLC_DEVICE_HANDSHAKE_INVALID':
    'The board did not say what it is in a form that ZPLC understands. Disconnect it and connect it again; if it repeats, install the firmware of this version of ZPLC.',
  'refusal.deploy.ZPLC_DEVICE_PROTOCOL_UNSUPPORTED':
    'The firmware of the board talks to ZPLC in another version. Install the firmware of this version of ZPLC.',
  'refusal.deploy.ZPLC_DEVICE_BYTECODE_ABI_MISMATCH':
    'The program and the firmware of the board are of different versions. Build the program again; if it repeats, install the firmware of this version of ZPLC.',
  'refusal.deploy.ZPLC_DEVICE_ARTIFACT_INVALID': 'The build is not a complete program. Build it again.',
  'refusal.deploy.ZPLC_DEVICE_ARTIFACT_TOO_LARGE':
    'The program is too large for this board. Make it smaller or use a board with more memory.',
  'refusal.deploy.ZPLC_DEVICE_IO_DESCRIPTION_MISSING':
    'The firmware of the board does not say which inputs and outputs it has. Install the firmware of this version of ZPLC.',
  'refusal.deploy.ZPLC_DEVICE_IO_DESCRIPTION_MISMATCH':
    'The inputs and outputs of the firmware are not the ones ZPLC knows for this board. Install the firmware of this version of ZPLC.',
  'refusal.deploy.ZPLC_DEVICE_PROGRAM_IO_MISMATCH':
    'The program uses inputs or outputs that this board does not have. Change their addresses in the program.',
  'refusal.deploy.ZPLC_DEVICE_PREFLIGHT_STALE': 'The connection to the board changed in the meantime. Connect again and repeat the deploy.',
} as const;

export const refusalEs: Record<keyof typeof refusalEn, string> = {
  'refusal.simulation.PROGRAM_LOAD_FAILED': 'La simulación no pudo cargar el programa. Compílelo de nuevo.',
  'refusal.simulation.INVALID_REQUEST': 'La simulación no entendió la solicitud. Reinicie la simulación.',
  'refusal.simulation.INVALID_STATE': 'La simulación no puede hacer esto ahora. Detenga el programa y pulse “Ejecutar” de nuevo.',
  'refusal.simulation.STALE_PROGRAM': 'Entretanto se cargó otro programa. Inténtelo de nuevo.',
  'refusal.simulation.FORCE_ACTIVE': 'El valor está forzado. Libere primero el forzado.',
  'refusal.simulation.GENERATION_EXHAUSTED': 'La simulación no puede cargar más programas. Reinicie la simulación.',
  'refusal.simulation.COMMIT_UNKNOWN': 'La simulación no sabe si guardó el programa. Reinicie la simulación.',
  'refusal.simulation.RUNTIME_FAILURE': 'La simulación falló al hacer esto. Reinicie la simulación.',
  'refusal.simulation.BREAKPOINTS_ONE_TASK':
    'la simulación se detiene en los puntos de interrupción solo en un programa con una tarea, y este tiene varias',
  'refusal.board.state': 'La placa no puede hacer esto ahora. Si su programa se detuvo por una falla, pulse primero “{reset}”.',
  'refusal.board.busy': 'La placa está ocupada. Inténtelo de nuevo.',
  'refusal.board.stopCancelled': 'El comando se canceló porque primero se pulsó “Detener”.',
  'refusal.board.stopInterrupted': 'El comando se interrumpió al pulsar “Detener”. No se sabe si la placa lo aplicó.',
  'refusal.board.timeout': 'La placa no respondió. Revise el cable y mire la placa: su programa puede estar en ejecución.',
  'refusal.board.other': 'La placa lo rechazó ({code}).',
  'refusal.board.answered': 'La placa respondió: {text}',
  'refusal.board.forcesStillHeld.one':
    'La placa aún mantiene {count} forzado de antes de que se perdiera el enlace. Libere todos los forzados, o espere hasta que la placa los suelte, e inténtelo de nuevo.',
  'refusal.board.forcesStillHeld.other':
    'La placa aún mantiene {count} forzados de antes de que se perdiera el enlace. Libere todos los forzados, o espere hasta que la placa los suelte, e inténtelo de nuevo.',
  'refusal.title.run': 'El programa no se inició',
  'refusal.title.pause': 'El programa no se pausó',
  'refusal.title.resume': 'El programa no se reanudó',
  'refusal.title.step': 'El paso no se ejecutó',
  'refusal.title.stop': 'No se confirmó que el programa se detuvo',
  'refusal.title.reset': 'No se confirmó el restablecimiento',
  'refusal.lost.title.pause': 'No se confirmó la pausa',
  'refusal.lost.title.release': 'No se confirmó la liberación de los forzados',
  'refusal.lost.detail':
    'Se perdió la conexión con la placa antes de que respondiera. Su programa puede estar en ejecución con sus salidas encendidas. Mire la máquina y vuelva a conectar la placa para conocer su estado.',
  'refusal.lost.detail.release':
    'Se perdió la conexión con la placa antes de que respondiera. Su programa puede estar en ejecución con sus salidas encendidas, y la placa puede mantener todavía valores forzados. Mire la máquina y vuelva a conectar la placa para conocer su estado.',
  'refusal.title.modeChange': 'El destino no cambió',
  'refusal.title.breakpoints': 'El programa no se detendrá en los puntos de interrupción',
  'refusal.title.modbus': 'No se confirmó el cambio de la dirección Modbus',
  'refusal.title.deploy': 'ZPLC no envió el programa',
  'refusal.title.deployRefused': 'La placa no aceptó el programa',
  'refusal.title.deployInterrupted': 'Detener interrumpió la carga',
  'refusal.deploy.ZPLC_DEVICE_RUNNING':
    'El programa de la placa arrancó mientras la pregunta decía que estaba detenido. No se envió nada. Cargue de nuevo para detenerlo.',
  'refusal.deploy.ZPLC_DEVICE_STOP_FAILED':
    'La placa no confirmó que se detuvo, así que no se envió nada. Compruebe si su programa está en ejecución.',
  'refusal.deploy.ZPLC_DEVICE_STOP_INTERRUPTED_KEPT':
    'Detener interrumpió la carga antes de enviar la última parte. La placa conserva el programa que tenía.',
  'refusal.deploy.ZPLC_DEVICE_STOP_INTERRUPTED_UNKNOWN':
    'Detener interrumpió la carga después de enviar la última parte. No se sabe si la placa tiene el programa nuevo; inspeccione la placa antes de ejecutarlo.',
  'refusal.deploy.ZPLC_DEVICE_PROGRAM_KEPT': 'La placa está detenida y tiene el mismo programa que antes de esta carga.',
  'refusal.deploy.ZPLC_DEVICE_PROGRAM_REFUSED': 'La placa no tiene ningún programa para ejecutar.',
  'refusal.deploy.ZPLC_DEVICE_PROJECT_TARGET_MISSING':
    'El proyecto no tiene placa. Elija una en los ajustes del proyecto y compile de nuevo.',
  'refusal.deploy.ZPLC_DEVICE_PROJECT_TARGET_UNKNOWN':
    'Esta versión de ZPLC no conoce la placa del proyecto. Elija otra placa en los ajustes del proyecto.',
  'refusal.deploy.ZPLC_DEVICE_BOARD_PROFILE_MISMATCH':
    'El proyecto es para otra placa. Elija la placa del proyecto en sus ajustes o conecte la placa correcta.',
  'refusal.deploy.ZPLC_DEVICE_BOARD_PROFILE_UNKNOWN':
    'Esta versión de ZPLC no conoce la placa conectada. Conecte una placa admitida o instale el firmware de ZPLC en esta.',
  'refusal.deploy.ZPLC_DEVICE_HANDSHAKE_INVALID':
    'La placa no se identificó de una forma que ZPLC entienda. Desconéctela y conéctela de nuevo; si se repite, instale el firmware de esta versión de ZPLC.',
  'refusal.deploy.ZPLC_DEVICE_PROTOCOL_UNSUPPORTED':
    'El firmware de la placa se comunica con ZPLC en otra versión. Instale el firmware de esta versión de ZPLC.',
  'refusal.deploy.ZPLC_DEVICE_BYTECODE_ABI_MISMATCH':
    'El programa y el firmware de la placa son de versiones distintas. Compile el programa de nuevo; si se repite, instale el firmware de esta versión de ZPLC.',
  'refusal.deploy.ZPLC_DEVICE_ARTIFACT_INVALID': 'La compilación no es un programa completo. Compílelo de nuevo.',
  'refusal.deploy.ZPLC_DEVICE_ARTIFACT_TOO_LARGE':
    'El programa es demasiado grande para esta placa. Redúzcalo o use una placa con más memoria.',
  'refusal.deploy.ZPLC_DEVICE_IO_DESCRIPTION_MISSING':
    'El firmware de la placa no dice qué entradas y salidas tiene. Instale el firmware de esta versión de ZPLC.',
  'refusal.deploy.ZPLC_DEVICE_IO_DESCRIPTION_MISMATCH':
    'Las entradas y salidas del firmware no son las que ZPLC conoce para esta placa. Instale el firmware de esta versión de ZPLC.',
  'refusal.deploy.ZPLC_DEVICE_PROGRAM_IO_MISMATCH':
    'El programa usa entradas o salidas que esta placa no tiene. Cambie sus direcciones en el programa.',
  'refusal.deploy.ZPLC_DEVICE_PREFLIGHT_STALE': 'Entretanto cambió la conexión con la placa. Conecte de nuevo y repita la carga.',
};
