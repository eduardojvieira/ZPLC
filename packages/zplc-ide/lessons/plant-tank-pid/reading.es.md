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

## Tres términos: proporcional, integral, derivativo

En la lección anterior la entrada se abría en proporción al error, la consigna menos el nivel. Ese lazo tiene un desvío: cuando el vaciado saca agua, solo un error restante mantiene abierta la entrada, así que el nivel se estabiliza por debajo de la consigna. Un lazo **PID** agrega dos términos más al proporcional.

- **P, proporcional**: `KP` por el error de ahora. Un error grande abre mucho la entrada; uno pequeño la abre poco.
- **I, integral**: `KI` por la suma del error a lo largo del tiempo. Mientras quede algún error, este término sigue creciendo, así que sigue abriendo la entrada hasta que el error desaparece. Elimina el desvío, y puede llevar el nivel más allá de la consigna.
- **D, derivativo**: `KD` por la rapidez con que cambia el error. Cuando el nivel sube rápido hacia la consigna, este término reduce la salida y amortigua el sobrepaso.

`PID_Compact` es un bloque de función que calcula los tres términos y los suma. Sus entradas son la consigna (`SP`) y el valor de proceso (`PV`) en la misma unidad, las tres ganancias (`KP`, `KI`, `KD`), el tiempo de ciclo de escaneo en segundos (`DT`) y los límites inferior y superior de la salida (`OUT_MIN`, `OUT_MAX`). Su salida `OUT` se mantiene dentro de esos límites. Llame al bloque en cada ciclo de escaneo, fuera de cualquier `IF`, para que su suma del error y su último error estén al día. Es un bloque propio de ZPLC, no equivale a la instrucción del mismo nombre de Siemens: tiene otras entradas, no se sintoniza solo y no tiene anti-windup, así que la integral sigue creciendo mientras la salida está en un límite.

`DT` debe ser el tiempo entre dos llamadas. La tarea de esta lección se ejecuta cada {{t:10}} ms, así que `DT` vale `0.01`. Un `DT` equivocado cambia el peso de los términos integral y derivativo sin ningún mensaje.

## Ejemplo resuelto

Un horno eléctrico mantiene 150 °C. Contra sus pérdidas de calor necesita el calentador al 30 por ciento. Esto es lo que hace cada ajuste, calculado con la fórmula.

Con P sola, la salida es `KP` por el error. Para dar 30 por ciento, el lazo necesita un error de 30 dividido por `KP`, así que el horno se estabiliza esa distancia por debajo de 150 °C:

| `KP` (por ciento por °C) | Error que da 30 % | El horno se estabiliza en |
| ------------------------ | ----------------- | ------------------------- |
| 2                        | 15 °C             | 135 °C                    |
| 5                        | 6 °C              | 144 °C                    |
| 10                       | 3 °C              | 147 °C                    |

Un `KP` mayor achica el desvío, pero nunca lo elimina: sin error, P no da nada. Un `KP` demasiado grande hace que una perturbación pequeña lleve el calentador de 0 a 100 por ciento y de vuelta.

Ahora agregue un término integral con `KI` en `0.5` y deje `KP` en `10`. A 147 °C el error es de 3 °C, así que cada segundo el término integral crece `0.5` por `3`, es decir, 1,5 por ciento. El calentador pasa del 30 por ciento, el horno se calienta y el error se achica. El término integral deja de crecer solo cuando el error es cero; entonces él solo da el 30 por ciento y P no da nada. En el camino el horno tiende a pasar de 150 °C, porque el término integral todavía es grande cuando el error llega a cero. Un `KD` pequeño frena la salida mientras la temperatura sube rápido y amortigua ese sobrepaso.

El horno no es el tanque: el tanque tiene un vaciado que cambia durante la ejecución y un nivel que acumula el caudal, y usted elige sus ganancias a partir de lo que hace su nivel.

## Errores comunes

- Llamar a `PID_Compact` dentro de un `IF`. En los ciclos de escaneo en que no se llama, su suma del error y su último error se detienen, y la salida salta cuando la llamada vuelve.
- Dar `SP` y `PV` en unidades distintas, como la consigna en metros y el nivel crudo en cuentas.
- Un `DT` que no es el tiempo entre dos llamadas. Con un `DT` diez veces demasiado grande, el término integral crece diez veces demasiado rápido.
- Empezar con un `KI` grande. El término integral crece mientras el nivel todavía está lejos de la consigna y lo hace pasarse; empiece con `KP` solo y después agregue un `KI` pequeño.
- Olvidar `OUT_MIN` y `OUT_MAX`. La entrada admite de 0 a 100 por ciento.

## Compruébelo usted

```quiz
question: Un lazo con P sola necesita 30 por ciento de salida para mantener su consigna, y KP vale 5 por ciento por unidad. ¿Dónde se estabiliza?
options:
  - { text: '6 unidades por debajo de la consigna, porque 5 por 6 es el 30 por ciento que necesita', correct: true, feedback: 'Correcto. Con P sola, solo un error restante da salida.' }
  - { text: 'En la consigna, porque P es suficientemente grande', feedback: 'En la consigna el error es cero, así que P da salida cero, no 30 por ciento.' }
  - { text: '30 unidades por debajo de la consigna', feedback: 'La salida es KP por el error: 30 por ciento necesita un error de 30 dividido por 5.' }
```

```quiz
question: ¿Qué elimina el desvío que deja P sola?
options:
  - { text: 'El término integral, que sigue creciendo mientras quede algún error', correct: true, feedback: 'Correcto. Deja de crecer solo cuando el error es cero.' }
  - { text: 'El término derivativo, que reacciona al error', feedback: 'El término derivativo reacciona a la rapidez con que cambia el error. Un desvío fijo no cambia, así que D no da nada.' }
  - { text: 'Un OUT_MAX mayor', feedback: 'OUT_MAX solo limita la salida. El desvío viene de que P necesita un error para dar alguna salida.' }
```

## Qué hará en la práctica

El proyecto inicial `src/TankLevel.st` ya escala el nivel y la consigna a metros (`LevelM`, `SetM`) y declara la instancia `Pid` de `PID_Compact`, pero `FillCmd` queda en 0 por ciento y el tanque queda vacío. Usted llamará a `Pid` para que la entrada mantenga el nivel en la consigna, elegirá `KP`, `KI` y `KD` a partir de lo que hace el nivel, pasará el potenciómetro de vaciado a la válvula de descarga, mostrará el nivel en el indicador numérico y encenderá `Green` mientras el nivel esté dentro del 5 por ciento de la consigna. El escenario sube la consigna a 0,5 m a los {{t:200}} ms, abre el potenciómetro de vaciado al 40 por ciento a los {{t:40000}} ms y baja la consigna a 0,3 m a los {{t:70000}} ms. Guarde su programa y pulse {{ui:learn.check}}.
