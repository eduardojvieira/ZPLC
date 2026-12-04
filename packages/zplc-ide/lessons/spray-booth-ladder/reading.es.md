## Una máquina hecha de bloques

Muchas máquinas son unos pocos trabajos pequeños que funcionan juntos: algo recuerda que la máquina se encendió, algo espera antes de que pueda empezar un paso y algo mantiene un motor girando un rato después de que la máquina se detiene. Cada uno de esos trabajos ya está escrito como un bloque de función estándar. Su programa declara una instancia de cada bloque que necesita, coloca cada instancia en un peldaño y cablea los pines del bloque a las señales de la máquina.

Usted ya usó bloques de a uno: un TON en la lección de temporizadores, un CTUD para el estacionamiento, su propio bloque para dos bombas. Esta página trata del paso siguiente: varios bloques en un mismo programa, donde la salida de un bloque alimenta la entrada de otro.

## Bloques estándar y sus pines

Una declaración como `Settle : TON` crea una instancia, un bloque con una memoria propia. En un peldaño, la energía que llega al bloque entra por su primera entrada, que el editor marca como conectada. Las otras entradas toman una variable o una constante, y cada salida que usted necesita se vincula a una variable.

El bloque **RS** es un biestable. Recuerda si lo último que recibió fue una puesta a uno o una puesta a cero.

- **S**, poner, un BOOL. Mientras S es TRUE, la salida Q1 pasa a TRUE.
- **R1**, reiniciar, un BOOL. Mientras R1 es TRUE, Q1 pasa a FALSE, aunque S también sea TRUE.
- **Q1**, un BOOL: el estado que guarda el biestable.

El bloque **SR** hace el mismo trabajo con la prioridad contraria: sus entradas son **S1** y **R**, y cuando las dos son TRUE, gana S1. El dígito 1 marca la entrada que gana.

El bloque **TOF** es un temporizador de retardo a la desconexión. Su salida **Q** sigue a su entrada **IN** cuando IN pasa a ON, y sigue en ON durante el tiempo **PT** después de que IN pasa a OFF. El bloque **TON**, el temporizador de retardo a la conexión, hace lo contrario: su **Q** pasa a ON solo cuando IN lleva en ON el tiempo PT, y pasa a OFF enseguida cuando IN pasa a OFF, lo que vuelve a empezar su cuenta. El bloque **TP** da un pulso: cuando IN sube, su **Q** sigue en ON exactamente el tiempo PT, por mucho que IN siga en ON.

## Ejemplo resuelto

El arco de enjuague de un lavadero de autos rocía un auto con agua limpia cuando el auto se ha detenido debajo. Un sensor, `CarHere`, está en TRUE mientras hay un auto debajo del arco, y la salida `Spray` abre la válvula de agua. Un auto que solo pasa rodando no debe recibir agua, y un auto que se queda más tiempo debe recibir igualmente un solo enjuague de duración fija. El programa declara un bloque TON `Settle` y un bloque TP `Rinse`.

En el peldaño 1 el contacto de `CarHere` alimenta `IN` de `Settle`, cuyo `PT` es `T#300ms`. En el peldaño 2 un contacto lee la salida `Settle.Q` y alimenta `IN` de `Rinse`, cuyo `PT` es `T#800ms`, y la salida `Q` de `Rinse` está vinculada a `Spray`. La salida del primer bloque es la entrada del segundo.

```ld-figure
src: reading/rinse-arch.ld.json
caption: CarHere alimenta el bloque TON Settle; Settle.Q alimenta el bloque TP Rinse, cuya Q maneja Spray
```

Pruébelo en el laboratorio: mantenga `CarHere` un momento, luego manténgalo un segundo o más, y observe `Spray`.

```ld-try
src: reading/rinse-arch.ld.json
inputs:
  - { name: CarHere, kind: push }
outputs: [Spray]
timing: [CarHere, Spray]
caption: Una señal corta no hace nada; un auto que se queda recibe un enjuague de duración fija
```

ZPLC ejecutó este programa con un escenario de tres autos. El primero estuvo debajo del arco desde los {{t:100}} hasta los {{t:1500}} ms. `Spray` estaba en OFF a los {{t:350}} ms, en ON a los {{t:450}} ms y otra vez en OFF a los {{t:1250}} ms, con el auto todavía allí: `Settle` esperó a que el auto se detuviera, y `Rinse` dio un pulso de su propia duración. El segundo auto pasó desde los {{t:2000}} hasta los {{t:2200}} ms, demasiado poco para `Settle`, y `Spray` siguió en OFF. El tercero estuvo desde los {{t:3000}} hasta los {{t:4500}} ms, y `Spray` estaba en ON a los {{t:3350}} ms y en OFF a los {{t:4150}} ms.

```timing
span: 5000
signals:
  - { name: CarHere, edges: [100, 1500, 2000, 2200, 3000, 4500] }
  - { name: Spray, edges: [400, 1200, 3300, 4100] }
marks:
  - { from: 100, to: 400, label: 'Settle' }
  - { from: 400, to: 1200, label: 'Rinse' }
caption: Settle espera a que el auto se detenga, y su salida inicia un enjuague de duración fija
```

## Qué entrada gana

Un biestable decide qué pasa cuando sus dos entradas están en TRUE a la vez. ZPLC ejecutó dos veces una alarma de tanque: el contacto de un interruptor de nivel, `HighLevel`, alimenta la entrada de puesta a uno de un biestable `Alarm`, el pulsador `Ack` está conectado a su entrada de reinicio y su salida está vinculada a una bocina, `Horn`. La primera ejecución usó un bloque RS, la segunda un bloque SR.

| Qué llegó                        | Horn con RS | Horn con SR |
| -------------------------------- | ----------- | ----------- |
| Nada todavía                     | OFF         | OFF         |
| HighLevel un momento             | ON          | ON          |
| Se pulsa Ack                     | OFF         | OFF         |
| HighLevel y Ack en TRUE a la vez | OFF         | ON          |

El interruptor de nivel estuvo en TRUE a los {{t:100}} ms, `Ack` se pulsó a los {{t:1000}} ms y los dos estuvieron en TRUE a la vez a los {{t:2000}} ms. Con SR, `Horn` estaba en ON a los {{t:2050}} ms y seguía en ON a los {{t:3000}} ms. Cuando un reinicio debe ganar siempre, elija el bloque cuyo reinicio gana, RS. Cuando una puesta a uno debe ganar siempre, elija SR.

Qué más mostraron las ejecuciones:

- Un bloque en un peldaño se llama en cada ciclo de escaneo, llegue o no energía al peldaño, así que en la alarma de tanque `Ack` puso a cero el biestable aunque el contacto que precede al bloque estaba abierto.
- Un TOF cuya entrada vuelve a ON antes de que termine su tiempo mantiene su salida en ON sin interrupción, y su tiempo vuelve a empezar desde cero en la siguiente caída de IN.

## Errores comunes

- Elegir SR donde una parada debe ganar. Con los dos pulsadores pulsados a la vez, la máquina arranca o sigue en marcha.
- Manejar la salida desde el biestable con una bobina y esperar la marcha posterior de un temporizador. La bobina pasa a OFF en el mismo ciclo de escaneo que el biestable.
- Alimentar un temporizador con la señal equivocada. Un temporizador cuenta cuánto tiempo lleva en ON su propia entrada, así que solo mide lo que llega a IN.
- No vincular la salida de un bloque a nada, o vincularla a la variable equivocada. El bloque se ejecuta, pero nada cambia en la máquina.
- Usar una misma instancia en dos peldaños. Cada llamada cambia la misma memoria, así que el segundo peldaño deshace lo que hizo el primero.

## Compruebe lo aprendido

```quiz
question: Un bloque RS tiene S y R1 en TRUE en el mismo ciclo de escaneo. ¿Qué vale Q1?
options:
  - { text: 'FALSE', correct: true, feedback: 'Sí. R1 es la entrada que gana en un bloque RS. En la ejecución de la alarma de tanque, HighLevel y Ack en TRUE a la vez dejaron Horn en OFF.' }
  - { text: 'TRUE', feedback: 'Ese es el bloque SR, donde gana S1. En la ejecución con SR, la bocina pasó a ON.' }
  - { text: 'Conserva el valor que tenía', feedback: 'Las dos entradas son TRUE, así que una de ellas decide. En un bloque RS es R1.' }
```

```quiz
question: Un TOF tiene PT T#1s. Su entrada pasa a OFF y vuelve a ON medio segundo después. ¿Qué hace Q?
options:
  - { text: 'Sigue en ON sin interrupción', correct: true, feedback: 'Correcto. Q cae solo cuando IN lleva en OFF todo el tiempo PT.' }
  - { text: 'Pasa a OFF durante medio segundo', feedback: 'La Q de un TOF sigue en ON mientras corre el tiempo.' }
  - { text: 'Pasa a OFF enseguida y vuelve después de un segundo', feedback: 'Eso se parece más a un TON. Un TOF retrasa la caída de Q, no su subida.' }
```

```quiz
question: ¿Por dónde entra en un bloque la energía de un peldaño?
options:
  - { text: 'Por su primera entrada, que el editor marca como conectada', correct: true, feedback: 'Sí. En el arco de enjuague, el contacto de CarHere alimenta IN de Settle, y cada una de las otras entradas toma una variable o una constante.' }
  - { text: 'Por todas las entradas del bloque', feedback: 'Solo una entrada toma el peldaño. Las otras entradas se cablean a una variable o a una constante.' }
  - { text: 'Por su salida', feedback: 'La salida es lo que el bloque devuelve. Se vincula a una variable.' }
```

## Qué hará en la práctica

Una cabina de pintura tiene un pulsador Start, un pulsador Stop y un interruptor de puerta. Su programa declara tres bloques, un biestable, un temporizador de purga y un temporizador de marcha posterior, y una variable interna. El proyecto inicial no tiene ningún peldaño. Usted dibujará los peldaños que hacen funcionar el ventilador de extracción y que dejan llegar la pintura a la pistola solo cuando puede hacerlo, y luego pulsará {{ui:learn.check}}. El escenario dura {{t:5000}} ms: pone en marcha y detiene la cabina varias veces, abre la puerta una vez y pulsa los dos pulsadores a la vez.
