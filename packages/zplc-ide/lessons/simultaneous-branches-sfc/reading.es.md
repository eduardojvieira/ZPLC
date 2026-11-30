## Varios trabajos a la vez

Algunas máquinas hacen varios trabajos juntos y deben esperar a que todos terminen. Un gabinete esterilizador purga el aire, calienta sus bandejas y enciende una lámpara al mismo tiempo, y empieza su ciclo solo cuando todos los trabajos han terminado.

En una secuencia simple la actividad está en un solo paso. Aquí el diagrama tiene que estar en varios pasos a la vez, y seguir adelante solo cuando todos hayan terminado.

## Iniciar varias ramas y luego unirlas

Un diagrama funcional secuencial tiene dos elementos para esto.

- Una **divergencia simultánea** es una transición que sale de un paso y deja **varios pasos activos a la vez**. Cada uno inicia una **rama**, y las ramas se ejecutan en paralelo. No es una selección: una selección toma como máximo un camino, y una divergencia simultánea los toma todos.
- Una **convergencia** es una transición que sale de **varios pasos**. Solo se examina mientras todos esos pasos están activos. Cuando lo están, y su condición es TRUE, todos terminan juntos y el paso siguiente pasa a estar activo.

Cada rama tiene sus propios pasos y sus propios tiempos. Una rama que termina primero se queda en su último paso y **espera** allí, para que la convergencia pueda verla, mientras las otras ramas siguen.

## Ejemplo resuelto

Un gabinete esterilizador tiene un ventilador, un calentador y una lámpara UV. `Start` inicia tres trabajos juntos: el ventilador purga durante 3 s, el calentador calienta durante 5 s y la lámpara luce durante 4 s. Cuando los tres terminaron y la puerta está cerrada, `Cycle` se enciende durante 2 s.

| De                              | A                      | Condición         |
| ------------------------------- | ---------------------- | ----------------- |
| `IDLE`                          | `PURGE`, `WARM` y `UV` | `Start`           |
| `PURGE`                         | `PURGE_OK`             | `PURGE.T >= T#3s` |
| `WARM`                          | `WARM_OK`              | `WARM.T >= T#5s`  |
| `UV`                            | `UV_OK`                | `UV.T >= T#4s`    |
| `PURGE_OK`, `WARM_OK` y `UV_OK` | `RUN`                  | `DoorClosed`      |
| `RUN`                           | `IDLE`                 | `RUN.T >= T#2s`   |

La acción de `IDLE` escribe OFF en las cuatro salidas. Las acciones de `PURGE`, `WARM` y `UV` encienden `Fan`, `Heater` y `Lamp`. La acción de cada paso `_OK` apaga la salida de su rama, y la acción de `RUN` enciende `Cycle`.

ZPLC ejecutó este diagrama con un ciclo de escaneo de 0,1 s. `Start` se pulsó al segundo 1 durante un ciclo de escaneo, y la puerta se cerró a los 8 s. `Fan`, `Heater` y `Lamp` pasaron a ON a los 1,1 s. Después cada rama terminó a su tiempo: `Fan` pasó a OFF a los 4,2 s, `Lamp` a los 5,2 s y `Heater` a los 6,2 s. `Cycle` no arrancó entonces, porque la puerta seguía abierta. Pasó a ON a los 8,1 s, un ciclo de escaneo después de que la puerta se cerró, y a OFF a los 10,2 s. Las tres ramas permanecieron en sus pasos `_OK` hasta entonces.

```timing
span: 12000
signals:
  - { name: Start, edges: [1000, 1100] }
  - { name: Fan, edges: [1100, 4200] }
  - { name: Lamp, edges: [1100, 5200] }
  - { name: Heater, edges: [1100, 6200] }
  - { name: DoorClosed, edges: [8000] }
  - { name: Cycle, edges: [8100, 10200] }
caption: Cada rama termina a su tiempo, y el ciclo espera a la última rama y a la puerta
```

Con la puerta cerrada desde el principio, `Cycle` pasó a ON a los 6,3 s: un ciclo de escaneo después de que terminó la rama más lenta, `Heater`, y no a los 4,3 s, cuando terminó la primera.

## Errores comunes

- Hacer que la convergencia salga de uno solo de los pasos que esperan. En una ejecución con la puerta cerrada desde el principio, en que salía solo de `PURGE_OK`, `Cycle` pasó a ON a los 4,3 s mientras `Lamp` seguía en ON hasta los 5,2 s y `Heater` hasta los 6,2 s.
- Dejar en el diagrama una rama que no puede terminar. En una ejecución en que la condición de la rama de la lámpara nunca era TRUE, `Fan` y `Heater` pasaron a OFF a los 4,2 s y a los 6,2 s, `Lamp` siguió en ON, y `Cycle` no pasó a ON en 20 s.
- Tomar una divergencia simultánea por una selección. Varias transiciones que salen de un paso hacia pasos distintos son una selección y toman un camino. Una transición que lista varios pasos siguientes los toma todos.

> [!NOTE]
> Las ramas se ejecutan en paralelo, pero el diagrama las revisa un ciclo de escaneo a la vez. Una convergencia se activa en el ciclo de escaneo en que ve todos sus pasos activos y su condición en TRUE, y su paso siguiente muestra sus salidas un ciclo de escaneo después.

## Compruébelo usted

```quiz
question: En el gabinete la puerta está cerrada desde el principio. ¿Cuándo pasa Cycle a ON?
options:
  - { text: 'A los 6,3 s, un ciclo de escaneo después de que termina la rama del calentador', correct: true, feedback: 'Sí. En la ejecución, Heater pasó a OFF a los 6,2 s y Cycle pasó a ON a los 6,3 s.' }
  - { text: 'A los 4,3 s, cuando termina la primera rama', feedback: 'La convergencia espera a las tres ramas. A los 4,3 s el calentador y la lámpara seguían en ON.' }
  - { text: 'A los 1,1 s, junto con los tres trabajos', feedback: 'A los 1,1 s las tres ramas acababan de empezar. Cycle siguió en OFF hasta que todas terminaron.' }
```

```quiz
question: Las tres ramas terminan a los 6,2 s como máximo y la puerta se cierra a los 8 s. ¿Qué pasa con las ramas que terminaron primero?
options:
  - { text: 'Esperan en sus últimos pasos hasta que se cierra la puerta', correct: true, feedback: 'Correcto. En la ejecución, Cycle pasó a ON a los 8,1 s, un ciclo de escaneo después de que se cerró la puerta, así que los tres pasos de espera seguían activos.' }
  - { text: 'Empiezan de nuevo, porque la puerta sigue abierta', feedback: 'Nada en el diagrama devuelve una rama atrás. Los pasos de espera siguen activos.' }
  - { text: 'Terminan, y el ciclo nunca arranca', feedback: 'El ciclo sí arrancó: Cycle pasó a ON a los 8,1 s.' }
```

## Qué hará en la práctica

El diagrama de la práctica inicia una rama de llenado y una de calentamiento a la vez, y cada rama termina a su tiempo, el llenado primero. Falta lo que sigue a las dos ramas. Usted hará que el mezclador arranque solo cuando ambas ramas hayan terminado, y luego pulsará {{ui:learn.check}}. Un ciclo empieza cuando se pulsa `Start` a los {{t:10}} ms.
