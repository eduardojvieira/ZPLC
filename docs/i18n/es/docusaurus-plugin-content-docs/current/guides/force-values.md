---
slug: /guides/force-values
id: force-values
title: Forzar un valor
sidebar_label: Forzar valores
description: 'Mantenga una entrada o una variable en un valor mientras un programa se ejecuta, y vea qué hace un forzado y qué lo borra.'
tags: [how-to, debugging, force, simulation]
---

# Forzar un valor

Un forzado mantiene una variable en un valor que usted elige, sin importar lo que el programa le asigne. Úselo en el simulador para probar una rama de la lógica sin escribir un escenario, y para ver cómo reacciona el programa ante una entrada difícil de producir.

:::danger Forzar es una acción humana
En el simulador un forzado es inofensivo. En un controlador conectado a una planta, un forzado puede arrancar un motor. Requiere una persona con la autoridad para hacerlo y un procedimiento de la instalación.

Los asistentes de IA y el servidor MCP nunca fuerzan un valor, nunca cambian RUN/STOP, nunca graban firmware, nunca despliegan y nunca abren un puerto serie en un equipo ni en una sesión que maneja una persona (regla 8 de AGENTS.md). Un agente puede fijar entradas y avanzar paso a paso un simulador privado suyo, uno que el servidor MCP arranca solo para ese agente; eso no es un forzado y nunca llega a su simulador ni a su controlador. Un forzado siempre parte del clic de una persona o de su comando en la consola. Vea [IA, privacidad y revisión humana](../ide/ai-privacy.md).
:::

## En el simulador

1. Compruebe que el selector de destino de la barra de comandos dice **Simulación** y pulse **Ejecutar** (F5). Ejecutar compila el proyecto cuando la compilación está desactualizada, y una simulación no necesita **Conectar**.
2. Abra la pestaña **Observación**. En la tabla que está debajo de **E/S en vivo**, pulse **+** (**Agregar a observación**), escriba el nombre de la variable y pulse **Agregar**.
3. Marque **Forzar** en la fila de la variable. La línea de estado dice **1 forzado activo**, y el valor en la tabla lleva la marca **(forzado)**.
4. Haga doble clic en la celda **Valor**, escriba el valor y pulse Enter. El programa lee el valor forzado a partir del siguiente ciclo.
5. Desmarque **Forzar** para devolver la variable al programa.

![La tabla Watch con una variable forzada y el estado 1 active force (interfaz en inglés)](/img/screens/guide-force.png)

El panel **E/S en vivo**, al comienzo de la pestaña Observación, enumera cada entrada que declara el programa en ejecución. Una `BOOL` tiene un interruptor (**Poner TRUE** y **Poner FALSE**) y un pulsador **Mantener**; un número tiene un control deslizante, o un cuadro con **Aplicar**. **Forzar** allí mantiene la entrada en su valor actual, y **Aplicar** cambia entonces el valor forzado. En el simulador, una entrada que usted libera vuelve al valor que tenía antes del forzado. Hay una excepción: mientras se ejecuta una escena de planta, una entrada que no tiene sensor en la escena, pero cuyo byte está entre los que la escena escribe, conserva el valor forzado hasta que usted la fija de nuevo.

### Entradas que comparten un byte

`%I0.0` a `%I0.7` son ocho bits de un mismo byte, y el runtime mantiene bytes completos. Un forzado de `%I0.1` cambia solo ese bit, pero también mantiene los otros siete en el valor que tienen en ese momento: hasta que usted lo libere, no los cambian ni el programa ni una entrada real. Lo mismo vale para los bits de un byte de salida.

- ZPLC nombra las variables declaradas que también mantiene. En una placa las nombra la pregunta previa al forzado. Mientras dura el forzado, también en el simulador, están junto a la cuenta de forzados de la tabla de observación: **También se retienen**.
- Mientras dura el forzado, esas variables llevan la marca **Retenido** en la tabla de observación y en **E/S en vivo**, y allí no se pueden fijar. Se pueden forzar.
- Cuando usted libera uno de dos forzados del mismo byte, su variable conserva su valor y lleva la marca **Retenido** hasta que libere el otro.
- Después de conectar una placa que ya mantiene un byte así, ZPLC no puede saber qué bit se forzó. Cuenta un forzado para el byte (`%IB0`) y marca sus variables como **Retenido**. **Liberar todos los forzados** lo libera.

:::warning No fuerce un byte que contiene una parada real
Si un botón de arranque y uno de parada están cableados al mismo byte de entrada, un forzado de la entrada de arranque también mantiene la de parada. Una pulsación del botón de parada real no llega al programa hasta que usted libere el forzado.
:::

## Qué hace un forzado

| Evento                                                   | Forzados                                                          |
| -------------------------------------------------------- | ----------------------------------------------------------------- |
| El programa asigna la variable                           | Gana el valor forzado                                             |
| Un mensaje Modbus, MQTT o de nube escribe la variable    | El valor forzado permanece                                        |
| Una variable retentiva se almacena mientras está forzada | Se almacena el valor del programa, no el forzado                  |
| Pausa, paso y reanudación                                | Se conservan                                                      |
| Detención                                                | Se borran, y la imagen de salida se pone en cero                  |
| Una falla del runtime                                    | Se borran, como con la detención                                  |
| Carga de un programa nuevo                               | Se borran: una carga es un arranque en frío                       |
| Desconectar una placa, o cambiar el destino              | Se liberan: ZPLC lo dice y pregunta antes                         |
| Una prueba de escenario                                  | Se conservan, y la prueba no los ve: corre en un simulador propio |

Un forzado admite los tipos de hasta 32 bits. [Pausa, reanudación, paso y parada](../runtime/scheduler.md#pausa-reanudación-paso-y-parada) tiene la tabla completa y sus pruebas, incluido lo que hace una salida forzada en la primera confirmación después de una reanudación.

## En un controlador

En una placa conectada, una persona fuerza desde la tabla de observación, y ZPLC pregunta antes: **Forzar variable** confirma un forzado, y también pregunta al liberarlo o cambiarlo. **Desconectar** y un cambio de destino liberan todos los forzados, así que una salida puede cambiar de inmediato, mientras el programa de la placa sigue en ejecución con sus salidas encendidas. ZPLC dice las dos cosas antes de que usted confirme. Para detener el programa, pulse **Detener** antes de desconectar. Una persona ante la consola del dispositivo tiene las mismas operaciones en el shell:

```bash
zplc dbg force list
zplc dbg force set <addr> <hexbytes>
zplc dbg force clear <addr>
zplc dbg force clear_all
```

`zplc dbg force set` mantiene una dirección en los bytes que usted indica, en hexadecimal, y prevalece sobre las asignaciones del propio programa. `zplc stop` borra la tabla de forzados. Nunca deje un forzado en un controlador que nadie vigila.

ZPLC ofrece un forzado por nombre y la edición de un valor en **Observación** solo cuando sabe que la placa tiene la compilación del mapa abierto. Cuando no lo sabe, la casilla Forzar y la celda Valor se deshabilitan, y la ayuda de la casilla Forzar dice cuál es el caso: la placa tiene otro programa (cargue esta compilación); ZPLC todavía no sabe qué programa tiene la placa (compile de nuevo o cierre la Terminal para que ZPLC vuelva a preguntar, y no cargue el programa para averiguarlo); o el firmware no dice qué programa tiene (solo cargar esta compilación en esta conexión permite forzar sus variables por nombre). Un forzado que la tabla ya muestra se puede liberar igualmente. En ese caso ZPLC tampoco lee de la placa valores de **Observación** ni del editor con el mapa de la compilación abierta. Cuando la placa libera un forzado, un aviso suma los nombres de los forzados liberados hasta ese momento, dice que la placa los liberó y que desde ese momento los manejó el programa, y permanece hasta que usted lo cierre o se conecte otra placa. Un forzado de antes de una conexión nueva que esta placa no mantiene se indica como tal, y un nombre sale del aviso cuando usted vuelve a forzar la variable.

Un forzado siempre pertenece a una sesión. Un forzado escrito en la consola abre la sesión del enlace de la consola, o se une a la que la aplicación ZPLC mantiene en él, y termina con esa sesión:

- cuando la sesión se cierra o la toma otro enlace;
- tras el tiempo de inactividad (`CONFIG_ZPLC_PROTO_SESSION_IDLE_S`, 30 s por defecto; otro comando de forzado cuenta como actividad);
- de inmediato cuando se pierde el enlace y el controlador lo informa (en USB CDC ACM, cuando baja DTR).

En una consola USB CDC ACM (la Raspberry Pi Pico), el dispositivo ve caer el enlace cuando baja DTR, lo que ocurre cuando la computadora cierra el puerto. Si usted desconecta el cable, el puerto también se cierra normalmente, pero con una segunda alimentación en la placa el controlador USB de la Pico informa la desconexión como una suspensión y mantiene DTR presente: el dispositivo no ve perder la línea y el forzado termina solo por el tiempo de inactividad (30 s por defecto). Una consola que no informa de la línea (el puerto USB-Serial/JTAG del ESP32-S3, una UART simple) se libera por el tiempo de inactividad. Mientras otro enlace mantenga la sesión, el forzado se rechaza.

La placa suelta los forzados de una sesión tras 30 s sin actividad (`CONFIG_ZPLC_PROTO_SESSION_IDLE_S`, 30 s por omisión). Mientras ZPLC está conectado a un firmware que habla el enlace con tramas, mantiene viva la sesión, así que un forzado permanece hasta que usted lo libere o la sesión termine. Tirar del cable nunca es una forma de liberar un forzado: la placa puede mantenerlo hasta el tiempo de inactividad o hasta que el enlace termine de una forma que la placa vea. Con ese firmware, si ZPLC vuelve a conectarse y la placa aún mantiene forzados de antes, ZPLC no abre una sesión nueva sobre ellos: se rechazan un forzado, una escritura o la liberación de un solo forzado, y el mensaje dice que libere todos los forzados e inténtelo de nuevo. **Detener**, **Restablecer**, **Cargar** y **Liberar todos los forzados** siguen funcionando.

## Qué devuelve una liberación

Un forzado liberado da a cada bit el valor que el programa le dio por última vez, o el valor que tenía antes del forzado si el programa nunca lo escribió, de modo que las salidas siguen al programa. Un programa que escribe una salida de un byte cambia solo esa salida: las demás del mismo byte no conservan el valor forzado.

Un programa que escribe un byte de salida completo a partir de su propio valor puede conservar los bits forzados después de la liberación: con `b` en `%QB0`, `b := b AND 16#FE;` los devuelve, pero `b := (b AND 16#FE) OR 16#01;` no. Escriba los bits uno por uno, como en `b.0 := TRUE;`, o mire la salida después de liberar el forzado.

Un programa que calcula con el valor forzado conserva su propio resultado: con `Motor := (Start OR Motor) AND NOT Stop;`, forzar `Motor` a TRUE hace que el programa lo enclave, y sigue encendido después de la liberación hasta `Stop`. Mire la salida después de liberar un forzado.

:::warning Una placa con el firmware de 2.0.0 o 2.0.1 puede dejar una salida encendida
Ese firmware puede mantener encendida una salida forzada después de la liberación, cuando el programa nunca escribe esa salida pero escribe otra del mismo byte: `%Q0.1` sigue encendida porque el programa escribe `%Q0.0`. La lista de forzados está vacía y el programa no la apaga.

Hasta que grabe un firmware posterior ([Grabar el firmware](./flash-firmware.md)), mire la salida después de liberar un forzado sobre ella. Si sigue encendida, detenga el programa: **Detener** apaga todas las salidas, o les da el valor seguro que declara el proyecto. Después arranque el programa de nuevo.

Ese firmware también almacena el valor forzado de una variable retentiva. Si se corta la energía mientras usted fuerza una, la variable tiene el valor forzado cuando la placa arranca de nuevo: compruébela antes de arrancar el programa.

La simulación de ZPLC 2.0.0 y 2.0.1 hace lo mismo en los dos casos.
:::

## Qué está verificado y qué no

| Parte                                                                                                                                    | Verificado                                                                                                                                  | Nivel                     |
| ---------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------- |
| Un forzado mantiene un valor frente al programa y frente a una escritura externa                                                         | Pruebas de C y de Zephyr, y un recorrido en la aplicación real                                                                              | Host y `native_sim`       |
| La pausa y el paso conservan los forzados, y la detención y una falla los borran                                                         | Pruebas del planificador                                                                                                                    | Host, `native_sim` y QEMU |
| Un forzado de consola termina con su sesión: cierre, toma, tiempo de inactividad, línea caída; la salida sigue al programa               | Pruebas del motor y del núcleo; la prueba del enlace del dispositivo con la imagen real (allí no se puede bajar DTR)                        | Host y `native_sim`       |
| Tras una liberación, ningún bit conserva el valor forzado salvo que el programa haya calculado con él                                    | Pruebas del núcleo con programas y forzados al azar, y cada forma de escribir un bit en los cinco lenguajes, también con los bytes de 2.0.1 | Host                      |
| Que DTR baje en el puerto USB de la Pico termina la sesión; una suspensión con segunda alimentación mantiene DTR y espera la inactividad | No se ejecutó en una placa                                                                                                                  | Ninguno                   |
| Una entrada de un programa se puede fijar o forzar por su propio nombre                                                                  | Recorrido 37 en la aplicación real                                                                                                          | Host                      |
| El efecto de un forzado en un pin físico                                                                                                 | Sin probar                                                                                                                                  | Ninguno                   |

## Vea también

- [Ejecutar y observar un programa](../ide/run-and-watch.md#es-en-vivo): el panel de E/S en vivo y el límite de la depuración.
- [El shell de ZPLC](../operations/shell.md): todos los comandos de depuración.
- [Seguridad y limitaciones](../safety-and-limitations.md).
