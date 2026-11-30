## Un paso sabe cuánto tiempo lleva activo

Muchas máquinas esperan un tiempo fijo dentro de un paso. Una bocina suena unos segundos antes de que se mueva una prensa, y una mordaza sujeta una pieza antes de que baje el pistón.

En un diagrama funcional secuencial cada paso lleva un reloj de cuánto tiempo lleva activo. Se escribe como el nombre del paso seguido de `.T`, por ejemplo `HOLD.T`. El reloj empieza de cero cada vez que el paso se activa, y vale cero mientras el paso no está activo. Una condición puede compararlo con un tiempo: `HOLD.T >= T#2s` es TRUE cuando el paso lleva dos segundos activo. Un paso temporizado no necesita un bloque temporizador.

La condición de una transición también puede unir el reloj con otra señal, con AND. La transición se activa entonces solo cuando el paso lleva activo el tiempo suficiente y la señal es TRUE.

## Ejemplo resuelto

Una prensa de estampado tiene una mordaza y un pistón. `Start` hace que la mordaza se cierre. Cuando la mordaza ha sujetado la pieza durante 2 s, y solo si `GuardClosed` es TRUE, el pistón baja durante 3 s. Después todo se abre de nuevo.

| De      | A       | Condición                        |
| ------- | ------- | -------------------------------- |
| `IDLE`  | `HOLD`  | `Start`                          |
| `HOLD`  | `PRESS` | `HOLD.T >= T#2s AND GuardClosed` |
| `PRESS` | `IDLE`  | `PRESS.T >= T#3s`                |

La acción de `IDLE` escribe `Clamp` y `Ram` en OFF, la acción de `HOLD` escribe `Clamp` en ON y `Ram` en OFF, y la acción de `PRESS` escribe las dos en ON.

ZPLC ejecutó este diagrama con un ciclo de escaneo de 0,1 s y `GuardClosed` en TRUE todo el tiempo. `Start` se pulsó al segundo 1 durante un ciclo de escaneo: `Clamp` pasó a ON a los 1,1 s y `Ram` a los 3,2 s, 2,1 s después: los 2 s de la condición y un ciclo de escaneo. Las dos pasaron a OFF a los 6,3 s. Un segundo `Start` a los 12 s dio los mismos tiempos: `Clamp` en ON a los 12,1 s, `Ram` en ON a los 14,2 s y las dos en OFF a los 17,3 s. El reloj de `HOLD` y el de `PRESS` empezaron otra vez de cero.

```timing
span: 20000
signals:
  - { name: Start, edges: [1000, 1100, 12000, 12100] }
  - { name: Clamp, edges: [1100, 6300, 12100, 17300] }
  - { name: Ram, edges: [3200, 6300, 14200, 17300] }
marks:
  - { from: 1100, to: 3200, label: HOLD }
  - { from: 3200, to: 6300, label: PRESS }
  - { from: 12100, to: 14200, label: HOLD }
  - { from: 14200, to: 17300, label: PRESS }
caption: El pistón baja cuando la mordaza ha sujetado 2 s, y el segundo ciclo tarda lo mismo
```

En otra ejecución `GuardClosed` no se cerró hasta los 6 s. La parte de tiempo de la condición ya era TRUE desde los 3,1 s, pero la protección no, así que la mordaza siguió sujetando. `Ram` pasó a ON a los 6,1 s, un ciclo de escaneo después de que se cerró la protección, y las dos pasaron a OFF a los 9,2 s.

## Errores comunes

- Leer el reloj del paso equivocado. En una ejecución en que la transición que sale de `HOLD` leía `PRESS.T >= T#2s AND GuardClosed`, `Clamp` pasó a ON a los 1,1 s y siguió en ON, y `Ram` no pasó a ON en 20 s: `PRESS` no estaba activo, así que su reloj seguía en cero.
- Esperar el paso siguiente en el instante exacto. La condición se hace TRUE a los 3,1 s, pero `Ram` muestra su salida a los 3,2 s, un ciclo de escaneo después.
- Esperar que el reloj continúe desde el ciclo anterior. Empieza de cero cada vez que el paso se activa, así que dos ciclos tardan lo mismo.
- Olvidar la otra parte de la condición. Cuando `GuardClosed` se cerró tarde, la mordaza sujetó durante 8,1 s en lugar de 5,2 s.

> [!NOTE]
> Los tiempos de esta página son ejemplos para un ciclo de escaneo rápido. Una prensa real toma sus tiempos de los requisitos de la máquina.

## Compruébelo usted

```quiz
question: En la prensa, la protección está cerrada todo el tiempo y Start se pulsa al segundo 1. ¿Cuándo pasa Ram a ON?
options:
  - { text: 'A los 3,2 s', correct: true, feedback: 'Sí. En la ejecución, Clamp pasó a ON a los 1,1 s y Ram a los 3,2 s: los 2 s de la condición y un ciclo de escaneo.' }
  - { text: 'A los 3,1 s, exactamente 2 s después de la mordaza', feedback: 'La condición se hace TRUE a los 3,1 s, pero el pistón muestra su salida un ciclo de escaneo después, a los 3,2 s.' }
  - { text: 'A los 1,1 s, junto con la mordaza', feedback: 'El pistón espera el reloj de HOLD. En la ejecución, Ram siguió en OFF hasta los 3,2 s.' }
```

```quiz
question: La protección se cierra a los 6 s, cuando la mordaza ya sujetó más de 2 s. ¿Cuándo pasa Ram a ON?
options:
  - { text: 'A los 6,1 s, un ciclo de escaneo después de que se cierra la protección', correct: true, feedback: 'Correcto. El tiempo del paso ya era suficiente, así que decidió la protección. En la ejecución, Ram pasó a ON a los 6,1 s.' }
  - { text: 'A los 3,2 s, porque pasaron 2 s', feedback: 'La condición tiene dos partes unidas con AND. Mientras la protección está abierta, la transición no se activa.' }
  - { text: 'Nunca, porque el tiempo ya pasó', feedback: 'El reloj sigue contando mientras el paso está activo. Ram pasó a ON a los 6,1 s.' }
```

```quiz
question: Por error, la transición que sale de HOLD lee PRESS.T en lugar de HOLD.T. ¿Qué hace el pistón?
options:
  - { text: 'Nunca pasa a ON', correct: true, feedback: 'Sí. PRESS no está activo, así que su reloj vale cero y la condición nunca se hace TRUE. En la ejecución, Ram siguió en OFF durante 20 s.' }
  - { text: 'Pasa a ON de inmediato', feedback: 'La condición necesita que el reloj de PRESS llegue a 2 s, y PRESS no está activo. En la ejecución, Ram siguió en OFF.' }
  - { text: 'Pasa a ON después de 2 s, como antes', feedback: 'El reloj de PRESS no cuenta mientras PRESS no está activo.' }
```

## Qué hará en la práctica

El diagrama de la práctica es una puerta con una bocina de aviso: IDLE, WARN y OPEN. Cuando la bocina lleve {{t:30}} ms sonando, el motor de la puerta debe arrancar un ciclo de escaneo después; el regreso desde OPEN, tras {{t:40}} ms en ese paso, ya está dibujado. Usted hará que el diagrama espere, y luego pulsará {{ui:learn.check}}. `Start` se pulsa a los {{t:10}} ms.
