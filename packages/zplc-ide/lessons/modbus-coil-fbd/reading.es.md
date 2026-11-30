## Una solicitud Modbus dibujada como un bloque

Una **bobina** es un valor de encendido o apagado que guarda un servidor Modbus, numerada como lo es un registro. Un PLC lee una bobina, o la escribe, con una solicitud al servidor, y solo puede esperar la respuesta durante varios ciclos de escaneo. Ya conoce este protocolo de intercambio por los registros: un flanco ascendente de `EN` inicia una solicitud, `BUSY` está en TRUE mientras se ejecuta, `DONE` está en TRUE cuando terminó sin error, `ERROR` está en TRUE cuando falló, y la caída de `EN` borra `DONE` y `ERROR`.

En un diagrama de bloques de función, `MB_READ_COIL` es una caja con puertos de entrada a la izquierda y puertos de salida a la derecha. Sus entradas son `EN`, `PROTO` (1 para TCP), `SLAVE_ID`, `ADDR` (el número de bobina), `COUNT` (1: una bobina por solicitud), `HOST` y `PORT`. Sus salidas son `BUSY`, `DONE`, `ERROR`, `STATUS` y `VALUE`, la bobina leída. `MB_WRITE_COIL` tiene los mismos puertos, y allí `VALUE` es una entrada: el estado que se escribe.

Cada puerto de entrada recibe una conexión. Los ajustes de una solicitud vienen de **bloques de constante**. Un bloque de constante puede alimentar varias conexiones, así que dos bloques que deben nombrar el mismo servidor y la misma bobina pueden compartir una constante, y los dos no pueden separarse.

En la simulación el programa habla con un servidor Modbus que ZPLC inicia en este equipo. Toda solicitud llega a él, sea cual sea la dirección que nombre el bloque.

## Ejemplo resuelto

Un módulo de relés informa en la bobina 20 si su relé está energizado. El diagrama lee esa bobina cuando el operador activa `Poll`, muestra que el módulo respondió, enciende `Idle` cuando la respuesta dice que el relé está apagado y enciende `Fault` cuando la solicitud falla.

El diagrama tiene estos bloques y conexiones:

1. Un bloque de variable `Poll` está conectado a la entrada `EN` de un bloque `MB_READ_COIL` llamado `Relay`.
2. Seis bloques de constante alimentan a `Relay`: 1 para `PROTO`, 3 para `SLAVE_ID`, 20 para `ADDR`, 1 para `COUNT`, el texto `192.168.0.20` para `HOST` y 502 para `PORT`.
3. La salida `DONE` de `Relay` va al bloque de salida `Answered`.
4. Un bloque NOT toma la salida `VALUE` de `Relay`. Un bloque AND toma la salida `DONE` de `Relay` y el bloque NOT, y su `OUT` va al bloque de salida `Idle`.
5. La salida `ERROR` de `Relay` va al bloque de salida `Fault`.

El bloque AND hace que `Idle` espere la respuesta: `VALUE` no significa nada hasta que `DONE` está en TRUE.

ZPLC ejecutó este diagrama contra el servidor de la simulación, en el que toda bobina que nadie escribió está apagada. `Poll` subió a 1 s. `BUSY` estuvo en TRUE en ese ciclo de escaneo, y en un ciclo posterior `Answered` e `Idle` pasaron a ON. Siguieron en ON mientras `Poll` siguió en TRUE y pasaron a OFF en el ciclo de escaneo en que cayó `Poll`, a 3 s. Un pulso de `Poll` de un solo ciclo de escaneo a 4 s igual recibió su respuesta: las dos estuvieron en ON durante un ciclo de escaneo, justo después de terminar el pulso. `Fault` siguió en OFF. El servidor responde en tiempo real, así que en otras ejecuciones la respuesta llegó dos o tres ciclos de escaneo después del flanco.

```timing
span: 6000
signals:
  - { name: Poll, edges: [1000, 3000, 4000, 4010] }
  - { name: Answered, edges: [1010, 3000, 4010, 4020] }
  - { name: Idle, edges: [1010, 3000, 4010, 4020] }
caption: En esta ejecución cada lectura de bobina respondió un ciclo de escaneo después del flanco ascendente de Poll, y la respuesta dura lo que dura Poll
```

## Errores comunes

- Mostrar `VALUE` sin `DONE`. Con el bloque NOT conectado directamente a `Idle`, `Idle` estuvo en ON desde el primer ciclo de escaneo, antes de que se hubiera hecho ninguna solicitud.
- Alimentar el bloque AND desde `Poll` en lugar de `DONE`. `Idle` pasó entonces a ON en el ciclo de escaneo en que subió `Poll`, antes que `Answered`, con un valor que ninguna solicitud había dado.
- Pedir más de una bobina. Con 2 en la entrada `COUNT`, `Fault` pasó a ON en el ciclo de escaneo en que subió `Poll`, y `Answered` nunca lo hizo.

## Compruebe lo aprendido

```quiz
question: En la ejecución, Poll estuvo en TRUE de 1 s a 3 s. ¿Cuándo pasó Answered a OFF?
options:
  - { text: 'En el ciclo de escaneo en que cayó Poll, a 3 s', correct: true, feedback: 'Sí. DONE se mantiene mientras EN sigue en TRUE, y la caída de EN lo borra.' }
  - { text: 'Un ciclo de escaneo después de pasar a ON, porque una solicitud dura un ciclo de escaneo', feedback: 'La solicitud terminó, pero su resultado se mantuvo mientras EN siguió en TRUE: hasta los 3 s.' }
  - { text: 'Nunca, porque la bobina sigue apagada', feedback: 'DONE indica que la solicitud terminó. No depende del estado de la bobina.' }
```

```quiz
question: ¿Por qué los bloques que deben nombrar la misma bobina comparten un bloque de constante?
options:
  - { text: 'Para que los dos bloques no puedan nombrar bobinas distintas por error', correct: true, feedback: 'Sí. Una conexión de una constante llega a las dos entradas ADDR, así que cambiar la constante cambia las dos.' }
  - { text: 'Porque un bloque de constante solo se puede usar una vez', feedback: 'Un puerto de salida puede alimentar todas las conexiones que se necesiten.' }
  - { text: 'Porque dos entradas ADDR compartirían una conexión', feedback: 'Cada puerto de entrada recibe exactamente una conexión. La constante tiene un puerto de salida y de él salen dos conexiones.' }
```

## Qué hará en la práctica

Un banco de pruebas escribe el estado ON en la bobina 4 cuando `Send` está en ON. El diagrama inicial ya la escribe y muestra la escritura en `Written`, y ya tiene un bloque que lee la bobina 4, conectado a las mismas constantes. Ese bloque nunca se ejecuta. Usted hará que lea la bobina en cuanto termine la escritura, sin ningún pulsador. `Echo` debe estar en ON cuando la bobina que vuelve esté en ON, y `Failed` debe estar en ON cuando cualquiera de los dos bloques informe un error. El escenario dura {{t:20000}} ms y da a `Written` y a `Echo` una ventana para pasar a ON, no un ciclo de escaneo exacto. Después pulse {{ui:learn.check}}.

En Windows el simulador no tiene bloques Modbus ni MQTT, así que {{ui:learn.check}} no puede ejecutar esta lección allí. Puede leerla y escribir el diagrama. Para ejecutarla, abra la lección en Linux o macOS.
