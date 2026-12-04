## De una lista de pasos a un programa

En la lección sobre los bits de paso la secuencia estaba casi escrita: usted agregó una transición a un programa que ya tenía todos los demás peldaños. En una máquina se empieza por el otro extremo. Alguien le dice qué hace la máquina, paso a paso, y usted recibe una lista de nombres declarados: las entradas, las salidas, un bit de paso por cada paso y un temporizador por cada paso temporizado. Los peldaños los escribe usted.

Una secuencia escrita con bits de paso tiene siempre los mismos tipos de peldaños, así que puede planificarla antes de dibujar nada:

- **Un peldaño de inicio.** La condición de inicio y un contacto normalmente cerrado de cada bit de paso, para que solo pueda empezar desde el estado de reposo, y una bobina de activación (set) sobre el primer bit de paso.
- **Dos peldaños por cada transición.** El bit del paso actual y la condición que lo termina, una vez con una bobina de activación sobre el bit del paso siguiente y otra vez con una bobina de desactivación (reset) sobre el actual. El peldaño de activación va primero, para que el paso siguiente ya esté activo cuando el actual se desactiva.
- **Un peldaño que termina el último paso.** Su bit de paso y su condición, con una bobina de desactivación: la máquina vuelve al reposo.
- **Un peldaño de temporizador por cada paso temporizado.** El bit de paso delante de un TON. El temporizador corre solo mientras su paso está activo, así que empieza desde cero cada vez que el paso comienza, y su `Q` es la condición de la transición.
- **Un peldaño por cada salida.** El bit de paso, o los bits de paso, en que la salida debe estar en ON, y una bobina simple sobre la salida.

Un paso no necesita una salida. Una máquina que espera, a que una pieza se enfríe o a que el agua escurra, tiene un paso en el que no se conmuta nada: su bit de paso y su temporizador siguen ahí, y el paso siguiente llega solo cuando se cumple su tiempo.

## Ejemplo resuelto

Una cafetera tiene un paso de molienda y un paso de preparación. El pulsador `Order` inicia una taza, pero solo mientras el sensor de taza `CupPresent` ve una taza bajo el surtidor. El molino funciona dos segundos y después la bomba funciona tres. Si alguien retira la taza mientras funciona la bomba, la preparación debe terminar de inmediato.

La lista de peldaños sigue el plan anterior: un peldaño de inicio con `Order` y `CupPresent`, dos peldaños para el cambio de molienda a preparación, un peldaño que termina el paso de preparación, dos peldaños de temporizador y dos peldaños de salida. El peldaño que termina el paso de preparación tiene dos maneras de desactivar `StepBrew`: se cumplió el tiempo, o la taza ya no está.

```ld-figure
src: reading/coffee-machine.ld.json
caption: StepGrind y StepBrew manejan el molino y la bomba; el peldaño 4 termina la preparación por su tiempo o por un contacto normalmente cerrado de CupPresent en una rama paralela
```

Pruébelo en el laboratorio: pulse `Order` sin taza, después active `CupPresent` y pulse `Order` otra vez. Pulse `Order` mientras funciona el molino, y retire la taza mientras funciona la bomba.

```ld-try
src: reading/coffee-machine.ld.json
inputs:
  - { name: Order, kind: push }
  - { name: CupPresent, kind: switch }
outputs: [Grinder, Pump]
timing: [Order, CupPresent, Grinder, Pump]
caption: Order inicia una taza solo cuando hay una taza en su lugar; retirar la taza termina la preparación
```

ZPLC ejecutó este programa con un escenario de trece segundos. La pulsación de `Order` a los 0,5 s no hizo nada, porque todavía no había ninguna taza. La taza llegó en el segundo 1, y la pulsación de los 1,5 s empezó la molienda. La pulsación de los 2,5 s llegó mientras funcionaba el molino y no cambió nada. El molino pasó a OFF y la bomba a ON en el mismo ciclo de escaneo, a los 3,51 s, y la bomba pasó a OFF a los 6,52 s, tres segundos después. Se pidió una segunda taza a los 7,5 s. Su bomba pasó a ON a los 9,51 s, y cuando se retiró la taza a los 11 s, la bomba pasó a OFF en ese ciclo de escaneo.

```timing
span: 12000
signals:
  - { name: Order, edges: [500, 600, 1500, 1600, 2500, 2600, 7500, 7600] }
  - { name: CupPresent, edges: [1000, 11000] }
  - { name: Grinder, edges: [1500, 3510, 7500, 9510] }
  - { name: Pump, edges: [3510, 6520, 9510, 11000] }
marks:
  - { from: 1500, to: 6520, label: 'StepGrind → StepBrew' }
  - { from: 9510, to: 11000, label: 'CupPresent → OFF' }
caption: La primera taza recorre los dos pasos hasta el final; la segunda preparación termina cuando se retira la taza
```

## Una bobina de activación y una de desactivación

ZPLC acepta una bobina de activación y una bobina de desactivación para la misma variable, en dos peldaños distintos. Una segunda bobina de activación, o una segunda bobina de desactivación, sobre un bit de paso se rechaza con el mensaje `Multiple writers target`. Así que cuando un paso puede terminar de más de una manera, las maneras no reciben un peldaño cada una: son caminos paralelos delante de la única bobina de desactivación de ese paso, como el tiempo y la taza en el peldaño 4 de la cafetera.

## Errores comunes

- Poner el peldaño de desactivación de una transición antes que su peldaño de activación. El bit de paso ya está desactivado cuando el peldaño de activación lo lee, así que el paso siguiente nunca empieza y la secuencia se detiene.
- Dejar un bit de paso fuera del peldaño de inicio. Una pulsación durante ese paso inicia el primer paso junto a él, y hay dos pasos activos a la vez.
- Hacer correr un temporizador desde el pulsador en lugar de desde su bit de paso. El temporizador corre entonces solo mientras se mantiene el pulsador, y el paso nunca termina por su tiempo.
- Terminar un paso en un segundo peldaño con una segunda bobina de desactivación. ZPLC lo rechaza: la segunda manera va en una rama paralela del mismo peldaño.
- Olvidar un paso que no tiene salida. Mirar solo las salidas no muestra que su bit de paso sigue activo.

## Compruébelo usted

```quiz
question: Una secuencia tiene tres pasos, cada uno con un tiempo. ¿Cuántos peldaños necesita para el inicio, las transiciones y el final del último paso?
options:
  - { text: 'Seis: un peldaño de inicio, dos peldaños por cada una de las dos transiciones y un peldaño que termina el último paso', correct: true, feedback: 'Sí. Después vienen un peldaño de temporizador por cada paso y un peldaño por cada salida.' }
  - { text: 'Tres: un peldaño por cada paso', feedback: 'Cada cambio de un paso al siguiente necesita un peldaño de activación y uno de desactivación.' }
  - { text: 'Cuatro: un peldaño de inicio y un peldaño por cada paso', feedback: 'Un bit de paso que se activa también debe desactivarse, en un peldaño propio.' }
```

```quiz
question: En la cafetera, la taza se retira mientras funciona el molino. ¿Qué ocurre con el programa de la figura?
options:
  - { text: 'La molienda sigue, y el paso de preparación empieza y termina en el mismo ciclo de escaneo', correct: true, feedback: 'Correcto. Solo el peldaño de desactivación de StepBrew lee CupPresent. Cuando se cumple el tiempo de molienda, el peldaño 2 activa StepBrew y el peldaño 4 lo desactiva enseguida, así que la bomba nunca funciona.' }
  - { text: 'El molino se detiene de inmediato', feedback: 'Ningún peldaño que desactiva StepGrind lee CupPresent.' }
  - { text: 'La bomba funciona tres segundos', feedback: 'El peldaño 4 desactiva StepBrew en cada ciclo de escaneo mientras no hay taza.' }
```

```quiz
question: ¿Por qué el peldaño de activación de una transición va antes que su peldaño de desactivación?
options:
  - { text: 'Para que el peldaño de activación todavía lea el bit del paso actual como activo', correct: true, feedback: 'Sí. Si el peldaño de desactivación fuera primero, el peldaño de activación leería el bit de paso desactivado y el paso siguiente nunca empezaría.' }
  - { text: 'Porque ZPLC rechaza una bobina de desactivación encima de una de activación', feedback: 'ZPLC las acepta en cualquier orden; el orden cambia lo que lee el segundo peldaño.' }
  - { text: 'No importa en qué orden estén', feedback: 'Los peldaños se ejecutan de arriba hacia abajo, así que el segundo lee lo que escribió el primero.' }
```

## Qué hará en la práctica

Una lavadora de piezas lava, deja escurrir el agua y seca. El proyecto inicial declara los pulsadores Start y Stop, las salidas SprayPump y DryFan, tres bits de paso y tres temporizadores, y no tiene ningún peldaño. Usted escribirá toda la secuencia, decidirá cómo llega una pulsación de Stop a cada paso y después pulsará {{ui:learn.check}}. El escenario dura {{t:3400}} ms: ejecuta cuatro ciclos, pulsa Start durante un lavado, un escurrido y un secado, y pulsa Stop durante un lavado, un escurrido y un secado.
