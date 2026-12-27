/** The words of a program that stopped with a fault (R4-08, R4-09), in English and in Spanish. Keys `fault.*`. */
export const programFaultEn = {
  'fault.cause.divisionByZero': 'division by zero',
  'fault.cause.outOfRange': 'an index or an address out of range',
  'fault.cause.endless': 'too many steps in one scan, as in an endless loop',
  'fault.cause.deadline': 'a task missed too many deadlines in a row',
  'fault.cause.other': 'runtime error {code}',
  'fault.cause.unknown': 'the runtime gave no cause',
  'fault.notice.title': 'The program stopped with a fault',
  'fault.notice.simulation':
    'Cause: {fault}. The outputs are off. Correct the program and press “Run”: it starts again from the declared values, also in the retained variables.',
  'fault.notice.board':
    'Cause: {fault}. The outputs go to their safe values. The board runs the program again only after “{reset}” and then “Run”.',
  'fault.notice.boardNoCause':
    '{why}. The outputs go to their safe values. The board runs the program again only after “{reset}” and then “Run”.',
  'fault.cause.noAnswer': 'ZPLC has not received the cause: the board has not answered. Check the cable',
  'fault.cause.terminal':
    'ZPLC has not received the cause: it does not ask the board while the “Terminal” tab is open. Go to another tab of the panel to see it',
  'fault.lastValues': 'The program stopped with a fault. These are its last values.',
  'fault.test': 'The program stopped with a fault during the test: {fault}. Correct the program and run the tests again.',
  'fault.check': 'The program stopped with a fault during the check: {fault}. Correct the program and press “Check” again.',
} as const;

export const programFaultEs: Record<keyof typeof programFaultEn, string> = {
  'fault.cause.divisionByZero': 'división por cero',
  'fault.cause.outOfRange': 'un índice o una dirección fuera de rango',
  'fault.cause.endless': 'demasiados pasos en un ciclo, como en un bucle sin fin',
  'fault.cause.deadline': 'una tarea superó su plazo demasiadas veces seguidas',
  'fault.cause.other': 'error {code} del runtime',
  'fault.cause.unknown': 'el runtime no dio la causa',
  'fault.notice.title': 'El programa se detuvo por una falla',
  'fault.notice.simulation':
    'Causa: {fault}. Las salidas están apagadas. Corrija el programa y presione “Ejecutar”: empieza de nuevo desde los valores declarados, también en las variables retenidas.',
  'fault.notice.board':
    'Causa: {fault}. Las salidas pasan a su valor seguro. La placa vuelve a ejecutar el programa solo después de “{reset}” y luego “Ejecutar”.',
  'fault.notice.boardNoCause':
    '{why}. Las salidas pasan a su valor seguro. La placa vuelve a ejecutar el programa solo después de “{reset}” y luego “Ejecutar”.',
  'fault.cause.noAnswer': 'ZPLC no recibió la causa: la placa no respondió. Revise el cable',
  'fault.cause.terminal':
    'ZPLC no recibió la causa: no consulta a la placa mientras la pestaña “Terminal” está abierta. Vaya a otra pestaña del panel para verla',
  'fault.lastValues': 'El programa se detuvo por una falla. Estos son sus últimos valores.',
  'fault.test': 'El programa se detuvo por una falla durante la prueba: {fault}. Corrija el programa y ejecute las pruebas de nuevo.',
  'fault.check':
    'El programa se detuvo por una falla durante la comprobación: {fault}. Corrija el programa y presione “Comprobar” de nuevo.',
};
