---
slug: /ide/run-and-watch
id: run-and-watch
title: 'Ejecutar y observar un programa'
sidebar_label: 'Ejecutar y observar'
description: 'Ejecutar, pausar, avanzar paso a paso y detener un programa, y leer y cambiar sus valores mientras corre.'
tags: [ide, user-guide]
---

# Ejecutar y observar un programa

Cómo ejecutar, pausar, avanzar paso a paso y detener un programa desde el entorno de trabajo, y cómo leer y cambiar sus valores mientras corre. Los puntos de interrupción y la traza están en [Simular y depurar](../guides/simulate-and-debug.md).

## Simulación y hardware

La simulación nativa es la forma de ejecutar un programa en su computadora. Necesita la aplicación de escritorio, que incluye el runtime nativo. Donde el runtime nativo no puede arrancar, la simulación se ejecuta en el runtime WebAssembly; la línea de estado lo dice y lista lo que no tiene (sin bloques de comunicación, sin serie, sin pines, el tiempo de la ventana de la aplicación). Vea [Runtime de software](../runtime/browser-runtime.md).

Ejecutar es una sola acción. En simulación, **Ejecutar** (F5) guarda el proyecto, lo compila si la compilación está desactualizada e inicia el programa, y no hay **Conectar**: la sesión de la simulación es implícita. El selector de destino de la barra de comandos, rotulado «Adónde va la ejecución», elige entre la simulación y la placa del proyecto, y pregunta antes de detener un programa en ejecución. **Conectar**, **Desconectar** y **Cargar** aparecen solo para una placa. Que Ejecutar guarde primero o pregunte lo decide la preferencia **Antes de ejecutar y compilar**, y **Guardar todo** (paleta de comandos) guarda de una vez todos los documentos modificados.

Las acciones de hardware son aparte: compilar el firmware del runtime, grabarlo, cargar un programa compilado, y luego ejecutar y depurar. Una persona inicia cada una de ellas. Vea [Cargar un programa](./deployment.md).

## Pausa, reanudación, paso y Detener {#pausa-reanudación-paso-y-stop}

La pausa, la reanudación y el paso mantienen el programa donde está. **Detener** termina el ciclo en curso y pone las salidas a cero, pero las variables conservan sus valores, y el siguiente **Ejecutar** continúa desde ellos. **Restablecer** hace que el programa empiece de nuevo desde sus valores declarados. La tabla vale para la simulación nativa y para el planificador de Zephyr de una placa conectada.

Si el simulador no responde a **Detener** en 5 segundos, ZPLC lo termina. Cuando el simulador termina sin que usted lo pida, un aviso lo dice: su proyecto no cambia, y **Ejecutar** inicia una simulación nueva.

| Acción                   | Imagen de salida                          | Forzados     | El ciclo                                                                                                                                   |
| ------------------------ | ----------------------------------------- | ------------ | ------------------------------------------------------------------------------------------------------------------------------------------ |
| Pausar (`F6`)            | Se conserva                               | Se conservan | Pausa entre ciclos.                                                                                                                        |
| Avanzar un ciclo (`F10`) | Se conserva, y muestra el ciclo ejecutado | Se conservan | Ejecuta un ciclo completo, o termina el ciclo detenido en un punto de interrupción.                                                        |
| Reanudar (`F5`)          | Se conserva                               | Se conservan | Un ciclo detenido en un punto de interrupción continúa desde allí.                                                                         |
| Detener (`Mayús+F5`)     | A cero                                    | Se borran    | Cada tarea vuelve a su punto de entrada, y un ciclo detenido en un punto de interrupción se descarta. Las variables conservan sus valores. |
| Restablecer (`F8`)       | A cero                                    | Se borran    | El programa espera **Ejecutar**. Su primer ciclo después de eso pone los valores declarados.                                               |

**Restablecer** trata las [variables retentivas](../guides/retained-variables.md) de forma distinta en cada lugar:

- **En la simulación las borra.** Usted no puede recuperar los valores anteriores. **Detener** las conserva.
- **En una placa las conserva.** La placa las guarda, vuelve a cargar su programa guardado y las restaura. Después de una falla, restaura las últimas guardadas antes de la falla.

Una falla borra la imagen y los forzados igual que Detener. En una placa, la pausa, el paso, Detener y Restablecer además llevan las salidas físicas a su estado seguro: apagadas, salvo que el proyecto declare otro valor seguro. [Pausa, reanudación, paso y parada](../runtime/scheduler.md#pausa-reanudación-paso-y-parada) muestra las salidas físicas en cada una de esas operaciones y nombra las pruebas de Zephyr que las respaldan, ejecutadas en `native_sim` y QEMU sin medir ninguna placa. Ninguna prueba cubre Restablecer en una placa: esa fila se leyó en el código del firmware. Para la simulación nativa, las comprobaciones están en `firmware/lib/zplc_core/tests/test_native_runtime_session.c`, donde Detener también pone a cero la imagen de entrada.

## Cuando un programa se detiene por una falla

Una división por cero, un índice fuera de su arreglo y un bucle que no termina son fallas: el runtime termina el ciclo, apaga las salidas, borra los forzados y no ejecuta más ciclos. ZPLC lo dice en cuatro lugares:

- La línea de estado dice **Falla**, con la causa y el lugar, por ejemplo **Falla: división por cero (Motor, línea 12)**. Un diagrama da el nombre de su programa, sin línea.
- Un aviso y **Salida** dan la causa, el lugar y qué hacer.
- El editor marca la línea, como en una pausa.
- La pestaña **Observación** conserva los valores que el programa tenía al detenerse y dice que son los últimos.

**En la simulación**, corrija el programa y pulse **Ejecutar**. No hace falta pulsar **Restablecer**: **Ejecutar** lo hace, así que el programa empieza de nuevo desde sus valores declarados, también en las variables retentivas.

**En una placa**, pulse **Restablecer** y luego **Ejecutar**. La placa rechaza **Ejecutar** antes de eso.

Nivel de evidencia: host. `packages/zplc-ide/src/runtime/programFault.test.ts` ejecuta las tres fallas en el runtime nativo y en el del navegador, y el recorrido 7b lo hace en la aplicación, con y sin planta. No se usó ninguna placa.

## La tabla de observación

Agregue una variable a la tabla de observación escribiendo su nombre; el campo ofrece las variables y los miembros del programa cargado mientras escribe. Para editar un valor, dele el foco y pulse Enter o `F2`, o haga doble clic. **Enter** escribe el valor, **Mayús+Enter** lo prepara, y **Escribir los valores preparados** escribe de una vez todo lo preparado (**Descartar lo preparado** lo descarta). Un valor preparado nunca se escribe por sí solo. La lista **Formato de visualización** muestra los valores por tipo, en decimal, hexadecimal, binario, como real o como tiempo, y un valor escrito como `16#FF`, `2#101` o `T#1s500ms` se lee en esa notación. El encabezado de una columna ordena las filas, y una tercera pulsación restaura el orden en que se agregaron las variables. **Liberar todos los forzados** se ofrece mientras hay forzados activos.

En una placa que no tiene la compilación del mapa de depuración, **Forzar** y la edición de valores se deshabilitan, y la ayuda de la casilla Forzar dice por qué, en tres casos: la placa tiene otro programa, ZPLC todavía no sabe qué programa tiene la placa, o el firmware no dice qué programa tiene; liberar sigue siendo posible. Un aviso de un forzado que la placa liberó suma los nombres y permanece hasta que usted lo cierre o se conecte otra placa. Con un firmware que habla el enlace con tramas, si el enlace se perdió mientras la placa mantenía forzados, ZPLC no abre una sesión nueva sobre ellos: se rechazan un forzado, una escritura o la liberación de un solo forzado, y el mensaje dice que libere todos los forzados e inténtelo de nuevo, mientras **Detener**, **Restablecer**, **Cargar** y **Liberar todos los forzados** siguen funcionando. Con un firmware que habla el enlace con tramas, ZPLC mantiene viva su sesión mientras está conectado; la placa suelta un forzado tras 30 s sin ZPLC, y tirar del cable nunca es una forma de liberar un forzado. Vea [Forzar un valor](../guides/force-values.md).

Nivel de evidencia: host. `packages/zplc-ide/src/components/watchTable.test.ts` cubre los formatos, los valores escritos, el orden y el autocompletado.

## E/S en vivo

La pestaña **Observación** (**Mostrar “Observación”** en el menú Ver y en la paleta de comandos) empieza con **E/S en vivo**, el panel del programa en ejecución: cada entrada y cada salida de su mapa de E/S, con su propio nombre. Abra usted la pestaña: ejecutar un programa no cambia la pestaña en la que está. Las entradas son cada variable asociada a la imagen de entrada (`AT %IX0.3`, `AT %IW2`) y cada `VAR_INPUT` de un programa; las salidas son cada variable asociada a la imagen de salida (`AT %QX0.5`). Cada fila tiene su tipo, su dirección y su valor en vivo, con el mismo vocabulario que la tabla de observación: TRUE, FALSE y un valor que no se ha leído son cada uno un glifo y una palabra, y un valor forzado dice que está forzado.

Una entrada se opera con el control que corresponde a su tipo:

- Un `BOOL` tiene un interruptor (**Poner TRUE** y **Poner FALSE**) que cambia solo su propio bit, y un pulsador (**Mantener**) que lo deja en TRUE mientras se pulsa, con el ratón o con Espacio o Enter.
- Un entero de hasta 16 bits tiene un control deslizante sobre el rango de su tipo.
- Cada otro tipo numérico tiene una casilla numérica con **Aplicar**.
- Un valor que no cabe en el tipo se rechaza con un mensaje antes de escribir nada.

Un cambio llega al programa en un límite de ciclo, nunca dentro de uno: el runtime pone la escritura en cola y la aplica cuando empieza el ciclo siguiente. La fila dice **Pendiente hasta el próximo ciclo** desde que usted actúa hasta que el runtime tiene el valor, y luego **Aplicado** un momento. Cuando el runtime no puede aplicar un cambio (la simulación está detenida, en pausa o en falla, o el simulador no informa la capacidad), los controles se deshabilitan y el panel dice por qué. Un programa en pausa se edita desde la tabla de observación, cuya escritura se toma al instante. **Forzar** mantiene una entrada en su valor actual, y **Aplicar** cambia entonces el valor forzado, en los tipos de hasta 32 bits; liberar el forzado devuelve la entrada. Mientras una [escena](../plant/scenes.md) corre con el programa, una entrada que establece la escena dice **Desde la planta** y queda bloqueada hasta que usted la fuerza. Las entradas de una [planta en vivo](../plant/live-plants.md) no se marcan ni se bloquean ([La planta en el entorno de trabajo](../plant/workspace.md#entradas-que-establece-la-planta)).

Ni el agente ni el servidor MCP pueden operar el panel de E/S en vivo. En hardware, las entradas se fuerzan desde la tabla de observación.

Nivel de evidencia: host, simulación POSIX nativa, no hardware. `packages/zplc-ide/src/runtime/declaredInputs.test.ts` y `packages/zplc-ide/src/components/Faceplate.test.tsx` cubren las listas, la codificación de cada tipo numérico y lo que dice el panel, `test_native_runtime_session.c` demuestra que una escritura espera al inicio del ciclo siguiente, y el recorrido 50 de `bun run test:journeys` opera un interruptor, un pulsador y un control deslizante en la aplicación real.

## Límite de la depuración

Las observaciones, las trazas, los puntos de interrupción y los forzados muestran solo lo que el adaptador conectado puede informar. Una traza del host no es evidencia de hardware, y forzar o ejecutar y detener en un sistema físico necesita autoridad humana explícita y un procedimiento de seguridad de la instalación. Las herramientas de IA y MCP no pueden forzar valores ni cambiar ejecutar y detener en un equipo ni en una sesión que maneja una persona; vea [IA y privacidad](./ai-privacy.md).
