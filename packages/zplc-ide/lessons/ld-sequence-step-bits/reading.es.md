## Para qué sirve

Muchas máquinas no hacen todo a la vez. Hacen una cosa, luego la siguiente y luego la siguiente. Un autolavado enjabona el auto, luego lo enjuaga y luego lo seca. Una lavadora llena, lava, drena y centrifuga. Una línea de embotellado llena, tapa y etiqueta. Cada una es una **secuencia**: una lista de **pasos** que ocurren uno tras otro, en un orden fijo.

Un PLC es muy bueno para las secuencias, y la forma habitual de escribir una se llama **bits de paso**. Esta página los explica desde cero. Al final usted ampliará la secuencia de un tanque que llena, mezcla y vacía.

## La idea: un bit por paso

Un **bit** es una variable que está en ON (`TRUE`) o en OFF (`FALSE`). Un **bit de paso** es un bit que significa "la máquina está en este paso ahora mismo".

Piense en un juego de mesa con una sola ficha. La ficha está en exactamente una casilla. Para avanzar, se levanta la ficha y se coloca en la casilla siguiente. Los bits de paso son las casillas, y la ficha es el bit que está en ON. De esta imagen sale la regla más importante de una secuencia:

> [!NOTE]
> **Exactamente un bit de paso está en ON a la vez.** Si hay dos en ON, la máquina está en dos lugares a la vez y algo anda mal.

Cada paso hace su trabajo manejando salidas. En un autolavado, el paso de jabón enciende el rociador de jabón. La salida es simplemente una copia del bit de paso, así que cuando el paso termina, el rociador se detiene solo.

## Cómo termina un paso: la transición

El cambio de un paso al siguiente se llama **transición**. Una transición tiene una **condición**: algo que debe cumplirse para que el cambio ocurra. La condición suele ser que termine un temporizador (el jabón corrió el tiempo suficiente), un sensor (el tanque está lleno) o un pulsador.

En escalera, una transición se escribe como dos peldaños pequeños con la misma condición:

1. un peldaño **activa** (set) el bit del paso siguiente;
2. un peldaño **desactiva** (reset) el bit del paso actual.

Una bobina **set** pone su bit en ON y lo deja así, incluso después de que desaparece la energía que llegó a ella. Una bobina **reset** lo pone en OFF y lo deja así. Como ambos peldaños usan la misma condición, las dos acciones ocurren en el mismo ciclo, y la ficha se levanta y se coloca en el mismo instante.

```ld-figure
src: reading/car-wash.ld.json
rung: 2
caption: De jabón a enjuague, parte 1. Cuando el paso de jabón está activo y su temporizador terminó, se activa el paso de enjuague.
```

```ld-figure
src: reading/car-wash.ld.json
rung: 3
caption: De jabón a enjuague, parte 2. La misma condición desactiva el paso de jabón.
```

Si olvida el segundo peldaño, el paso de jabón nunca termina. El rociador seguiría funcionando mientras empieza el enjuague, y habría dos bits de paso en ON a la vez.

## El temporizador dentro de un paso

¿Cómo sabe un paso que su tiempo terminó? Con un temporizador. Un **TON** (temporizador con retardo a la conexión) pone su salida `Q` en ON cuando su entrada lleva en ON el tiempo `PT`, el **valor preestablecido**. Aquí la entrada de cada temporizador es el propio bit de paso. Mientras el paso de jabón está activo, `SoapTimer` corre. Cuando el paso termina, el temporizador se corta y vuelve a empezar desde cero la vez siguiente.

Por eso un bit de paso es tan cómodo: arranca el temporizador, maneja la salida y lo desactiva la transición, todo con el mismo nombre.

## Cómo se inicia la secuencia

Algo debe poner la ficha en la primera casilla. Un peldaño de arranque lo hace: cuando se pulsa `Go` **y ningún paso está activo**, se activa el primer bit de paso. La parte "ningún paso está activo", escrita con contactos normalmente cerrados, es lo que impide que una segunda pulsación inicie otra secuencia en medio de la primera. Un contacto normalmente cerrado conduce mientras su bit está en OFF.

## Pruébelo

Pulse y suelte `Go`. Observe el rociador de jabón durante dos segundos y luego el de enjuague durante dos segundos. Pulse `Go` otra vez en medio del paso de jabón y vea que no cambia nada.

```ld-try
src: reading/car-wash.ld.json
inputs:
  - { name: Go, kind: push }
outputs: [Soap, Rinse]
timing: [Go, Soap, Rinse]
caption: Pulse Go una vez y luego púlselo otra vez mientras el rociador de jabón está en ON.
```

## Qué pasa con el tiempo

Cada temporizador tiene un valor preestablecido de `T#2s`. Al pulsar `Go`, el paso de jabón empieza y dura `T#2s`. En el mismo ciclo en que termina el tiempo de jabón, el paso de enjuague pasa a ON y el de jabón pasa a OFF. No hay hueco ni solapamiento.

ZPLC ejecutó este programa con un ciclo de escaneo de 0,01 s. `Go` se pulsó a los 0,5 s, y `Soap` pasó a ON en el mismo ciclo de escaneo. A los 2,51 s, `Soap` pasó a OFF y `Rinse` pasó a ON en el mismo ciclo de escaneo, y `Rinse` pasó a OFF a los 4,52 s. Una segunda pulsación de `Go` a los 1,5 s, en medio del paso de jabón, no cambió nada.

```timing
span: 6000
signals:
  - { name: Go, edges: [500, 1000] }
  - { name: Soap, edges: [500, 2510] }
  - { name: Rinse, edges: [2510, 4520] }
marks:
  - { from: 500, to: 2510, label: SoapTimer }
  - { from: 2510, to: 4520, label: RinseTimer }
caption: El jabón y el enjuague se suceden. Go se puede soltar enseguida, porque el bit de paso sostiene la secuencia.
```

Observe que `Go` se suelta mucho antes de que termine el paso de jabón. El bit de paso recuerda que la secuencia está en marcha, así que no hace falta mantener presionado el pulsador.

## Ejemplo resuelto

Siga la ficha durante un lavado completo del lavadero de arriba. ZPLC ejecuta los ocho peldaños de arriba abajo en cada ciclo de escaneo: el peldaño 1 inicia el lavado, los peldaños 2 y 3 pasan del jabón al enjuague, el peldaño 4 termina el enjuague, los peldaños 5 y 6 son los temporizadores y los peldaños 7 y 8 accionan los rociadores. Los tiempos son los de la ejecución mostrada arriba.

| Tiempo | Qué pasa en el ciclo de escaneo                                                                                                                                          | `StepSoap` | `StepRinse` | `Soap` | `Rinse` |
| ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------- | ----------- | ------ | ------- |
| antes  | Ningún bit de paso está en ON, así que los peldaños 7 y 8 mantienen apagados los dos rociadores.                                                                         | OFF        | OFF         | OFF    | OFF     |
| 0,5 s  | Se pulsa `Go` y los dos contactos normalmente cerrados del peldaño 1 conducen: activa `StepSoap`. El peldaño 7, más abajo en el mismo ciclo de escaneo, enciende `Soap`. | ON         | OFF         | ON     | OFF     |
| 1,5 s  | Se vuelve a pulsar `Go`. El contacto normalmente cerrado de `StepSoap` está abierto, así que el peldaño 1 no hace nada.                                                  | ON         | OFF         | ON     | OFF     |
| 2,51 s | `SoapTimer.Q` está en ON. El peldaño 2 activa `StepRinse` y el peldaño 3 desactiva `StepSoap`. Después los peldaños 7 y 8 apagan `Soap` y encienden `Rinse`.             | OFF        | ON          | OFF    | ON      |
| 4,52 s | `RinseTimer.Q` está en ON. El peldaño 4 desactiva `StepRinse` y no activa ningún otro paso: el lavado terminó.                                                           | OFF        | OFF         | OFF    | OFF     |

```ld-figure
src: reading/car-wash.ld.json
rung: 4
caption: El último paso termina solo con una desactivación. Después no queda ningún paso activo, así que el peldaño 1 puede iniciar otro lavado.
```

Lea cada fila con la regla de la ficha. Antes de los 0,5 s y después de los 4,52 s ningún bit de paso está en ON: la máquina está en reposo y espera a `Go`. En todas las demás filas hay exactamente un bit de paso en ON. En la fila de los 2,51 s los dos peldaños de transición actúan en el mismo ciclo de escaneo, así que las salidas escritas debajo de ellos nunca ven los dos pasos en ON.

## Errores comunes

> [!WARNING]
> Dos bits de paso en ON a la vez es el error clásico de las secuencias. En una ejecución del lavadero sin el peldaño que desactiva el paso de jabón, `Soap` y `Rinse` estuvieron en ON a la vez desde los 2,51 s, y `Soap` nunca pasó a OFF. En otra ejecución, en que el peldaño de arranque no comprobaba que no hubiera un paso activo y `Go` siguió pulsado, los dos volvieron a estar en ON a la vez desde los 2,52 s.

- Escribir la condición de la transición sin el bit de paso. La transición deja entonces de depender de qué paso está activo.
- Manejar una salida directamente desde un temporizador en lugar de desde el bit de paso. En una ejecución en que `Soap` seguía a `SoapTimer.Q`, el rociador estuvo en ON durante un ciclo de escaneo, a los 2,5 s, y no durante los dos segundos del paso.
- Poner los peldaños de salida antes de los de transición. En una ejecución con ellos primero, `Soap` pasó a ON a los 0,51 s en lugar de a los 0,5 s, y `Rinse` a los 2,52 s en lugar de a los 2,51 s: las salidas mostraron los pasos del ciclo de escaneo anterior. Póngalos después.

> [!WARNING]
> Una secuencia no es una función de seguridad. Una parada de emergencia se cablea en hardware y nunca depende del programa del PLC, y ZPLC no hace ninguna afirmación de seguridad. Una máquina real también necesita una forma de detener y reiniciar la secuencia con seguridad.

## Compruebe lo aprendido

```quiz
question: El paso de jabón está activo y su temporizador acaba de terminar. Una transición tiene un peldaño set para el paso de enjuague pero ningún peldaño reset para el paso de jabón. ¿Qué ocurre?
options:
  - { text: 'Ambos pasos quedan en ON a la vez.', correct: true, feedback: 'Correcto. Nada pone en OFF el bit de jabón, así que la ficha está en dos casillas.' }
  - { text: 'El paso de enjuague nunca empieza.', feedback: 'Sí empieza, porque su peldaño set funciona. El problema es que el paso de jabón no termina.' }
  - { text: 'El programa se niega a ejecutarse.', feedback: 'El programa es válido. Es un error de lógica, así que se ejecuta y se comporta mal.' }
```

```quiz
question: ¿Por qué se puede soltar Go pronto sin detener la secuencia?
options:
  - { text: 'El bit de paso recuerda que la secuencia está en marcha.', correct: true, feedback: 'Correcto. Una bobina set mantiene su bit en ON después de que desaparece la energía que lo activó.' }
  - { text: 'El temporizador mantiene presionado el pulsador.', feedback: 'Un temporizador no actúa sobre las entradas. Solo mide el tiempo de su propia entrada.' }
```

## Lo que hará en la práctica

En la práctica recibe un tanque con tres pasos: llenado, mezcla y vaciado, cada uno con su bit de paso y su temporizador. La transición de llenado a mezcla está escrita y falta la de mezcla a vaciado. Usted hará que la secuencia pase de la mezcla al vaciado, y luego comprobará que las tres salidas nunca se solapan.
