## La máquina

Esta estación es un tanque de proceso por lotes: el líquido entra por una válvula de entrada superior, permanece en el tanque y sale por una válvula de vaciado inferior. Las plantas reales usan tanques temporizados para enjuague, dosificación y remojo, donde un temporizador fija cuánto tiempo queda abierta una válvula o limita cuánto espera el programa a un interruptor de nivel.

![La escena del tanque temporizado como la abre la vista 3D. Un tanque alto y transparente está sobre patas cortas en el centro, con una escala de nivel de 0 a 1 en su frente. Una válvula de entrada está en la tubería de arriba, y una válvula de vaciado en la tubería de abajo, que termina sobre una rejilla en el suelo. A la izquierda, un panel largo lleva un pulsador verde en su extremo cercano y, en el lejano, un paro de emergencia rojo tipo hongo sobre una caja amarilla. A la derecha, más cerca, hay una torre de tres luces sobre un poste. Cuatro etiquetas dan a cada componente su nombre, su tipo y sus variables y señales.](images/machine.es.png)

La estación tiene cuatro componentes. Las tablas dicen qué es cada uno en una planta real y qué significa su señal para su programa. La variable del PLC es el nombre que usa el programa: el mapa de planta de la lección une cada señal de la escena con ella.

| Componente    | Tipo               | Qué es en una planta real                                                                                                       |
| ------------- | ------------------ | ------------------------------------------------------------------------------------------------------------------------------- |
| `Tank1`       | Tanque             | Un tanque de proceso que se llena por una válvula de entrada y se vacía por una de salida, con instrumentos que miden su nivel. |
| `StartButton` | Pulsador           | Un pulsador del panel del operador, presionado solo mientras un dedo lo mantiene.                                               |
| `EStop1`      | Paro de emergencia | El pulsador rojo tipo hongo que detiene la máquina; queda hundido hasta que alguien lo gira para liberarlo.                     |
| `StackLight1` | Torre de luces     | Una torre de lámparas de colores que muestra a distancia qué hace la máquina.                                                   |

| Variable del PLC | Señal                 | Dirección y tipo       | Significado                                                                                                                  |
| ---------------- | --------------------- | ---------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `LevelLow`       | `Tank1.levelLow`      | Entrada del PLC · BOOL | TRUE mientras el nivel está en la marca baja o por debajo.                                                                   |
| `LevelHigh`      | `Tank1.levelHigh`     | Entrada del PLC · BOOL | TRUE mientras el nivel está en la marca alta o por encima.                                                                   |
| `Fill`           | `Tank1.fill`          | Salida del PLC · BOOL  | La válvula de entrada: abierta o cerrada (BOOL), o cuánto está abierta (REAL).                                               |
| `Drain`          | `Tank1.drain`         | Salida del PLC · BOOL  | La válvula de salida: abierta o cerrada (BOOL), o cuánto está abierta (REAL).                                                |
| `Start`          | `StartButton.pressed` | Entrada del PLC · BOOL | TRUE mientras el pulsador se mantiene presionado.                                                                            |
| `EStopOk`        | `EStop1.ok`           | Entrada del PLC · BOOL | TRUE mientras el pulsador está liberado (su contacto normalmente cerrado); FALSE si está presionado o su cable está cortado. |
| `Green`          | `StackLight1.green`   | Salida del PLC · BOOL  | TRUE enciende la lámpara verde.                                                                                              |
| `Amber`          | `StackLight1.amber`   | Salida del PLC · BOOL  | TRUE enciende la lámpara ámbar.                                                                                              |
| `Red`            | `StackLight1.red`     | Salida del PLC · BOOL  | TRUE enciende la lámpara roja.                                                                                               |

Observe `EStopOk`: un paro de emergencia usa un contacto normalmente cerrado, así que la señal está en TRUE mientras la máquina puede funcionar y en FALSE cuando alguien presiona el hongo o se corta un cable.

## Pasos, temporizadores y un límite de tiempo en peldaños

Un ciclo por lotes avanza por pasos numerados en orden, desde un paso de reposo `0`. Guarde el paso en una variable `INT`. En diagrama de escalera, tres clases de peldaños forman el ciclo:

- **Un peldaño de transición**: las condiciones del cambio y después una caja **MOVE** que escribe el número del paso siguiente. Una caja **EQ** compara el paso con un número y da TRUE mientras son iguales, así que funciona como un contacto que dice "el ciclo está en este paso".
- **Un peldaño de temporizador**: una caja EQ del paso alimenta la entrada `IN` de un temporizador **TON**. El temporizador enciende su salida `Q` después de que `IN` lleva en TRUE el tiempo de su valor preestablecido `PT`.
- **Un peldaño de salida**: una caja EQ del paso acciona la bobina de una salida. Cada salida se escribe en un solo peldaño.

Un temporizador TON en un peldaño se llama en cada ciclo de escaneo, le llegue corriente o no. Cuando el ciclo sale del paso, la caja EQ pasa a FALSE, `IN` es FALSE en la llamada siguiente y el temporizador empieza desde cero la próxima vez. Use un temporizador TON por cada paso temporizado: un temporizador compartido por dos pasos seguidos nunca ve `IN` en FALSE y nunca vuelve a empezar.

En una planta de proceso aparecen dos clases de pasos temporizados:

- **Un paso temporizado sin sensor.** El temporizador es la medida: cuando su `Q` se enciende, el peldaño de transición hace avanzar el ciclo.
- **Un paso por sensor con límite de tiempo.** El paso termina normalmente con un sensor, como un interruptor de nivel bajo. Un temporizador corre a su lado con un valor preestablecido amplio, y la transición toma el sensor **o** el temporizador, dos contactos en paralelo. Si el sensor nunca conmuta, la máquina no espera para siempre.

Un paro de emergencia gana a cualquier transición. Ponga su peldaño primero, con el contacto `EStopOk` en forma normalmente cerrada alimentando un MOVE de `0`: `EStopOk` está en TRUE mientras el paro está liberado, así que un contacto normalmente cerrado deja pasar corriente solo mientras el paro está presionado.

## Ejemplo resuelto

Una lavadora de piezas ejecuta un ciclo de dos pasos cuando un operador pulsa `CycleBtn` con la protección cerrada (`GuardClosed` en TRUE). Hace funcionar `WashPump` durante 4 segundos y después `AirKnife` hasta que un sensor de humedad, `AirDry`, indica una pieza seca, o durante 10 segundos como máximo. Abrir la protección termina el ciclo enseguida, detiene los dos actuadores y enciende `FaultLamp`. Su paso es el `INT` `Phase`:

| Peldaño | Condiciones                                             | Caja o bobina            |
| ------- | ------------------------------------------------------- | ------------------------ |
| 1       | `GuardClosed`, normalmente cerrado                      | MOVE `0` a `Phase`       |
| 2       | `GuardClosed`, EQ `Phase` `0`, `CycleBtn`               | MOVE `1` a `Phase`       |
| 3       | EQ `Phase` `1`                                          | TON `WashT`, `PT` `T#4s` |
| 4       | EQ `Phase` `1`, `WashT.Q`                               | MOVE `2` a `Phase`       |
| 5       | EQ `Phase` `2`                                          | TON `DryT`, `PT` `T#10s` |
| 6       | EQ `Phase` `2`, luego `AirDry` en paralelo con `DryT.Q` | MOVE `0` a `Phase`       |
| 7       | EQ `Phase` `1`                                          | bobina `WashPump`        |
| 8       | EQ `Phase` `2`                                          | bobina `AirKnife`        |
| 9       | `GuardClosed`, normalmente cerrado                      | bobina `FaultLamp`       |

Siga un ciclo. Se pulsa `CycleBtn` con la protección cerrada: el peldaño 2 escribe `1`, `WashT` arranca y el peldaño 7 hace funcionar la bomba. A los 4 segundos `WashT.Q` está encendida, el peldaño 4 escribe `2`, y en el ciclo de escaneo siguiente el peldaño 3 llama a `WashT` con `IN` en FALSE, así que vuelve a cero para el próximo ciclo. `DryT` arranca y el peldaño 8 hace funcionar la cortina de aire. La pieza está seca a los 3 segundos: `AirDry` deja pasar corriente en el peldaño 6 y `Phase` vuelve a `0` mucho antes de que `DryT` llegue a 10 segundos. Si el sensor hubiera fallado, `DryT.Q` habría terminado el paso a los 10 segundos.

Ahora la protección se abre mientras `Phase` vale `2`. El peldaño 1 escribe `0` en ese ciclo de escaneo, los peldaños 7 y 8 apagan los dos actuadores y el peldaño 9 enciende `FaultLamp`. Cerrar de nuevo la protección deja la lavadora en reposo hasta la próxima pulsación.

Esta lavadora tiene dos pasos activos y ninguna lámpara que quede encendida después de un ciclo terminado. En la práctica, el tanque tiene un paso de espera entre el llenado y el vaciado, una lámpara ámbar mientras corre el ciclo y una lámpara verde que queda encendida después de un ciclo terminado hasta que empieza otro o se presiona el paro de emergencia.

## Errores comunes

- Compartir un temporizador TON entre dos pasos temporizados seguidos. Su `IN` sigue en TRUE durante el cambio, así que nunca vuelve a empezar y el segundo paso termina enseguida.
- Escribir una salida en dos peldaños. El peldaño de abajo gana en cada ciclo de escaneo y el de arriba parece no hacer nada.
- Usar un contacto `EStopOk` normalmente abierto en el peldaño del paro. `EStopOk` está en TRUE mientras está liberado, así que el ciclo volvería a reposo mientras la máquina puede funcionar.
- Poner el límite de tiempo en serie con el sensor. El paso terminaría solo cuando los dos estén encendidos, y un sensor averiado lo retendría para siempre.
- Dejar encendida la lámpara de ciclo terminado después de un paro de emergencia o cuando empieza un ciclo nuevo. Un ciclo interrumpido o nuevo no está terminado.
- Cerrar las válvulas con `EStopOk` y dejar el paso como estaba, o recordar un `Start` que se pulsó durante el paro. En los dos casos una válvula se abre sola al liberar el paro.

> [!NOTE]
> Un paso temporizado mide tiempo, no volumen. Si baja la presión de alimentación o una válvula abre más despacio, los mismos 3,5 segundos ponen menos líquido en el tanque. Por eso los tanques reales usan un sensor de nivel siempre que pueden y conservan un temporizador como límite.

## Compruébelo usted

```quiz
question: ¿Por qué cada paso temporizado tiene su propio temporizador TON?
options:
  - { text: 'Para que la caja EQ de cada paso ponga IN en FALSE cuando el ciclo sale de él, y el temporizador empiece desde cero la próxima vez', correct: true, feedback: 'Correcto. Un TON vuelve a empezar solo después de una llamada con IN en FALSE.' }
  - { text: 'Porque un peldaño no puede tener más de una caja', feedback: 'El límite no es el peldaño. Un temporizador compartido nunca ve IN en FALSE entre dos pasos seguidos.' }
  - { text: 'Porque dos temporizadores TON no pueden ejecutarse en el mismo ciclo de escaneo', feedback: 'Cualquier número de temporizadores TON se ejecuta en el mismo ciclo de escaneo, cada uno con su propio tiempo transcurrido.' }
```

```quiz
question: En la lavadora de piezas, la protección se abre mientras Phase vale 2. ¿Qué pasa en ese ciclo de escaneo?
options:
  - { text: 'El peldaño 1 escribe 0, los dos actuadores se detienen y FaultLamp se enciende', correct: true, feedback: 'Correcto. El peldaño del paro va primero, así que todos los peldaños de abajo ven Phase en 0.' }
  - { text: 'AirKnife sigue funcionando hasta que DryT llega a 10 segundos', feedback: 'El peldaño 1 escribe 0 enseguida, y después el peldaño 8 apaga la cortina de aire.' }
  - { text: 'Phase se queda en 2 para que el ciclo siga cuando se cierre la protección', feedback: 'Phase vale 0, así que la lavadora espera la próxima pulsación de CycleBtn.' }
```

## Qué hará en la práctica

El proyecto inicial `src/TimedTank.ld.json` declara las cuatro entradas y las cinco salidas y no tiene peldaños. Usted construirá el ciclo del tanque en peldaños: cada pulsación de Start con el paro de emergencia liberado y el tanque en reposo llena durante 3,5 segundos, espera 2 segundos, vacía hasta `LevelLow` o 20 segundos y enciende `Green` al terminar; `Amber` queda encendida mientras corre el ciclo, y el paro de emergencia termina el ciclo y enciende `Red`. El escenario pulsa Start a los {{t:200}} ms, acciona el paro de emergencia a los {{t:1000}} ms, pulsa Start a los {{t:2000}} ms con el paro todavía pulsado, libera el paro a los {{t:3000}} ms y vuelve a pulsar Start a los {{t:4000}} ms. Acciona el paro por segunda vez a los {{t:16000}} ms, mientras el tanque se vacía, lo libera a los {{t:17000}} ms y vuelve a pulsar Start a los {{t:18000}} ms. Después de cada liberación las válvulas deben seguir cerradas hasta esa pulsación. A los {{t:36000}} ms la válvula de vaciado se atasca cerrada: el ciclo que empieza a los {{t:36500}} ms nunca llega a `LevelLow`, y solo el límite de veinte segundos lo termina.

Las variables internas también están declaradas. `Step` guarda el número del paso: 0 reposo, 1 llenado, 2 retención, 3 vaciado. Los temporizadores `FillT` y `HoldT` miden el llenado y la retención, y `DrainT` limita el vaciado. `DrainLimit` es para la salida de `DrainT`, y `Done` recuerda que un ciclo terminó.

Guarde su programa y pulse {{ui:learn.check}}.
