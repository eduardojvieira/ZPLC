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

## Un lazo dibujado como diagrama

Un diagrama de bloques de función muestra un programa como bloques unidos por conexiones. Cada bloque tiene sus entradas a la izquierda y sus salidas a la derecha. Una conexión va de una salida a una entrada y lleva el valor de esa salida en cada ciclo de escaneo. Una salida puede alimentar varias entradas; cada entrada recibe como mucho una conexión.

- Un **bloque de variable** lee o escribe una variable. Escribir un número entero en una variable `REAL` da el mismo valor como `REAL`: así convierte el proyecto inicial el `INT` crudo del tanque, como lo haría un bloque `INT_TO_REAL`.
- Un **bloque de constante** da un valor fijo, como `27648.0` o una ganancia.
- Un bloque de operación, como **DIV**, calcula a partir de sus entradas.
- Un bloque de función, como **PID_Compact**, conserva su estado entre ciclos de escaneo: su suma del error y su último error.

El diagrama calcula en cada ciclo de escaneo desde las entradas hasta las salidas. Una entrada sin conectar no es un error: conserva el valor por defecto del bloque, que es cero para una ganancia. Por eso una conexión que falta cambia lo que hace el lazo sin ningún mensaje.

El bloque `PID_Compact` recibe las mismas entradas que la llamada de la lección anterior: `SP` y `PV`, las ganancias `KP`, `KI` y `KD`, el tiempo de ciclo de escaneo `DT` y los límites `OUT_MIN` y `OUT_MAX`. Su salida `OUT` va a la válvula. Es un bloque propio de ZPLC, no equivale a la instrucción del mismo nombre de Siemens: tiene otras entradas, no se sintoniza solo y no tiene anti-windup, así que la integral sigue creciendo mientras la salida está en un límite.

## Ejemplo resuelto

Un diagrama de horno lee su temperatura `TempRaw`, de `0` a `4000` para `0` a `200` °C, y la mantiene con un bloque `OvenPid`. Siga un valor desde el sensor hasta el calentador.

| Dónde                         | Valor    | Por qué                                       |
| ----------------------------- | -------- | --------------------------------------------- |
| `TempRaw`                     | `2000`   | el número entero crudo del sensor             |
| bloque de variable `TempRawR` | `2000.0` | el mismo valor escrito en una variable `REAL` |
| DIV de `TempRawR` y `20.0`    | `100.0`  | 20 cuentas por grado, así que 100 °C          |
| `PV` de `OvenPid`             | `100.0`  | la conexión desde la salida de DIV            |

Con el dial en 120 °C en `SP`, el error es `20.0`. Con `KP` en `4.0` y las otras dos ganancias en cero, `OUT` vale `80.0` por ciento, dentro de los límites `0.0` y `100.0`.

Ahora mire las entradas sin conectar. Deje `KD` sin conectar: el término derivativo es cero, y el horno se pasa como si `KD` nunca se hubiera ajustado. Deje `DT` sin conectar: vale cero, así que el bloque no suma nada a su suma del error y no calcula ninguna derivada. Los términos integral y derivativo quedan ambos en cero, aunque `KI` y `KD` estén conectados, y el lazo es P sola. Cada conexión que falta se ve solo en lo que hace la temperatura.

El horno tiene un solo bloque entre el sensor y el calentador, y sus valores no son los del tanque. En la práctica, el tanque necesita el nivel y la consigna escalados y las seis constantes en el bloque.

## Errores comunes

- Dejar una ganancia o `DT` sin conectar. El bloque usa cero, y el lazo funciona con menos términos de los que usted quería.
- Conectar a `PV` el nivel crudo, o `LevelRawR` antes de su división. La consigna está en metros y el nivel estaría en cuentas.
- Mantener la constante `0.0` en la salida `FillCmd` después de conectar `OUT`. Una salida recibe una conexión; borre primero la anterior.
- Cruzar dos constantes, como `KI` hacia `KD`. Cada constante debe llegar a la entrada de su nombre.

## Compruébelo usted

```quiz
question: KI y KD están conectados, pero DT queda sin conectar. ¿Qué hace el lazo?
options:
  - { text: 'Funciona como P sola, porque DT vale cero, así que la suma integral no crece y no hay derivada', correct: true, feedback: 'Correcto. Una entrada sin conectar conserva el valor por defecto del bloque, y los dos términos necesitan DT.' }
  - { text: 'El diagrama se niega a ejecutarse hasta que DT esté conectado', feedback: 'Una entrada sin conectar no es un error: conserva el valor por defecto del bloque.' }
  - { text: 'Usa por sí solo el tiempo de ciclo de la tarea', feedback: 'El bloque conoce el tiempo entre llamadas solo a través de DT.' }
```

```quiz
question: En el horno del ejemplo resuelto, TempRaw vale 3000. ¿Qué llega a PV?
options:
  - { text: '150.0, porque 3000.0 dividido por 20.0 es 150.0', correct: true, feedback: 'Correcto. 20 cuentas por grado.' }
  - { text: '3000.0, porque el bloque de variable ya lo hizo REAL', feedback: 'El bloque de variable solo cambia el tipo. El bloque DIV convierte cuentas en grados.' }
  - { text: '0, porque un número entero dividido por 20.0 descarta la fracción', feedback: 'TempRawR es un REAL, así que la división conserva la fracción.' }
```

## Qué hará en la práctica

En el proyecto inicial `src/TankLevel.fbd.json` el nivel, la consigna y el vaciado ya están convertidos a metros y porcentaje, el indicador numérico y la luz verde están conectados, y el bloque `Pid` está colocado con sus seis constantes al lado, sin conectar. Una constante `0.0` alimenta `FillCmd`, así que la entrada nunca se abre. Usted conectará la consigna escalada a `SP`, el nivel escalado a `PV` y cada constante a su entrada, borrará la constante `0.0` y conectará `Pid.OUT` a `FillCmd`. El escenario sube la consigna a 0,5 m a los {{t:200}} ms, abre el potenciómetro de vaciado al 40 por ciento a los {{t:40000}} ms y baja la consigna a 0,3 m a los {{t:70000}} ms. Guarde su programa y pulse {{ui:learn.check}}.
