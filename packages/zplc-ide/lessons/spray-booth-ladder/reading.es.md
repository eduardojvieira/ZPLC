## Una máquina hecha de bloques

Muchas máquinas son unos pocos trabajos pequeños que funcionan juntos: algo recuerda que la máquina se encendió, algo espera antes de que pueda empezar un paso y algo mantiene un motor girando un rato después de que la máquina se detiene. Cada uno de esos trabajos ya está escrito como un bloque de función estándar. Su programa declara una instancia de cada bloque que necesita, coloca cada instancia en un peldaño y cablea los pines del bloque a las señales de la máquina.

Usted ya usó bloques de a uno: un TON en la lección de temporizadores, un CTUD para el estacionamiento, su propio bloque para dos bombas. Esta página trata del paso siguiente: varios bloques en un mismo programa, donde la salida de un bloque alimenta la entrada de otro.

## Tres bloques estándar y sus pines

Una declaración como `Hood : RS` crea una instancia, un bloque con una memoria propia. En un peldaño, la energía que llega al bloque entra por su primera entrada, que el editor marca como conectada. Las otras entradas toman una variable o una constante, y cada salida que usted necesita se vincula a una variable.

El bloque **RS** es un biestable. Recuerda si lo último que recibió fue una puesta a uno o una puesta a cero.

- **S**, poner, un BOOL. Mientras S es TRUE, la salida Q1 pasa a TRUE.
- **R1**, reiniciar, un BOOL. Mientras R1 es TRUE, Q1 pasa a FALSE, aunque S también sea TRUE.
- **Q1**, un BOOL: el estado que guarda el biestable.

El bloque **SR** hace el mismo trabajo con la prioridad contraria: sus entradas son **S1** y **R**, y cuando las dos son TRUE, gana S1. El dígito 1 marca la entrada que gana.

El bloque **TOF** es un temporizador de retardo a la desconexión. Su salida **Q** sigue a su entrada **IN** cuando IN pasa a ON, y sigue en ON durante el tiempo **PT** después de que IN pasa a OFF. El bloque **TON**, el temporizador de retardo a la conexión, hace lo contrario: su **Q** pasa a ON solo cuando IN lleva en ON el tiempo PT, y pasa a OFF enseguida cuando IN pasa a OFF, lo que vuelve a empezar su cuenta.

## Ejemplo resuelto

Una campana extractora de cocina tiene dos pulsadores, `HoodOn` y `HoodOff`, y una salida, `Motor`. La campana debe seguir en marcha después de soltar `HoodOn`, y el motor debe seguir girando un segundo después de pulsar `HoodOff`, para despejar el aire del conducto. El programa declara un bloque RS `Hood`, un bloque TOF `AfterRun` y una variable `HoodRun`.

En el peldaño 1 el contacto de `HoodOn` alimenta `S` de `Hood`, `R1` está conectada a `HoodOff` y la salida `Q1` está vinculada a `HoodRun`. En el peldaño 2 el contacto de `HoodRun` alimenta `IN` de `AfterRun`, `PT` es `T#1s` y la salida `Q` está vinculada a `Motor`. La variable lleva el estado del primer bloque al peldaño del segundo.

```ld-figure
src: reading/extractor-hood.ld.json
caption: HoodOn pone a uno el bloque RS Hood y HoodOff lo pone a cero; HoodRun alimenta el bloque TOF AfterRun, cuya Q maneja Motor
```

Pruébelo en el laboratorio: pulse `HoodOn`, luego `HoodOff`, y observe cómo `Motor` sigue en ON un segundo.

```ld-try
src: reading/extractor-hood.ld.json
inputs:
  - { name: HoodOn, kind: push }
  - { name: HoodOff, kind: push }
outputs: [Motor]
timing: [HoodOn, HoodOff, Motor]
caption: HoodOff detiene la campana, y el motor gira un segundo más
```

ZPLC ejecutó este programa con un escenario que pulsó `HoodOn` a los {{t:100}} ms y `HoodOff` a los {{t:1500}} ms, cada uno durante {{t:100}} ms. `Motor` pasó a ON a los {{t:100}} ms y seguía en ON a los {{t:1450}} ms, mucho después de soltar el pulsador: el biestable mantuvo la campana. Seguía en ON a los {{t:2450}} ms y estaba en OFF a los {{t:2550}} ms, un segundo después de la pulsación de `HoodOff`. A los {{t:3000}} ms el escenario pulsó los dos pulsadores a la vez, y `Motor` siguió en OFF.

```timing
span: 4000
signals:
  - { name: HoodOn, edges: [100, 200, 3000, 3100] }
  - { name: HoodOff, edges: [1500, 1600, 3000, 3100] }
  - { name: HoodRun, edges: [100, 1500] }
  - { name: Motor, edges: [100, 2500] }
marks:
  - { from: 1500, to: 2500, label: 'AfterRun' }
caption: El biestable mantiene la campana hasta HoodOff; el TOF mantiene el motor girando un segundo más
```

## Qué entrada gana

El mismo programa se ejecutó una segunda vez con un bloque SR en lugar del bloque RS, `S1` cableada como `S` y `R` como `R1`. Todo fue igual hasta los {{t:3000}} ms:

| Qué llegó                            | Motor con RS | Motor con SR |
| ------------------------------------ | ------------ | ------------ |
| Nada todavía                         | OFF          | OFF          |
| Se pulsa HoodOn                      | ON           | ON           |
| Se pulsa HoodOff, un segundo después | OFF          | OFF          |
| Se pulsan HoodOn y HoodOff a la vez  | OFF          | ON           |

Con SR la pulsación de los dos pulsadores encendió la campana, y `Motor` seguía en ON a los {{t:4100}} ms. Cuando una parada debe ganar siempre, elija el bloque cuyo reinicio gana, RS. Cuando un arranque debe ganar siempre, elija SR.

Qué más mostraron las ejecuciones:

- Un bloque en un peldaño se llama en cada ciclo de escaneo, llegue o no energía al peldaño, así que `R1` pone a cero el biestable aunque el contacto que precede al bloque esté abierto.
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
  - { text: 'FALSE', correct: true, feedback: 'Sí. R1 es la entrada que gana en un bloque RS. En la ejecución de la campana, la pulsación de los dos pulsadores dejó Motor en OFF.' }
  - { text: 'TRUE', feedback: 'Ese es el bloque SR, donde gana S1. En la ejecución con SR, la campana se encendió.' }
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
  - { text: 'Por su primera entrada, que el editor marca como conectada', correct: true, feedback: 'Sí. En la campana, el contacto de HoodOn alimenta S, y cada una de las otras entradas toma una variable o una constante.' }
  - { text: 'Por todas las entradas del bloque', feedback: 'Solo una entrada toma el peldaño. Las otras entradas se cablean a una variable o a una constante.' }
  - { text: 'Por su salida', feedback: 'La salida es lo que el bloque devuelve. Se vincula a una variable.' }
```

## Qué hará en la práctica

Una cabina de pintura tiene un pulsador Start, un pulsador Stop y un interruptor de puerta. Su programa declara tres bloques, un biestable, un temporizador de purga y un temporizador de marcha posterior, y una variable interna. El proyecto inicial no tiene ningún peldaño. Usted dibujará los peldaños que hacen funcionar el ventilador de extracción y que dejan llegar la pintura a la pistola solo cuando puede hacerlo, y luego pulsará {{ui:learn.check}}. El escenario dura {{t:5000}} ms: pone en marcha y detiene la cabina varias veces, abre la puerta una vez y pulsa los dos pulsadores a la vez.
