---
title: 'La guía de la lección'
sidebar_label: 'La guía de la lección'
description: 'Dónde vive una lección en ZPLC: el índice del curso de la actividad Aprender, la página de lectura y Practicar, la disposición de la lección, y la guía de la barra lateral secundaria con sus etapas y su barra de acciones.'
tags: [learn, lessons, guide]
---

# La guía de la lección

Una lección de ZPLC tiene tres lugares. El **índice del curso**, en la actividad Aprender de la barra de actividades, es donde usted elige una lección. La **página de lectura** explica la idea de una lección antes de practicarla. La **guía**, en la barra lateral secundaria de la derecha, queda junto a su programa mientras trabaja: reúne las etapas, las pistas, el resultado de la última comprobación y los botones de la lección. Su título en la barra lateral es **Lección**.

El curso, sus rutas y sus módulos se describen en [Aprender](./index.md).

## Elija una lección: el índice del curso

Elija **Aprender** en la barra de actividades. Mientras no haya ninguna lección abierta, la barra lateral principal muestra el **Índice del curso**: primero las rutas de aprendizaje y después los módulos, cada uno de los cuales se abre y se cierra. Cada lección muestra su estado con un icono y una palabra, y la lección en la que usted trabaja dice **Lección actual**.

{/* capture-pending: screens/learn-outline-es.png (U3-D2) */}

- **Filtro.** Escriba en **Filtrar lecciones por título o id** para dejar solo las lecciones que coinciden. Cuando ninguna coincide, el índice lo dice.
- **Teclado.** El índice es un árbol: Arriba y Abajo pasan de una fila a otra, Derecha abre un módulo e Izquierda lo cierra, Inicio y Fin van a la primera y a la última fila. Una letra escrita sobre una fila va al filtro.
- **Lecciones bloqueadas.** Una lección bloqueada dice qué la desbloquea cuando usted la señala o le lleva el foco, por ejemplo "Se desbloquea al aprobar …". Elegirla no abre nada, y el motivo se anuncia.

Elegir una lección abre su página de lectura cuando la tiene; si no, ZPLC abre el proyecto de la lección y la guía. Mientras una lección está abierta, la guía la contiene, y la actividad Aprender no muestra el índice.

## Primero lea: la página de lectura

La página de lectura cubre el entorno de trabajo mientras usted lee. Mientras [la planta alimenta una placa](../plant/io-mode.md#qué-lo-termina-en-zplc-y-qué-no), la barra de estado queda encima de la página con **Dejar de alimentar la placa**. Su cabecera tiene **Volver al curso**, que abre el inicio de Aprender, y **Practicar**. Debajo nombra el módulo, el tiempo que lleva la lección y, en una ruta, su lugar, por ejemplo "Lección 3 de 26".

La página explica una idea con palabras sencillas, con figuras de escalera y diagramas de tiempos; un diagrama de tiempos también se abre como tabla, **Cambios de las señales en una tabla**. Las preguntas **Compruebe lo aprendido** no se califican ni se guardan. Un bloque **Pruébelo** es un programa de escalera pequeño que corre junto a su diagrama: mantenga pulsado un pulsador o cambie un interruptor, pulse **Ejecutar** y observe cómo cambian las lámparas y el peldaño. **Pausar** y **Restablecer** le permiten empezar de nuevo. Un bloque Pruébelo corre su propia simulación dentro de la página y nunca toca su proyecto.

Mientras la página está abierta, Tab se queda dentro de ella. Escape la cierra y lleva el teclado a la guía.

## Practicar y la disposición de la lección

**Practicar** cierra la página de lectura y prepara el entorno de trabajo para el ejercicio; si el proyecto de la lección aún no está abierto, primero lo abre. Esa preparación es la **disposición de la lección**:

- el programa del proyecto inicial de la lección se abre en el área del editor;
- el documento de la planta se abre a su lado cuando la lección tiene una planta o una escena;
- la barra lateral secundaria muestra la guía, salvo mientras el editor está maximizado. En una ventana de 1100 píxeles de ancho o menos la muestra la barra lateral principal: el selector **Aprender | Lección** de su parte superior alterna entre las lecciones y la guía, y la guía vuelve al lado del editor cuando usted ensancha la ventana.

**Disposición de la lección** (menú Ver y paleta de comandos) vuelve a preparar el entorno de trabajo de este modo en cualquier momento. **Volver a leer**, en la guía, devuelve la página de lectura.

Cuando una lección se abre en la actividad Aprender, ZPLC oculta la barra lateral principal, salvo cuando la ventana mide 1100 píxeles de ancho o menos o el editor está maximizado; la barra de actividades la vuelve a abrir, y al salir de la lección vuelve a mostrarse, salvo que usted la haya mostrado u ocultado desde entonces. Este ocultamiento no se guarda como una elección suya.

## Qué muestra la guía

{/* capture-pending: screens/guide-es.png (U3-D2) */}

De arriba abajo:

1. **La lección.** Su título, su lugar ("Lección 3 de 26" en una ruta; si no, "Lección 3 de 8 en el módulo 2"), sus objetivos y su progreso. Una lección bloqueada dice qué lecciones espera. En Windows, una lección que necesita Modbus o MQTT dice que allí no está disponible y por qué: el simulador de Windows no tiene los bloques Modbus ni MQTT, así que la lección se puede leer y escribir, pero no comprobar.
2. **Las etapas.** Una etapa a la vez, de Objetivo a Reflexione, con "Etapa 2 de 6", **Atrás**, **Siguiente** y un botón numerado para cada etapa. **Ver el punto de control esperado** abre aquello a lo que debe llevar la etapa. Reflexione queda **Bloqueada** hasta que la lección se supera o usted elige ver la solución, y la guía lo dice. ZPLC guarda la etapa que usted tiene abierta en un archivo pequeño del directorio de datos de usuario para el asistente y MCP; permanece mientras la lección está abierta, aun cuando la guía está oculta o después de cerrar ZPLC, y se elimina al cerrar la lección o al abrir otro proyecto.
3. **Pistas.** **Pista 1** y **Pista 2** se abren de una en una, y su progreso registra cada una que usted abre. **Pedir una pista al Asistente** aparece solo mientras hay un proveedor de IA configurado. Una vez que usted elige verla, la **Solución de referencia** se muestra aquí.
4. **El resultado de la última comprobación.** La guía se desplaza hasta él cuando termina una comprobación. Una frase con el veredicto y después lo que falló, cada cosa con su momento: el valor que esperaba la lección y el valor que había, o el cambio que no llegó ("Lamp no cambió de ON a OFF"). Cuando un escenario indica un número o un rango para un dato de la planta (una señal `fact:`), la comprobación fallida muestra ese número o rango ("entre 2 y 5", "al menos 2", "como máximo 5") y el número que tenía la planta en ese momento; las lecciones que vienen con ZPLC todavía no lo usan, porque sus escenarios solo comprueban verdadero o falso. **Mostrar los resultados de las pruebas** abre el panel de resultados en Resultados de las pruebas.
5. **Archivos y registro de esta lección.** El escenario que califica la lección y la última comprobación registrada, o "Aún no hay ninguna comprobación registrada." Después de una comprobación fallida tiene además la dirección de cada falla en la traza registrada.
6. **En su placa**, para una lección que ofrece la modalidad de hardware. Consulte la [modalidad de hardware](./hardware-track.md).

## La barra de acciones

Los botones de la lección quedan en el borde inferior de la guía, sea cual sea la posición del desplazamiento:

- **Comprobar** ejecuta su programa guardado contra el escenario de la lección. Mientras corre, el botón dice **Comprobando…** y **Cancelar** la detiene. Como Ejecutar, Comprobar primero guarda los documentos con cambios sin guardar, o pregunta, según diga la preferencia **Antes de ejecutar y compilar**; si usted no acepta, no empieza y la guía dice por qué. **Comprobar la lección**, en el menú Compilación y en la paleta de comandos, hace lo mismo.
- **Restaurar el proyecto inicial** pregunta primero y después devuelve el proyecto de la lección a como empezó.
- **Volver a leer** devuelve la página de lectura, para una lección que la tiene.
- **Solución** pregunta primero, después muestra la solución de referencia en la guía y registra que usted la vio. No se ofrece cuando un docente ocultó las soluciones ([Docentes](./educators.md)) ni una vez que la solución ya se muestra.
- **Siguiente lección**, después de aprobar, nombra la siguiente lección de la ruta y la abre.

Donde ZPLC no puede ejecutar la comprobación de la lección, el primer botón es **Abrir las pruebas** en lugar de Comprobar.

## Teclado

Cada control del índice, de la página de lectura y de la guía se alcanza con Tab. `Ctrl+Alt+C` (`Cmd+Option+C` en macOS), **Ir a la barra de comandos**, lleva el teclado a la barra de comandos desde cualquier lugar, por ejemplo desde la guía hasta **Ejecutar**; una segunda pulsación, o Escape, lo devuelve a donde estaba. **Disposición de la lección** y **Comprobar la lección** no tienen tecla y están en la paleta de comandos. La lista completa está en los [atajos del entorno de trabajo](../ide/commands.md).

## Evidencia

Nivel de evidencia: host. `packages/zplc-ide/src/components/guide/Guide.test.tsx` dibuja la guía y comprueba sus etapas, su Reflexione bloqueada, sus pistas, su resultado y su barra de acciones; `packages/zplc-ide/src/commands/commands.test.ts` comprueba que **Ir a la barra de comandos** es `Ctrl+Alt+C` y que ningún otro comando la usa. No se mide cuánto tarda una persona en encontrar un control, y la guía no se ha comprobado con un lector de pantalla.
