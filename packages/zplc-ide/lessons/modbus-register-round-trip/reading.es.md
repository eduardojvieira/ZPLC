## Una solicitud que responde después

**Modbus TCP** es una forma de que un PLC le pida un número a otro dispositivo. El PLC es el cliente. El dispositivo, un variador o un medidor, es el servidor, y guarda **registros de retención** numerados. Una solicitud lee un registro o escribe uno.

Un programa no puede detenerse a esperar la red: el ciclo de escaneo tiene que terminar. Por eso un bloque de comunicación nunca espera. Inicia la solicitud, y la respuesta aparece en un ciclo de escaneo posterior. Los bloques Modbus comparten estos pines:

| Pin      | Dirección        | Significado                                                               |
| -------- | ---------------- | ------------------------------------------------------------------------- |
| `EN`     | Entrada          | Un flanco ascendente inicia una solicitud.                                |
| `BUSY`   | Salida           | TRUE desde la solicitud hasta su resultado.                               |
| `DONE`   | Salida           | TRUE cuando la solicitud terminó sin error.                               |
| `ERROR`  | Salida           | TRUE cuando la solicitud falló.                                           |
| `STATUS` | Salida           | El código de la última solicitud: 0 es OK, y no es 0 mientras se ejecuta. |
| `VALUE`  | Entrada o salida | El valor del registro: entrada para escribir, salida después de leer.     |

`MB_READ_HREG` lee un registro de retención y lo entrega en `VALUE`. `MB_WRITE_HREG` escribe `VALUE` en uno. A ambos se les indica el destino con `PROTO` (1 para TCP), `SLAVE_ID`, `ADDR` (el número de registro), `COUNT` (1: un registro por solicitud), `HOST` y `PORT`. Declare el bloque como una instancia en `VAR` y llámelo en cada ciclo de escaneo, como hace con un temporizador.

Tres reglas cubren el protocolo de intercambio. Un flanco ascendente de `EN` hace una solicitud, y mientras `EN` siga en TRUE el resultado se mantiene y no se vuelve a preguntar. Cuando `EN` cae, `DONE` y `ERROR` se borran. Use `VALUE` solo mientras `DONE` esté en TRUE.

En la simulación el programa habla con un servidor Modbus que ZPLC inicia en este equipo. Toda solicitud llega a él, sea cual sea la dirección que nombre el bloque.

## Ejemplo resuelto

Un variador de cinta transportadora guarda su velocidad real en el registro 40. El programa la lee cuando el operador activa `Poll`, avisa al operador que el variador respondió, enciende `Stopped` cuando el variador informa una velocidad de 0 y enciende `Fault` cuando la solicitud falla.

```st
PROGRAM DriveWatch
VAR_INPUT Poll AT %I0.0 : BOOL; END_VAR
VAR_OUTPUT Answered AT %Q0.0 : BOOL; Stopped AT %Q0.1 : BOOL; Fault AT %Q0.2 : BOOL; END_VAR
VAR Speed : MB_READ_HREG; END_VAR

Speed(EN := Poll, PROTO := 1, SLAVE_ID := 3, ADDR := 40, COUNT := 1, HOST := '192.168.0.20', PORT := 502);
Answered := Speed.DONE;
Stopped := Speed.DONE AND (Speed.VALUE = 0);
Fault := Speed.ERROR;
END_PROGRAM
```

La primera línea hace la solicitud cuando `Poll` sube. Las tres siguientes leen los pines del bloque después de la llamada: `Stopped` necesita la respuesta y además un valor de 0.

ZPLC ejecutó este programa contra el servidor de la simulación, que guarda 0 en un registro que nadie escribió. `Poll` subió a 1 s. `BUSY` estuvo en TRUE en el ciclo de escaneo en que subió `Poll`, y en un ciclo posterior `Answered` y `Stopped` pasaron a ON. Siguieron en ON mientras `Poll` siguió en TRUE y pasaron a OFF en el ciclo de escaneo en que cayó `Poll`, a 3 s. Un pulso de `Poll` de un solo ciclo de escaneo a 4 s igual recibió su respuesta: `Answered` estuvo en ON durante un ciclo de escaneo, justo después de terminar el pulso. `Fault` siguió en OFF. El servidor responde en tiempo real, así que en otras ejecuciones la respuesta llegó dos o tres ciclos de escaneo después del flanco.

```timing
span: 6000
signals:
  - { name: Poll, edges: [1000, 3000, 4000, 4010] }
  - { name: Answered, edges: [1010, 3000, 4010, 4020] }
  - { name: Stopped, edges: [1010, 3000, 4010, 4020] }
caption: En esta ejecución cada lectura respondió un ciclo de escaneo después del flanco ascendente de Poll
```

## Errores comunes

- Leer `VALUE` sin `DONE`. Con `Stopped := Speed.VALUE = 0`, `Stopped` estuvo en ON desde el primer ciclo de escaneo, antes de que se hubiera hecho ninguna solicitud, porque `VALUE` empieza en 0.
- Esperar que un `EN` mantenido vuelva a leer. En una ejecución en que otro bloque escribió 5 en el registro 40 a 2 s, con `Poll` todavía en TRUE, `Stopped` siguió en ON hasta que `Poll` cayó. La solicitud nueva a 4 s leyó 5.
- Pedir más de un registro. Con `COUNT := 2`, `Fault` pasó a ON en el mismo ciclo de escaneo del flanco ascendente de `Poll`, y `Answered` nunca lo hizo.

## Compruebe lo aprendido

```quiz
question: Poll sube a 1 s y sigue en TRUE hasta 3 s. ¿Qué hace Answered?
options:
  - { text: 'Pasa a ON uno o unos pocos ciclos de escaneo después de 1 s, cuando llega la respuesta, y sigue en ON hasta que cae Poll', correct: true, feedback: 'Sí. El resultado se mantiene mientras EN sigue en TRUE, y se borra en el ciclo de escaneo en que EN cae.' }
  - { text: 'Pasa a ON en el mismo ciclo de escaneo que Poll', feedback: 'La respuesta llega en un ciclo de escaneo posterior. En la ejecución BUSY estuvo en TRUE en el ciclo en que subió Poll, y Answered pasó a ON en un ciclo de escaneo posterior.' }
  - { text: 'Emite un pulso de ON en cada ciclo de escaneo, porque el bloque vuelve a preguntar cada vez', feedback: 'Un flanco ascendente hace una solicitud. Mientras Poll siga en TRUE no se vuelve a preguntar.' }
```

```quiz
question: ¿Por qué Stopped usa Speed.DONE AND (Speed.VALUE = 0) y no solo Speed.VALUE = 0?
options:
  - { text: 'VALUE vale 0 antes de que termine cualquier solicitud, así que no dice nada hasta que DONE está en TRUE', correct: true, feedback: 'Sí. Sin DONE, Stopped estuvo en ON desde el primer ciclo de escaneo de la ejecución.' }
  - { text: 'Porque VALUE solo se puede leer junto con BUSY', feedback: 'BUSY no controla VALUE. El pin que indica que el valor es válido es DONE.' }
  - { text: 'Porque las comparaciones en texto estructurado necesitan un AND', feedback: 'Una comparación se basta sola. El AND está para esperar la respuesta.' }
```

## Qué hará en la práctica

Un banco de pruebas escribe el número 1234 en el registro 8 cuando `Send` pasa a ON. El proyecto inicial ya hace esa escritura y la muestra en `Written`. Usted leerá el registro de vuelta, sin ningún pulsador, en cuanto termine la escritura. `Match` debe pasar a ON cuando el valor que volvió sea 1234, y `Failed` debe pasar a ON cuando cualquiera de las dos solicitudes informe un error. El escenario dura {{t:20000}} ms y da a `Written` y a `Match` una ventana para pasar a ON, no un ciclo de escaneo exacto. `Written` llega primero: la lectura es un intercambio propio, así que debe haber un momento con `Written` en ON y `Match` todavía en OFF. Después pulse {{ui:learn.check}}.

En Windows el simulador no tiene bloques Modbus ni MQTT, así que {{ui:learn.check}} no puede ejecutar esta lección allí. Puede leerla y escribir el programa. Para ejecutarla, abra la lección en Linux o macOS.
