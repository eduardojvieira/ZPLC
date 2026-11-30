## Un diagrama es una lista de combinaciones de salidas en un orden seguro

Muchas máquinas muestran una combinación de salidas a la vez: un conjunto de lámparas, una válvula y una bomba, una compuerta y una bocina. Entre dos combinaciones hay un orden, y el orden importa. Una bomba que funciona contra una válvula cerrada se daña, así que la válvula debe abrirse antes de que la bomba arranque y cerrarse después de que la bomba se detenga.

En un diagrama funcional secuencial, como en la lección sobre pasos, cada combinación es un **paso**, la **acción** del paso escribe la combinación, y las **transiciones** son la única vía de un paso al siguiente. El diagrama es, por tanto, la lista de combinaciones de la máquina, en el orden en que la máquina las recorre. Para comprobar que el orden es seguro no se lee código: se leen los pasos y las flechas entre ellos.

## Dos preguntas para cada paso

Lea un diagrama paso por paso y hágase dos preguntas.

- **¿Qué muestra este paso?** Su acción debería escribir todas las salidas de la máquina, de modo que el paso sea exactamente una combinación y no dependa del paso anterior.
- **¿Qué termina este paso?** Su transición contiene una condición, y la condición es cualquier expresión que sea TRUE o FALSE. Puede usar el reloj del paso, `nombre_del_paso.T`, como en la lección sobre pasos, y puede usar una entrada, o ambas cosas.

Un paso que nada termina permanece activo para siempre, y su acción sigue escribiendo la misma combinación.

Un paso no dura exactamente el tiempo de su condición. La condición se comprueba una vez por ciclo de escaneo, y el paso siguiente empieza un ciclo de escaneo después de que sea TRUE.

## Ejemplo resuelto

Una estación de bombeo riega una parcela. `ValveA` abre la válvula de la parcela y `Pump` arranca la bomba. La válvula debe estar abierta siempre que la bomba funcione. El ciclo espera, abre la válvula, hace funcionar la bomba, detiene la bomba y solo entonces cierra la válvula.

| Paso                    | `ValveA` | `Pump` | Termina cuando    |
| ----------------------- | -------- | ------ | ----------------- |
| `IDLE`, el paso inicial | OFF      | OFF    | `IDLE.T >= T#2s`  |
| `PRIME`                 | ON       | OFF    | `PRIME.T >= T#1s` |
| `WATER`                 | ON       | ON     | `WATER.T >= T#3s` |
| `DRAIN`                 | ON       | OFF    | `DRAIN.T >= T#1s` |

Cada acción escribe las dos salidas. Los pasos siguen el orden de la tabla, y `DRAIN` vuelve a `IDLE`. El orden mantiene la bomba detrás de la válvula: ningún paso enciende la bomba con la válvula apagada, y ninguna transición salta de `WATER` a `IDLE`.

ZPLC ejecutó este diagrama con un ciclo de escaneo de 0,1 s, durante 12 s. `ValveA` pasó a ON a los 2,1 s, así que `IDLE` duró 2,1 s: sus 2 s y un ciclo de escaneo. `Pump` pasó a ON a los 3,2 s, 1,1 s después de la válvula, y a OFF a los 6,3 s, tras 3,1 s de `WATER`. `ValveA` pasó a OFF a los 7,4 s, 1,1 s después de la bomba. `Pump` nunca estuvo en ON mientras `ValveA` estaba en OFF.

```timing
span: 8000
signals:
  - { name: IDLE, edges: [0, 2100, 7400] }
  - { name: PRIME, edges: [2100, 3200] }
  - { name: WATER, edges: [3200, 6300] }
  - { name: DRAIN, edges: [6300, 7400] }
  - { name: ValveA, edges: [2100, 7400] }
  - { name: Pump, edges: [3200, 6300] }
caption: La válvula se abre antes de que arranque la bomba y se cierra después de que se detiene
```

En una segunda ejecución faltaba la transición que sale de `WATER`. `Pump` pasó a ON a los 3,2 s y siguió en ON hasta el final de la ejecución, a los 12 s.

## Errores comunes

- Dejar un paso sin salida. El diagrama se detiene allí, con la combinación de ese paso todavía encendida. En la segunda ejecución del ejemplo la bomba nunca se detuvo.
- Escribir en una acción solo las salidas que cambian. Las salidas que no escribe conservan el valor del paso anterior, y el paso deja de ser una sola combinación.
- Unir dos pasos cuyas combinaciones no deben seguirse. Ponga entre ellos un paso que muestre una combinación segura.
- Contar un paso temporizado como exactamente su tiempo. Dura su tiempo y un ciclo de escaneo más: `PRIME.T >= T#1s` mantuvo la válvula abierta 1,1 s antes de que arrancara la bomba, con un ciclo de escaneo de 0,1 s.

> [!NOTE]
> Un diagrama hace fácil leer el orden de una máquina. Un escenario muestra que el orden se mantuvo en las situaciones que ejecutó, y nada más.

## Compruébelo usted

```quiz
question: En la estación de bombeo, ¿cuánto tiempo está abierta la válvula antes de que arranque la bomba?
options:
  - { text: '1,1 s: el segundo de PRIME y un ciclo de escaneo', correct: true, feedback: 'Sí. En la ejecución ValveA pasó a ON a los 2,1 s y Pump a los 3,2 s.' }
  - { text: 'Exactamente 1 s, el tiempo de la condición', feedback: 'El paso dura su tiempo y un ciclo de escaneo más. En la ejecución la diferencia fue de 1,1 s.' }
  - { text: '2,1 s, lo que duró IDLE', feedback: 'La válvula se abre cuando IDLE termina. 2,1 s es lo que duró IDLE, no el tiempo que la válvula estuvo abierta antes de que arrancara la bomba.' }
```

```quiz
question: En la estación de bombeo falta la transición que sale de WATER. ¿Qué hace Pump?
options:
  - { text: 'Sigue en ON para siempre, porque nada termina WATER', correct: true, feedback: 'Correcto. En la ejecución sin esa transición, Pump pasó a ON a los 3,2 s y siguió en ON hasta el final de la ejecución, a los 12 s.' }
  - { text: 'Pasa a OFF después de 3 s, el tiempo de la condición de WATER', feedback: 'El tiempo pertenece a la transición que falta. Sin la transición nada lo lee, así que el paso nunca se abandona.' }
  - { text: 'Pasa a OFF cuando termina DRAIN', feedback: 'A DRAIN solo se llega por la transición que falta, así que nunca pasa a estar activo.' }
```

## Qué hará en la práctica

El diagrama de la práctica tiene un paso por cada fase del cruce, y sus transiciones temporizadas están dibujadas. Usted hará que el cruce recorra su secuencia de lámparas cuando la planta active PedRequest a los {{t:10}} ms, y después pulsará {{ui:learn.check}}. El escenario comprueba las lámparas a los {{t:0}}, {{t:20}}, {{t:40}}, {{t:60}}, {{t:90}} y {{t:110}} ms, y que WALK nunca se muestre con una lámpara verde.
