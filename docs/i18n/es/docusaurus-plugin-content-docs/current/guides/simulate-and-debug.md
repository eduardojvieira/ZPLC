---
slug: /guides/simulate-and-debug
id: simulate-and-debug
title: Simular y depurar un programa
sidebar_label: Simular y depurar
description: 'Ejecute un programa en el simulador, observe sus variables, deténgalo en un punto de interrupción, avance ciclo a ciclo y lea la traza.'
tags: [how-to, debugging, simulation, breakpoints]
---

# Simular y depurar un programa

Ejecute un programa en su computadora, observe cómo cambian sus variables, deténgalo en una línea y avance un ciclo a la vez. El simulador usa la misma máquina virtual y el mismo planificador que una placa, así que lo que aprende aquí es lo que hace la lógica.

:::note Un resultado en el host
El simulador muestra lo que hace la lógica. No modela los pines, los controladores ni el tiempo real de una placa. Un programa que se comporta bien en el simulador no ha demostrado comportarse bien en una placa.
:::

## Qué simulador se ejecuta

ZPLC elige el simulador por usted.

| Simulador      | Cuándo                                                                                                   | Qué es                                                                                                                                                                                                      |
| -------------- | -------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Runtime nativo | Es el predeterminado, siempre que pueda iniciar                                                          | Un programa aparte que la aplicación de escritorio supervisa. El ciclo de escaneo, la memoria retentiva y los bloques de comunicación siguen las reglas del firmware                                        |
| Respaldo WASM  | Solo cuando el runtime nativo no puede iniciar (falta su binario o falló su protocolo de enlace inicial) | El mismo código de sesión compilado a WebAssembly. Es limitado: el selector de destino dice **Simulación, limitada**, y la línea de estado dice **Simulación · runtime de software** y enumera lo que falta |

El respaldo conserva la pausa, la reanudación, el avance por ciclo y los puntos de interrupción, pero no tiene bloques de red, ni puerto serie, ni pines, y su tiempo sigue la ventana de la aplicación. Los detalles y la evidencia están en [Runtime de software](../runtime/browser-runtime.md). Una copia de ZPLC compilada desde el código fuente necesita que el runtime nativo se compile una vez con `bun run build:runtime`.

## 1. Compilar y ejecutar

1. Compile el proyecto (**Compilación**, luego **Compilar**).
2. Compruebe que el selector de destino de la barra de comandos dice **Simulación** y pulse **Ejecutar** (F5). Una simulación no necesita **Conectar**. La línea de estado dice **En ejecución**, y su botón **Detalles** muestra la cantidad de ciclos.
3. Abra la pestaña **Observación**. En la tabla que está debajo de **E/S en vivo**, pulse **+**, escriba el nombre de una variable y pulse **Agregar**. Su valor sigue al programa. Haga doble clic en un valor para escribirlo.

![La pestaña Watch de ZPLC con una variable del programa en ejecución (interfaz en inglés)](/img/screens/guide-watch.png)

[Blink sin hardware](../tutorials/blink-without-hardware.md) hace esto con un primer proyecto.

## 2. Detenerse en un punto de interrupción

Cualquier programa sirve. Este cuenta sus ciclos, así que una detención muestra el valor del ciclo que la alcanzó.

![El editor detenido en un punto de interrupción, con la fila Trace en paused (interfaz en inglés)](/img/screens/guide-breakpoint.png)

```st runnable
PROGRAM Counter
VAR
    Count : DINT;
    Armed : BOOL := TRUE;
END_VAR

IF Armed THEN
    Count := Count + 1;
END_IF;
END_PROGRAM
```

1. Haga clic en el margen del editor junto a `Count := Count + 1;`. Un punto marca la línea.
2. Pulse **Ejecutar**. El ciclo se detiene al llegar a la instrucción. La barra de herramientas ofrece **Reanudar** (F5), el editor marca la línea, **Salida** dice `Punto de interrupción alcanzado en PC=0x..., línea N` y la pestaña **Traza** muestra una fila que dice **En pausa**. Cada fila de **Traza** es un ciclo, el más reciente primero, con su tiempo y el valor de las salidas y entradas del programa (hasta ocho, de los primeros 8 bytes de cada imagen; una nota avisa cuando hay más). El tiempo empieza en cero en cada ejecución: **Ejecutar** después de **Detener**, de un reinicio o de una falla lo inicia otra vez. No avanza mientras el programa está en pausa ni al ejecutar paso a paso, y el tiempo de la pausa cuenta al reanudar.
3. Lea **Observación**. Los valores son los del ciclo que se detuvo. Fije una entrada, o [fuerce un valor](./force-values.md), y vuelva a leer.
4. Pulse **Reanudar** (F5) para terminar el ciclo y seguir hasta la siguiente detención, o **Avanzar un ciclo** (F10) para ejecutar un ciclo y detenerse en el siguiente límite de ciclo o en el siguiente punto de interrupción.

Un punto de interrupción también puede estar en una línea de lista de instrucciones, un peldaño de escalera, un bloque FBD, y un paso o una transición SFC. El mapa de depuración relaciona las instrucciones de máquina con el elemento que usted editó.

En la simulación, los puntos de interrupción necesitan un programa con una sola tarea. En un proyecto con más de una tarea el simulador los rechaza: los puntos quedan huecos, y un aviso y **Salida** dicen por qué, antes de que usted espere una detención que no va a llegar.

## 3. Qué conserva cada control

**Pausar** (F6), **Avanzar un ciclo** (F10) y **Reanudar** (F5) conservan las salidas, los forzados y las variables. **Detener** (Mayús+F5) pone las salidas en cero y borra los forzados. **Reiniciar** (F8) detiene el programa y borra más: las variables vuelven a sus valores iniciales, y **Ejecutar** empieza desde el primer ciclo. La diferencia está en las variables retentivas. En la simulación también vuelven a sus valores iniciales. En una placa se conservan: el runtime las almacena cuando detiene el programa y las restaura ([Qué descarta los valores](./retained-variables.md#3-qué-descarta-los-valores)).

[Pausa, reanudación, paso y Stop](../ide/run-and-watch.md#pausa-reanudación-paso-y-stop) tiene la tabla de lo que conserva cada uno, y [la página del planificador](../runtime/scheduler.md#pausa-reanudación-paso-y-parada), las pruebas que la respaldan. En una placa, pausar, avanzar y detener también llevan las salidas físicas a su estado seguro.

## 4. Averiguar por qué falló una prueba

Una ejecución manual muestra un solo camino. Una [prueba de escenario](./scenario-tests.md) dice lo que el programa debe hacer y avisa cuando un cambio lo rompe. Cuando un escenario falla, la falla indica el instante. Ejecute hasta ese ciclo con un punto de interrupción y lea la pestaña Observación allí.

## Qué está verificado y qué no

| Parte                                                                                           | Verificado                                                                 | Nivel               |
| ----------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- | ------------------- |
| Un punto de interrupción se enlaza y detiene el ciclo, y Reanudar termina el ciclo interrumpido | Ejecuciones guionadas de la aplicación real, y las suites del planificador | Host y `native_sim` |
| Un forzado fijado en un punto de interrupción lo ve el resto del ciclo                          | Una ejecución guionada de la aplicación real                               | Host                |
| Pausar, avanzar y detener conservan y borran lo que dice la sección 3                           | Las suites de Zephyr en `native_sim` y QEMU                                | Destino emulado     |
| Las mismas detenciones en una placa                                                             | Sin probar                                                                 | Ninguno             |

## Vea también

- [Ejecutar y observar un programa](../ide/run-and-watch.md#límite-de-la-depuración): qué muestran las observaciones, las trazas y los forzados.
- [El shell de ZPLC](../operations/shell.md): los comandos de depuración de un dispositivo.
- [Seguridad y limitaciones](../safety-and-limitations.md).
