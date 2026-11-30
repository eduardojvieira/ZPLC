## Un camino entre varios

En una secuencia simple, una sola transición sale de cada paso. Algunas máquinas tienen que elegir: desde un paso el trabajo puede ir a pasos siguientes distintos, según lo que la máquina detecta. Un montacargas que espera una llamada baja si la llamada viene del piso inferior y sube si viene del piso superior.

En un diagrama funcional secuencial, esa elección se dibuja como varias transiciones que salen del mismo paso, cada una hacia un paso distinto. Se llama **divergencia de selección**. El diagrama toma **como máximo una** de ellas en cada ciclo de escaneo: la primera cuya condición es TRUE, y las demás no se activan.

## Cuando dos condiciones son TRUE a la vez

Las condiciones de las transiciones pueden superponerse, y entonces dos de ellas son TRUE en el mismo ciclo de escaneo. El diagrama necesita una regla para elegir, y la regla es la **prioridad** de cada transición: un número guardado con ella en el archivo del diagrama. El dibujo no lo muestra. La transición con el **número más bajo** se comprueba primero. Si su condición es TRUE, se activa, y las demás que salen del mismo paso no se activan en ese ciclo de escaneo.

Cuando las transiciones no llevan número, decide el orden en que están guardadas en el archivo del diagrama, y también cuando dos números son iguales. Un número expresa la regla junto a su transición, en lugar de dejarla al orden del archivo.

Una transición que no se activa no se guarda para después. Cuando el diagrama vuelve al primer paso, mira las condiciones tal como están en ese ciclo de escaneo.

## Ejemplo resuelto

Un montacargas funciona entre dos pisos. `Call1` es TRUE mientras alguien pulsa el pulsador de llamada del piso inferior, y `Call2` es lo mismo para el piso superior. `GoDown` y `GoUp` accionan el motor. La cabina espera en `HOLD`. Una llamada la envía a `DOWN` o a `UP`, y después de 3 s vuelve a `HOLD`. Si las dos llamadas llegan juntas, se atiende primero el piso inferior.

| De     | A      | Condición        | Prioridad |
| ------ | ------ | ---------------- | --------- |
| `HOLD` | `DOWN` | `Call1`          | 10        |
| `HOLD` | `UP`   | `Call2`          | 20        |
| `DOWN` | `HOLD` | `DOWN.T >= T#3s` | ninguna   |
| `UP`   | `HOLD` | `UP.T >= T#3s`   | ninguna   |

La acción de `HOLD` escribe OFF en las dos salidas, la acción de `DOWN` escribe `GoDown` en ON y `GoUp` en OFF, y la acción de `UP` hace lo contrario.

ZPLC ejecutó este diagrama con un ciclo de escaneo de 0,1 s. La llamada del piso superior se pulsó sola al segundo 1 durante un ciclo de escaneo: `GoUp` pasó a ON a los 1,1 s y a OFF a los 4,2 s, 3 s y un ciclo de escaneo después. A los 6 s se pulsaron las dos llamadas juntas durante un ciclo de escaneo. `GoDown` pasó a ON a los 6,1 s y a OFF a los 9,2 s, y `GoUp` siguió en OFF: la llamada del piso superior perdió y no se atendió después, y la cabina se quedó en `HOLD`.

```timing
span: 10000
signals:
  - { name: Call1, edges: [6000, 6100] }
  - { name: Call2, edges: [1000, 1100, 6000, 6100] }
  - { name: GoUp, edges: [1100, 4200] }
  - { name: GoDown, edges: [6100, 9200] }
caption: Con las dos llamadas juntas gana el piso inferior, y la llamada superior no se guarda
```

Otras cuatro ejecuciones cambiaron los números o el orden del archivo. Con los números intercambiados, la cabina subió a los 6,1 s y `GoDown` nunca pasó a ON. Sin números y con la transición de `Call2` guardada primero en el archivo, la cabina también subió. Con el mismo número en las dos transiciones, ganó la que estaba guardada primero: bajó cuando la transición de `Call1` iba primero y subió cuando iba primero la de `Call2`.

## Errores comunes

- Esperar que dos transiciones de un mismo paso se activen juntas. Como máximo se activa una en cada ciclo de escaneo, así que una selección nunca activa dos pasos.
- Dejar la elección al orden del archivo. El diagrama funciona hasta que alguien guarda las transiciones en otro orden, y entonces elige el otro camino, aunque el dibujo no muestra el orden del archivo.
- Dar el mismo número a dos transiciones. Vuelve a decidir el orden del archivo.
- Esperar que la llamada que perdió se atienda después de la primera. El diagrama no la guarda: si el pulsador ya no está pulsado cuando la cabina vuelve a `HOLD`, no pasa nada.

> [!NOTE]
> Una prioridad decide qué transición se activa. No dice si la máquina puede tomar ese camino: eso sigue siendo una cuestión de las condiciones.

## Compruébelo usted

```quiz
question: En el montacargas, las dos llamadas llegan en el mismo ciclo de escaneo. ¿Adónde va la cabina?
options:
  - { text: 'Baja: la transición de Call1 tiene el número más bajo', correct: true, feedback: 'Sí. En la ejecución, GoDown pasó a ON un ciclo de escaneo después, a los 6,1 s, y GoUp siguió en OFF.' }
  - { text: 'Sube: la llamada del piso superior es la posterior', feedback: 'Ninguna llamada es posterior: las dos son TRUE en el mismo ciclo de escaneo. Decide el número, y la transición de Call2 tiene el número 20.' }
  - { text: 'Baja primero y sube después, para atender las dos llamadas', feedback: 'Una llamada que perdió no se guarda. En la ejecución la cabina se quedó en HOLD después de bajar.' }
```

```quiz
question: 'Los dos números de prioridad del montacargas se intercambian: 20 para Call1 y 10 para Call2. Las dos llamadas llegan juntas. ¿Qué hace la cabina?'
options:
  - { text: 'Sube', correct: true, feedback: 'Correcto. En la ejecución con los números intercambiados, GoUp pasó a ON a los 6,1 s y GoDown nunca pasó a ON.' }
  - { text: 'Baja, porque las condiciones no cambiaron', feedback: 'Las condiciones no cambiaron, pero ahora se comprueba primero la transición de Call2 y esta se activa.' }
  - { text: 'Se queda en HOLD, porque los dos números se anulan', feedback: 'Un número no es un voto. Se comprueba primero el más bajo, y su condición es TRUE.' }
```

## Qué hará en la práctica

El diagrama de la práctica envía las piezas a dos bahías a través de dos compuertas, y solo está dibujado el camino hacia la bahía grande. Usted hará que toda pieza que no sea grande abra la compuerta de piezas pequeñas, y que una pieza grande abra solo la compuerta de piezas grandes, y después pulsará {{ui:learn.check}}. Una pieza llega cuando se pulsa `Start` a los {{t:10}} ms con `IsLarge` en OFF, y otra a los {{t:110}} ms con `IsLarge` en ON.
