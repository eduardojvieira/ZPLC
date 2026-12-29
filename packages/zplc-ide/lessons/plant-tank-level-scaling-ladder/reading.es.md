## La máquina

Esta estación es un tanque de control continuo de nivel: en lugar de interruptores de todo o nada y válvulas fijas, un transmisor de nivel informa la altura del líquido como un número entero crudo, y válvulas proporcionales se abren a cualquier porcentaje de 0 a 100 %. Dos potenciómetros en el panel del operador fijan la consigna de nivel y una perturbación manual de vaciado, un indicador numérico muestra el nivel en metros y una lámpara verde indica cuándo el nivel está en objetivo.

![La escena de control de nivel de un tanque como la abre la vista 3D. Un tanque alto y transparente está sobre patas cortas en el centro, con una escala de nivel de 0 a 1 en su lado derecho. Una válvula proporcional de entrada está en la tubería de arriba, y una válvula proporcional de salida en la tubería de abajo. A la izquierda hay dos potenciómetros sobre pedestales: SetPoint delante y DrainPot detrás. A la derecha están una torre de tres luces y, sobre un pedestal más alto, el indicador numérico LevelDisplay con cifras rojas. Cinco etiquetas dan a cada componente su nombre, su tipo y sus variables y señales.](images/machine.es.png)

La estación tiene cinco componentes. Las tablas dicen qué es cada uno en una planta real y qué significa su señal para su programa. La variable del PLC es el nombre que usa el programa: el mapa de planta de la lección une cada señal de la escena con ella.

| Componente     | Tipo               | Qué es en una planta real                                                                                                       |
| -------------- | ------------------ | ------------------------------------------------------------------------------------------------------------------------------- |
| `Tank1`        | Tanque             | Un tanque de proceso que se llena por una válvula de entrada y se vacía por una de salida, con instrumentos que miden su nivel. |
| `SetPoint`     | Potenciómetro      | Una perilla del panel del operador que fija un valor, como una velocidad o una consigna.                                        |
| `DrainPot`     | Potenciómetro      | Una perilla del panel del operador que fija un valor, como una velocidad o una consigna.                                        |
| `LevelDisplay` | Indicador numérico | Un pequeño indicador del panel del operador que muestra un número que envía el programa.                                        |
| `StackLight1`  | Torre de luces     | Una torre de lámparas de colores que muestra a distancia qué hace la máquina.                                                   |

| Variable del PLC | Señal                | Dirección y tipo                            | Significado                                                                    |
| ---------------- | -------------------- | ------------------------------------------- | ------------------------------------------------------------------------------ |
| `LevelRaw`       | `Tank1.level`        | Entrada del PLC · INT, 0 a 27648 = 0 a 1 m  | El nivel del líquido en el tanque.                                             |
| `FillCmd`        | `Tank1.fill`         | Salida del PLC · REAL, 0 a 100 %            | La válvula de entrada: abierta o cerrada (BOOL), o cuánto está abierta (REAL). |
| `DrainCmd`       | `Tank1.drain`        | Salida del PLC · REAL, 0 a 100 %            | La válvula de salida: abierta o cerrada (BOOL), o cuánto está abierta (REAL).  |
| `SetPointRaw`    | `SetPoint.value`     | Entrada del PLC · INT, 0 a 1000 = 0 a 1 m   | La posición a la que está girada la perilla.                                   |
| `DrainRaw`       | `DrainPot.value`     | Entrada del PLC · INT, 0 a 1000 = 0 a 100 % | La posición a la que está girada la perilla.                                   |
| `LevelShown`     | `LevelDisplay.value` | Salida del PLC · REAL, 0 a 1 m              | El número que se muestra.                                                      |
| `Green`          | `StackLight1.green`  | Salida del PLC · BOOL                       | TRUE enciende la lámpara verde.                                                |

Observe los rangos crudos: el transmisor del tanque informa de `0` a `27648` (un rango industrial habitual de entrada analógica) para `0` a `1 m`, mientras que ambos potenciómetros del panel informan de `0` a `1000`. Las válvulas y el indicador esperan valores `REAL` en porcentaje o en metros.

## Escalar con cajas en un peldaño

Una tarjeta de entrada analógica convierte una tensión o una corriente en un número entero (`INT`). El tanque informa de `0` a `27648` para `0` a `1 m`, y cada potenciómetro del panel informa de `0` a `1000`. Escale cada valor crudo una sola vez a unidades de ingeniería (`REAL`: metros, porcentaje) y haga el control en esas unidades.

El diagrama de escalera no tiene líneas de fórmula. Cada operación es una **caja** colocada en un peldaño: sus entradas a la izquierda y su resultado a la derecha, escrito en una variable. La corriente del peldaño habilita la caja: en un peldaño que sale del riel izquierdo sin ningún contacto, la caja se ejecuta en cada ciclo de escaneo.

- **MOVE** copia un valor en una variable. Mover el `INT` `LevelRaw` a una variable `REAL` da el mismo valor como `REAL`.
- **DIV**, **MUL** y **SUB** dividen, multiplican y restan sus dos entradas.
- **LIMIT** recibe un borde inferior (`MN`), un valor (`IN`) y un borde superior (`MX`), y da el valor mantenido entre los dos bordes.
- **GE**, **LE** y las demás cajas de comparación dan un BOOL. Dos de ellas una detrás de la otra en un peldaño deben estar ambas en TRUE para llegar a la bobina, como dos contactos en serie.

El orden importa. Una caja **DIV** que recibe dos valores `INT` divide números enteros y descarta la fracción: `13824` dividido por `27648` da `0`, no `0,5`. Mueva **primero** el valor crudo a una variable `REAL` y después divídalo por una constante `REAL` como `27648.0`.

Los peldaños se ejecutan de arriba abajo en cada ciclo de escaneo. Una caja que lee un valor escalado debe estar debajo del peldaño que lo escribe; si no, trabaja con el valor del ciclo de escaneo anterior.

## Ejemplo resuelto

Un horno de secado lee su temperatura de un sensor, `TempRaw`, de `0` a `4000` para `0` a `200` °C, es decir, 20 cuentas por grado. Un dial, `TargetRaw`, da de `0` a `500` para `0` a `200` °C, es decir, 2,5 cuentas por grado. El horno acciona un calentador a 4 por ciento por cada grado por debajo de la consigna, mantenido entre 0 y 100 por ciento, y enciende `CoolWarn` mientras el horno está más de 10 °C por debajo de la consigna. Su programa tiene ocho peldaños, con una caja cada uno:

| Peldaño | Caja  | Entradas                | Escribe           |
| ------- | ----- | ----------------------- | ----------------- |
| 1       | MOVE  | `TempRaw`               | `TempF`           |
| 2       | DIV   | `TempF`, `20.0`         | `TempC`           |
| 3       | MOVE  | `TargetRaw`             | `TargetF`         |
| 4       | DIV   | `TargetF`, `2.5`        | `TargetC`         |
| 5       | SUB   | `TargetC`, `TempC`      | `ErrC`            |
| 6       | MUL   | `4.0`, `ErrC`           | `Power`           |
| 7       | LIMIT | `0.0`, `Power`, `100.0` | `HeaterPct`       |
| 8       | GT    | `ErrC`, `10.0`          | bobina `CoolWarn` |

Siga una lectura a través de los peldaños. Con `TempRaw` en `2000` y `TargetRaw` en `300`, el peldaño 1 da `2000.0` y el peldaño 2 da `100.0` °C. Los peldaños 3 y 4 dan `300.0` y `120.0` °C. El error del peldaño 5 es `20.0`, el peldaño 6 da `80.0` y el límite del peldaño 7 lo deja en `80.0` por ciento. `20.0` es mayor que `10.0`, así que `CoolWarn` está encendida.

Más tarde el horno está caliente: `TempRaw` vale `2600`, que son `130.0` °C. El error ahora es `-10.0`, el peldaño 6 da `-40.0` y el peldaño 7 envía `0.0` por ciento al calentador. `CoolWarn` se apaga.

Este horno no pasa ningún potenciómetro a una segunda salida, y su lámpara mira un solo lado de la consigna. En la práctica, un segundo potenciómetro va a la válvula de descarga en porcentaje, y la lámpara verde queda encendida mientras el nivel está dentro del 5 por ciento de la consigna, por encima y por debajo.

## Errores comunes

- Dividir antes del MOVE. Una caja **DIV** que recibe `LevelRaw` y `27648` trabaja con números enteros y da `0` para cualquier nivel por debajo de 1 m: el programa lee un tanque vacío, mantiene abierta la entrada y el tanque se derrama.
- Comparar cuentas crudas. `LevelRaw` abarca `27648` y `SetPointRaw` abarca `1000`: comparar los dos valores crudos mezcla dos escalas.
- Omitir la caja **LIMIT**. Por encima de la consigna el error es negativo, y muy por debajo el producto supera `100.0`.
- Comprobar un solo lado de la banda, o usar una distancia fija en metros en lugar del 5 por ciento de la consigna.
- Colocar el peldaño que usa el nivel en metros por encima del peldaño que lo escribe.

> [!NOTE]
> Una entrada proporcional no tiene memoria: cuando se abre el vaciado, el nivel se estabiliza algo por debajo de la consigna, porque solo un error restante mantiene abierta la entrada. Los términos integral y derivativo del bloque `PID_Compact` eliminan ese desvío; el curso de planta en Texto Estructurado tiene una lección sobre él.

## Compruébelo usted

```quiz
question: Una caja DIV recibe LevelRaw, un INT en 13824, y la constante INT 27648. ¿Qué escribe?
options:
  - { text: '0, porque divide dos números enteros y descarta la fracción', correct: true, feedback: 'Correcto. Mueva primero el valor crudo a una variable REAL y después divida por 27648.0.' }
  - { text: '0.5, porque la variable del resultado es REAL', feedback: 'La división ya descartó la fracción antes de escribir el resultado.' }
  - { text: '1, porque la división redondea 0.5 hacia arriba', feedback: 'Una división de números enteros descarta la fracción hacia cero; no redondea.' }
```

```quiz
question: En el horno del ejemplo resuelto, TempRaw vale 2600 y TargetRaw vale 300. ¿Qué envía el peldaño 7 a HeaterPct?
options:
  - { text: '0.0, porque el error es -10.0 y la caja LIMIT mantiene -40.0 en su borde inferior', correct: true, feedback: 'Correcto. 130.0 °C está por encima de la consigna de 120.0 °C, así que el calentador recibe 0 por ciento.' }
  - { text: '-40.0, porque 4.0 por -10.0 es -40.0', feedback: 'Eso es lo que el peldaño 6 escribe en Power. La caja LIMIT del peldaño 7 nunca da menos de 0.0.' }
  - { text: '40.0, porque el calentador usa el tamaño del error', feedback: 'La caja SUB conserva el signo: un horno por encima de su consigna da un error negativo.' }
```

## Qué hará en la práctica

El proyecto inicial `src/TankLevel.ld.json` declara las tres entradas `INT` (`LevelRaw`, `SetPointRaw`, `DrainRaw`) y las cuatro salidas (`FillCmd`, `DrainCmd`, `LevelShown`, `Green`), y no tiene peldaños. Usted escalará el nivel y la consigna a metros con cajas, accionará `FillCmd` a 800 por ciento por cada metro de error, mantenido entre 0 y 100 por ciento, pasará `DrainRaw` a `DrainCmd` en porcentaje, mostrará el nivel en `LevelShown` y encenderá `Green` mientras el nivel esté dentro del 5 por ciento de la consigna. El escenario sube la consigna a 0,5 m a los {{t:200}} ms y abre el potenciómetro de vaciado al 40 por ciento a los {{t:40000}} ms.

Hay nueve variables `REAL` declaradas para el trabajo intermedio, así que usted no declara ninguna: `LevelF`, `SetF` y `DrainF` guardan los valores crudos como `REAL`; `LevelM` y `SetM` guardan metros; `Err` es el error; `Band`, `Lo` y `Hi` son el 5 por ciento de la consigna y los dos bordes de la banda verde.

Guarde su programa y pulse {{ui:learn.check}}.
