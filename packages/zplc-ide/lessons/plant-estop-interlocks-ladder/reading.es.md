## La máquina

Esta es una línea que sube cajas por tres niveles. El emisor pone una caja en la cinta de entrada, abajo, el elevador A la sube al segundo nivel, una cinta de transferencia la lleva al otro lado, el elevador B la sube al tercer nivel, y la cinta de salida la lleva a un contenedor. En el escenario de esta lección el emisor suelta cinco cajas, una cada 10 s desde el segundo 10. El pulsador de inicio y el paro de emergencia están junto al principio de `Infeed`, por donde entran las cajas. La torre de luces tiene dos lámparas que su programa acciona: verde cuando las cinco cajas llegaron arriba, roja cuando la línea está detenida.

![La escena de los elevadores de tres niveles como la abre la vista 3D. La línea empieza a la derecha, más cerca, y sube hacia la izquierda: la cinta Infeed en el nivel más bajo, con marcas de esquina de color cian donde Source1 pone una caja; el elevador LiftA; la cinta Transfer en el segundo nivel; el elevador LiftB; y la cinta Outfeed en el tercer nivel, sobre patas altas, que termina en el contenedor TopBin. El sensor EyeFoot mira la plataforma de LiftA, EyeMid la de LiftB, y EyeTop el final de Outfeed. Un panel junto al principio de Infeed lleva el pulsador verde StartButton y, más cerca, EStop1, un paro de emergencia rojo tipo hongo sobre base amarilla. StackLight1 está entre Infeed y LiftA. Cada componente tiene una etiqueta con su nombre, su tipo y las variables y señales del programa conectadas a él.](images/machine.es.png)

La línea tiene trece componentes. Las tablas dicen qué es cada uno en una planta real y qué significa su señal para su programa. La variable del PLC es el nombre que usa el programa: el mapa de planta de la lección une cada señal de la escena con ella.

| Componente    | Tipo                 | Qué es en una planta real                                                                                                             |
| ------------- | -------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `Infeed`      | Cinta transportadora | Una cinta movida por un motor que lleva la mercancía a lo largo de una línea, la base de casi toda línea de embalaje o clasificación. |
| `Source1`     | Emisor de piezas     | Representa lo que alimenta la línea: la máquina anterior, un operario o un cargador que suelta una pieza.                             |
| `LiftA`       | Elevador             | Un transportador vertical que lleva una pieza entre pisos o niveles de una línea.                                                     |
| `Transfer`    | Cinta transportadora | Una cinta movida por un motor que lleva la mercancía a lo largo de una línea, la base de casi toda línea de embalaje o clasificación. |
| `LiftB`       | Elevador             | Un transportador vertical que lleva una pieza entre pisos o niveles de una línea.                                                     |
| `Outfeed`     | Cinta transportadora | Una cinta movida por un motor que lleva la mercancía a lo largo de una línea, la base de casi toda línea de embalaje o clasificación. |
| `TopBin`      | Retirador de piezas  | Representa lo que retira las piezas al final de la línea: la máquina siguiente, un contenedor o un operario.                          |
| `EyeFoot`     | Sensor óptico difuso | Un sensor fotoeléctrico que emite luz y la ve rebotar en un objeto que tiene delante.                                                 |
| `EyeMid`      | Sensor óptico difuso | Un sensor fotoeléctrico que emite luz y la ve rebotar en un objeto que tiene delante.                                                 |
| `EyeTop`      | Sensor óptico difuso | Un sensor fotoeléctrico que emite luz y la ve rebotar en un objeto que tiene delante.                                                 |
| `StartButton` | Pulsador             | Un pulsador del panel del operador, presionado solo mientras un dedo lo mantiene.                                                     |
| `EStop1`      | Paro de emergencia   | El pulsador rojo tipo hongo que detiene la máquina; queda hundido hasta que alguien lo gira para liberarlo.                           |
| `StackLight1` | Torre de luces       | Una torre de lámparas de colores que muestra a distancia qué hace la máquina.                                                         |

| Variable del PLC | Señal                 | Dirección y tipo       | Significado                                                                                                                  |
| ---------------- | --------------------- | ---------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `RunInfeed`      | `Infeed.run`          | Salida del PLC · BOOL  | TRUE hace avanzar la cinta.                                                                                                  |
| —                | `Source1`             | —                      | No está cableado al PLC.                                                                                                     |
| `AAtLow`         | `LiftA.atLevel1`      | Entrada del PLC · BOOL | TRUE cuando la plataforma está detenida en el nivel 1.                                                                       |
| `AAtHigh`        | `LiftA.atLevel2`      | Entrada del PLC · BOOL | TRUE cuando la plataforma está detenida en el nivel 2.                                                                       |
| `AUp`            | `LiftA.up`            | Salida del PLC · BOOL  | TRUE sube la plataforma.                                                                                                     |
| `ADown`          | `LiftA.down`          | Salida del PLC · BOOL  | TRUE baja la plataforma.                                                                                                     |
| `ARun`           | `LiftA.run`           | Salida del PLC · BOOL  | TRUE hace avanzar la cinta de la plataforma.                                                                                 |
| `RunTransfer`    | `Transfer.run`        | Salida del PLC · BOOL  | TRUE hace avanzar la cinta.                                                                                                  |
| `BAtLow`         | `LiftB.atLevel1`      | Entrada del PLC · BOOL | TRUE cuando la plataforma está detenida en el nivel 1.                                                                       |
| `BAtHigh`        | `LiftB.atLevel2`      | Entrada del PLC · BOOL | TRUE cuando la plataforma está detenida en el nivel 2.                                                                       |
| `BUp`            | `LiftB.up`            | Salida del PLC · BOOL  | TRUE sube la plataforma.                                                                                                     |
| `BDown`          | `LiftB.down`          | Salida del PLC · BOOL  | TRUE baja la plataforma.                                                                                                     |
| `BRun`           | `LiftB.run`           | Salida del PLC · BOOL  | TRUE hace avanzar la cinta de la plataforma.                                                                                 |
| `RunOutfeed`     | `Outfeed.run`         | Salida del PLC · BOOL  | TRUE hace avanzar la cinta.                                                                                                  |
| —                | `TopBin`              | —                      | No está cableado al PLC.                                                                                                     |
| `BoxOnA`         | `EyeFoot.detect`      | Entrada del PLC · BOOL | TRUE mientras hay un objeto en el haz.                                                                                       |
| `BoxOnB`         | `EyeMid.detect`       | Entrada del PLC · BOOL | TRUE mientras hay un objeto en el haz.                                                                                       |
| `BoxAtTop`       | `EyeTop.detect`       | Entrada del PLC · BOOL | TRUE mientras hay un objeto en el haz.                                                                                       |
| `Start`          | `StartButton.pressed` | Entrada del PLC · BOOL | TRUE mientras el pulsador se mantiene presionado.                                                                            |
| `EStopOk`        | `EStop1.ok`           | Entrada del PLC · BOOL | TRUE mientras el pulsador está liberado (su contacto normalmente cerrado); FALSE si está presionado o su cable está cortado. |
| `Green`          | `StackLight1.green`   | Salida del PLC · BOOL  | TRUE enciende la lámpara verde.                                                                                              |
| `Red`            | `StackLight1.red`     | Salida del PLC · BOOL  | TRUE enciende la lámpara roja.                                                                                               |

Una salida del PLC acciona un componente de la máquina; una entrada del PLC es lo que informa un componente. El emisor y el contenedor no están conectados al PLC: la escena los deja funcionar solos. El escenario, no su programa, pulsa y suelta el paro de emergencia.

## Un paro no termina al soltar el pulsador

Un pulsador de paro de emergencia queda hundido hasta que alguien lo gira para liberarlo. Su señal, `EStopOk`, está en TRUE mientras el pulsador está liberado y en FALSE cuando está presionado o su cable está cortado. Así, un cable roto detiene la línea igual que una pulsación, y el programa lee "paro" como `EStopOk` en FALSE. En escalera, un contacto normalmente abierto conduce mientras su variable está en TRUE, y un contacto normalmente cerrado conduce mientras está en FALSE.

Soltar el pulsador solo dice que la causa del paro ya no está. No dice que alguien quiera que la línea funcione otra vez, y una línea que se mueve sola cuando se gira el pulsador es peligrosa para la persona que sigue trabajando en ella. Por eso, tras un paro la línea espera una pulsación deliberada de `Start`, y la lámpara roja sigue encendida hasta entonces.

Eso exige una **memoria** del paro: una variable BOOL local del programa, no conectada a ningún componente. `EStopOk` vuelve a TRUE al soltar, así que no puede ser esa memoria; algo que el programa guarde debe decir "la línea estuvo detenida" después de soltar el pulsador. En escalera, una **bobina de activación (SET)** `(S)` enciende una memoria y la deja encendida, una **bobina de borrado (RESET)** `(R)` la apaga, y un contacto la lee en otro peldaño.

Cuando un peldaño SET y un peldaño RESET de la misma memoria conducen los dos en el mismo ciclo de escaneo, gana el peldaño dibujado **al final**, porque ZPLC resuelve los peldaños de arriba abajo.

```timing
span: 20000
signals:
  - { name: Start, edges: [200, 400, 16200, 16400, 17500, 17700] }
  - { name: EStop1, edges: [15500, 17000] }
  - { name: Red, edges: [15500, 17500] }
  - { name: RunOutfeed, edges: [200, 15500, 17500] }
caption: El escenario pone la línea en marcha, pulsa el paro de emergencia (EStop1 está alta mientras está pulsado), pulsa Start con el paro todavía pulsado, suelta el paro y vuelve a pulsar Start; Red sigue encendida desde la pulsación del paro hasta ese último Start
```

El diagrama es lo que hace un programa correcto en el escenario, según una ejecución de la solución sobre la planta de esta lección. La cinta de salida sigue a la línea: funciona tras la primera pulsación de `Start`, cae en el ciclo de escaneo de la pulsación del paro, sigue apagada mientras se pulsa `Start` a los 16,2 s y tras soltar el paro, y vuelve a funcionar tras la última pulsación. Cada tiempo es el del escenario, con un ciclo de escaneo de diferencia como mucho.

La máquina no se detiene de golpe. En esa ejecución el elevador A, que transportaba la primera caja y llevaba subiendo cerca de medio segundo, todavía subió unos 0,1 m después de que cayera su salida de subir, y luego quedó quieto hasta el reinicio. La caja no se cayó: la ejecución entregó las cinco cajas al contenedor y no dejó caer ninguna. El escenario no mide ese avance; comprueba las salidas.

## Ejemplo resuelto

Un compresor de aire pequeño tiene un motor `Motor`, un presostato `Demand` que está en TRUE mientras el depósito pide aire, y dos interruptores de temperatura. `TooHot` está en TRUE mientras el motor está demasiado caliente. `CoolEnough` pasa a TRUE cuando el motor se ha enfriado. Cuando el motor está demasiado caliente debe detenerse, y debe seguir apagado después de que `TooHot` vuelva a FALSE, hasta que se haya enfriado lo suficiente. Sin una memoria arrancaría de nuevo en cuanto `TooHot` vuelva a FALSE.

```ld-figure
src: reading/compressor.ld.json
caption: El peldaño 1 activa Cooling con TooHot, el peldaño 2 lo borra con CoolEnough, y el peldaño 3 hace funcionar Motor con Demand salvo que Cooling esté activada
```

Léalo de arriba abajo. El peldaño 1 activa la memoria `Cooling` cuando el motor está demasiado caliente. El peldaño 2 la borra cuando el motor se ha enfriado lo suficiente. El peldaño 3 deja funcionar el motor solo si hay demanda, con un contacto normalmente abierto de `Demand` en serie con un contacto normalmente cerrado de `Cooling`, que conduce solo mientras la memoria está en FALSE.

```ld-try
src: reading/compressor.ld.json
inputs:
  - { name: Demand, kind: switch }
  - { name: TooHot, kind: push }
  - { name: CoolEnough, kind: push }
outputs: [Motor]
timing: [Demand, TooHot, CoolEnough, Motor]
caption: Active Demand, pulse y suelte TooHot, y luego pulse y suelte CoolEnough
```

Pulse Ejecutar y active `Demand`: el motor funciona. Pulse y suelte `TooHot`: el motor se detiene y sigue detenido después de soltar el pulsador. Pulse y suelte `CoolEnough`: el motor vuelve a funcionar.

Este compresor puede arrancar de nuevo solo: el final de su pausa lo marca un sensor, no una persona. Además, las dos condiciones de este dibujo nunca coinciden en el mismo ciclo de escaneo, porque un motor no puede estar demasiado caliente y frío a la vez. La línea de la práctica es distinta: su paro no termina como la pausa del compresor, y las condiciones que actúan sobre ella pueden estar en TRUE en el mismo ciclo de escaneo. Qué debe hacer entonces la máquina, usted lo decide a partir de lo que necesita.

## Errores comunes

- Leer `EStopOk` como "pulsado". Está en TRUE mientras el pulsador está liberado, así que un peldaño que reacciona a un contacto normalmente abierto de `EStopOk` reacciona mientras nadie pulsa nada.
- Dejar que la línea funcione otra vez al soltar. Desde que se pulsa el paro hasta justo antes del `Start` siguiente, el escenario comprueba que Red está encendida y que las nueve salidas están apagadas. Apagar las salidas solo mientras el pulsador está pulsado no basta: los elevadores se moverían otra vez al soltarlo.
- Dejar que `Start` gane al paro. El escenario pulsa `Start` a los 16,2 s, con el paro de emergencia todavía pulsado, y comprueba que Red sigue encendida y que ninguna salida se enciende.
- Detener solo algunas salidas. El escenario comprueba nueve salidas: las tres cintas, y las señales de subir, bajar y funcionar de los dos elevadores.
- Encender Red desde un contacto de `EStopOk`. A los 17,3 s el pulsador está liberado, y aun así Red debe seguir encendida.
- Olvidar declarar la memoria. Toda variable que usa el programa se declara, y una memoria del programa es una variable local.

> [!NOTE]
> En una máquina real, un paro de emergencia se cablea para que corte la energía de los accionamientos aunque el programa no funcione. El paro de esta lección es solo lo que el programa hace con la señal `EStopOk`.

## Compruébelo usted

```quiz
question: 'A los 17,3 s el paro de emergencia lleva 0,3 s liberado y Start no se ha vuelto a pulsar. ¿Qué debe hacer la línea?'
options:
  - { text: 'Seguir detenida, con Red encendida', correct: true, feedback: 'Sí. Soltar el pulsador solo dice que la causa ya no está; una nueva pulsación de Start pide el reinicio.' }
  - { text: 'Funcionar otra vez, porque EStopOk está en TRUE', feedback: 'Un EStopOk en TRUE dice que el pulsador está liberado, no que alguien haya pedido que la línea funcione.' }
  - { text: 'Hacer funcionar solo la cinta de salida, con Red encendida', feedback: 'El escenario comprueba hasta el Start siguiente que todas las cintas y los elevadores están apagados; una línea detenida está detenida en todas partes.' }
```

```quiz
question: En el compresor del ejemplo resuelto, TooHot volvió a FALSE, CoolEnough sigue en FALSE y Demand está en TRUE. ¿Funciona el motor?
options:
  - { text: 'No, porque Cooling sigue en TRUE', correct: true, feedback: 'Correcto. TooHot activó la memoria, y solo CoolEnough la borra.' }
  - { text: 'Sí, porque TooHot está en FALSE', feedback: 'Un TooHot en FALSE no borra la memoria. Sigue en TRUE hasta que CoolEnough se activa.' }
  - { text: 'Funciona durante un ciclo de escaneo y luego se detiene', feedback: 'Nada borra la memoria en este estado, así que el motor sigue apagado ciclo tras ciclo.' }
```

```quiz
question: ¿Qué lee EStopOk cuando se corta el cable del pulsador de paro de emergencia?
options:
  - { text: 'FALSE, como cuando el pulsador está presionado', correct: true, feedback: 'Sí. El contacto es normalmente cerrado, así que un cable cortado lo abre y la línea se detiene como con una pulsación.' }
  - { text: 'TRUE, porque nadie pulsó el pulsador', feedback: 'Un TRUE ocultaría el cable cortado. El contacto es normalmente cerrado: cuando el circuito se abre, la entrada lee FALSE.' }
  - { text: 'Conserva el último valor que tenía', feedback: 'La entrada sigue al circuito, así que un cable cortado lee FALSE de inmediato.' }
```

## Qué hará en la práctica

El proyecto inicial declara las entradas y salidas de la línea, dibuja las secuencias de los dos elevadores como peldaños, y no tiene paro. Usted dibujará los peldaños para que la línea se detenga cuando se pulse el paro de emergencia, lo que el escenario hace a los {{t:15500}} ms, siga detenida cuando se pulsa `Start` durante el paro a los {{t:16200}} ms y cuando se suelta el paro a los {{t:17000}} ms, y vuelva a funcionar solo tras la pulsación de Start a los {{t:17500}} ms. A los {{t:28100}} ms, con los dos elevadores en movimiento, el escenario pulsa el paro una vez más, lo suelta a los {{t:29000}} ms y pulsa `Start` a los {{t:29500}} ms. Después pulse {{ui:learn.check}}.
