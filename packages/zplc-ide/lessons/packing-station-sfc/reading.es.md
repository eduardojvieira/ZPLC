## De una descripción a un diagrama

La descripción de una máquina no llega como una secuencia. Dice qué hace la máquina, qué la detiene, qué ocurre cuando algo sale mal. Para dibujarla como un diagrama hay que decidir qué parte de cada frase es un **paso** y cuál es una **transición**. El método del proyecto final anterior sigue valiendo: hacer la lista de las señales, escribir una frase por cada comportamiento, hacer la lista de las pruebas y construir una frase a la vez. Esta lección agrega cómo leer las frases como un diagrama.

## Pasos y transiciones en una descripción

- Un **paso** es una situación de la máquina en la que sus salidas tienen valores fijos y la máquina espera algo. "La barrera está subiendo" es un paso: Raise está en ON y la máquina espera el fin del recorrido.
- Una **transición** es lo que termina una situación y empieza otra. "La fotocélula está bloqueada" y "terminó el tiempo de recorrido" no son situaciones de la máquina. Son condiciones, y cada una va en una transición entre dos pasos.

Así que no toda frase de una descripción se convierte en un paso. Una frase que empieza con "cuando" o "si" suele ser una transición, y las situaciones de antes y de después son los pasos. Una frase sobre lo que hace una salida es la acción de un paso. Todo paso necesita un camino de salida, y cada camino es una transición con una condición que puede pasar a TRUE.

Cuando un paso tiene más de un camino de salida, dos de ellos pueden ser TRUE en el mismo ciclo de escaneo. El diagrama revisa las transiciones de un paso en un orden, y gana la primera que es TRUE. En el archivo del diagrama, cada transición puede llevar un número en su campo `priority`, y se revisa primero el número más bajo. Sin prioridad, decide el orden de las transiciones en el archivo. El editor del diagrama agrega pasos, transiciones y condiciones. Dibuja las acciones de un paso pero no las agrega ni las cambia, no declara variables y no dibuja la prioridad: eso se escribe en el archivo con un editor de texto.

## Cada cuánto se ejecuta una acción

Una acción tiene un **calificador** que dice cuándo se ejecuta.

| Calificador | La acción se ejecuta                                  |
| ----------- | ----------------------------------------------------- |
| `N`         | en cada ciclo de escaneo mientras su paso está activo |
| `P1`        | una vez, cuando su paso pasa a estar activo           |
| `P0`        | una vez, cuando se sale de su paso                    |

Una acción `N` que escribe `Raise := TRUE;` lo escribe otra vez en cada ciclo de escaneo, lo que no cambia nada. Una acción `P1` o `P0` se ejecuta una vez cada vez que se entra en su paso o se sale de él.

## Ejemplo resuelto

Una barrera de acceso sube con una solicitud y vuelve a bajar. Tiene una entrada de solicitud, `Request`, y una fotocélula, `Blocked`, que está en TRUE mientras hay algo debajo de la barrera. Las salidas son `Raise` y `Lower`. La descripción dice:

- Una solicitud sube la barrera. Subir lleva un tiempo fijo.
- Cuando está arriba, la barrera espera un tiempo fijo y baja, pero nunca mientras la fotocélula está bloqueada.
- Si la fotocélula se bloquea mientras la barrera baja, la barrera vuelve a subir.
- Cuando la barrera lleva bajando un tiempo fijo, el acceso queda cerrado y espera la siguiente solicitud.

Aparecen cuatro situaciones: cerrada, subiendo, arriba y bajando. Son los pasos CLOSED, OPENING, OPEN y CLOSING. Las frases sobre la solicitud, la fotocélula y los tiempos son las transiciones. Cada paso escribe las dos salidas, de modo que cada uno dice el estado completo del acceso.

| Paso             | Raise | Lower | Sale a  | Cuándo                              |
| ---------------- | ----- | ----- | ------- | ----------------------------------- |
| CLOSED (inicial) | OFF   | OFF   | OPENING | `Request`                           |
| OPENING          | ON    | OFF   | OPEN    | `OPENING.T >= T#100ms`              |
| OPEN             | OFF   | OFF   | CLOSING | `OPEN.T >= T#50ms AND NOT Blocked`  |
| CLOSING          | OFF   | ON    | OPENING | `Blocked`, prioridad 1              |
| CLOSING          | OFF   | ON    | CLOSED  | `CLOSING.T >= T#100ms`, prioridad 2 |

CLOSING tiene dos caminos de salida. Están numerados porque ambos pueden ser TRUE en el mismo ciclo de escaneo, y entonces la barrera debe subir, no cerrarse sobre lo que haya debajo.

ZPLC ejecutó este diagrama con un escenario de una solicitud y dos bloqueos de la fotocélula. En la ejecución, Request se pulsó a los {{t:20}} ms, y OPENING pasó a estar activo un ciclo de escaneo después, a los {{t:30}} ms. OPEN llegó a los {{t:140}} ms. Blocked estuvo en TRUE de {{t:150}} a {{t:230}} ms, y OPEN siguió activo todo ese tiempo. CLOSING pasó a estar activo a los {{t:240}} ms, un ciclo de escaneo después de que Blocked cayó. Blocked volvió a activarse a los {{t:270}} ms, durante CLOSING, y a los {{t:280}} ms el diagrama estaba otra vez en OPENING. El segundo OPENING llevó a OPEN a los {{t:390}} ms, a CLOSING a los {{t:450}} ms y a CLOSED a los {{t:560}} ms.

```timing
span: 640
signals:
  - { name: Request, edges: [20, 30] }
  - { name: Blocked, edges: [150, 230, 270, 290] }
  - { name: CLOSED, edges: [0, 30, 560] }
  - { name: OPENING, edges: [30, 140, 280, 390] }
  - { name: OPEN, edges: [140, 240, 390, 450] }
  - { name: CLOSING, edges: [240, 280, 450, 560] }
caption: "Una fotocélula bloqueada mantiene el acceso en OPEN y lo devuelve de CLOSING a OPENING"
```

La prioridad importa solo cuando las dos condiciones llegan juntas. En otra ejecución, Blocked se activó otra vez a los {{t:340}} ms en lugar de los {{t:270}} ms, en el ciclo de escaneo en que `CLOSING.T` llegó a {{t:100}} ms. Con las prioridades de la tabla, el diagrama estaba en OPENING a los {{t:350}} ms. Con las dos prioridades intercambiadas, estaba en CLOSED a los {{t:350}} ms, con la barrera bajada sobre la fotocélula. Sin ninguna prioridad, el orden de las dos transiciones en el archivo dio los mismos dos resultados.

## Errores comunes

- Hacer un paso por cada frase de la descripción. "Blocked devuelve la barrera hacia arriba" es un camino de salida de CLOSING, no una situación propia.
- Un paso sin camino de salida, o un camino cuya condición nunca pasa a TRUE. El paso queda activo para siempre.
- Dos caminos de salida de un mismo paso sin orden entre ellos, cuando ambos pueden ser TRUE en el mismo ciclo de escaneo. El resultado depende entonces del orden del archivo, que nadie decidió.
- Escribir una salida en un solo paso. Cuando ese paso termina, su acción deja de ejecutarse y la salida conserva su último valor.
- Esperar que una acción `N` se ejecute una sola vez. Se ejecuta en cada ciclo de escaneo mientras su paso está activo.

> [!NOTE]
> Un diagrama muestra el orden de una máquina, no su seguridad. Una protección o un paro de emergencia se cablea de modo que detenga la máquina sea cual sea el paso activo.

## Compruébelo usted

```quiz
question: 'En el acceso, la fotocélula se bloquea en el mismo ciclo de escaneo en que se agota el tiempo de bajada. La transición de reapertura tiene prioridad 1 y la que va a CLOSED tiene prioridad 2. ¿Qué paso está activo en el ciclo siguiente?'
options:
  - { text: 'OPENING', correct: true, feedback: 'Sí. Las dos condiciones son TRUE, se revisa primero el número más bajo y dispara su transición. En la ejecución el diagrama estaba en OPENING a los 350 ms.' }
  - { text: 'CLOSED', feedback: 'Eso ocurriría si las dos prioridades estuvieran intercambiadas. Aquí la fotocélula tiene el número más bajo.' }
  - { text: 'CLOSING otra vez', feedback: 'Una transición cuya condición es TRUE dispara. El paso no sigue activo cuando uno de sus caminos de salida es TRUE.' }
```

```quiz
question: '¿Qué parte de la descripción del acceso es un paso y no una transición?'
options:
  - { text: 'La barrera está subiendo, con Raise en ON', correct: true, feedback: 'Es una situación en la que las salidas tienen valores fijos y la máquina espera. Es el paso OPENING.' }
  - { text: 'La fotocélula está bloqueada', feedback: 'Es una condición. Va en una transición, no en un paso propio.' }
  - { text: 'Terminó el tiempo de recorrido', feedback: 'Es una condición sobre el reloj de un paso, como OPENING.T >= T#100ms. Va en una transición.' }
```

## Qué hará en la práctica

El diagrama de la práctica tiene los pasos IDLE y RUN y las dos transiciones entre ellos. La descripción de la estación de empaque tiene cinco requisitos, y piden más situaciones que las del diagrama inicial. Decida qué comportamientos son pasos y cuáles son transiciones. Complete el diagrama en `src/Station.sfc.json` y luego pulse {{ui:learn.check}}. El escenario dura {{t:1040}} ms.
