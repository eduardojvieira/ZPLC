---
slug: /ide/messages
id: messages
title: 'Mensajes y palabras de ZPLC'
sidebar_label: 'Mensajes y palabras'
description: 'Qué le dicen las notificaciones, las pestañas Salida y Problemas y los errores, y las palabras de la interfaz.'
tags: [ide, user-guide]
---

# Mensajes y palabras de ZPLC

Qué le dice ZPLC y dónde lo dice, y qué significa cada palabra de la interfaz.

## Notificaciones, mensajes y fallas

- **Notificaciones.** El resultado de una compilación, un guardado, una carga, un cambio de conexión y una ejecución de pruebas aparece en la barra de estado, debajo de la barra de comandos, como una notificación que no tapa ningún control. Cada una dice qué pasó y tiene **Detalles**, que abre el panel con la evidencia: **Salida** para un guardado, una compilación correcta, una carga y una conexión, **Problemas** para una compilación fallida, **Resultados de las pruebas** para una ejecución de pruebas. Una falla dice qué hacer a continuación: una compilación fallida nombra el archivo y la línea y ofrece **Ir al problema**. Una operación larga muestra una barra de progreso, y una compilación y una ejecución de pruebas muestran además **Cancelar**: una compilación cancelada no conserva ningún artefacto, y una ejecución cancelada detiene su runtime nativo. Un éxito o un aviso informativo desaparece solo tras unos segundos; una falla, una advertencia y una cancelación permanecen hasta que usted las descarta.
- **Salida.** Salida muestra una línea por cada paso que usted pidió: la compilación, la ejecución, un guardado. Los errores, las advertencias y los éxitos se muestran siempre. Las demás líneas se ocultan en este nivel normal, y la pestaña dice cuántas, por ejemplo "12 líneas de detalle ocultas". El interruptor **Salida detallada** lo muestra todo.
- **Problemas.** La vista Problemas lista primero los errores, luego las advertencias y luego la información, y al activar un problema se abre su archivo en su línea y su columna, o la configuración del proyecto cuando el problema es de ella. Una advertencia que dan la última compilación y la comprobación en vivo del texto estructurado aparece una sola vez. Cuando usted edita un archivo, los resultados de la última compilación se quitan, porque son del texto anterior. La comprobación en vivo sigue mostrando las advertencias de los archivos de texto estructurado: la que usted corrigió desaparece, y la que cambió de lugar está en su línea nueva. Las demás, como las de un diagrama o de un archivo que no se compila, vuelven con la próxima compilación. Un mensaje escrito en **Salida**, o un problema hallado, mientras otra vista está visible pone un contador en la pestaña de esa vista hasta que usted la abre.
- **Estados vacío, de carga y de error.** Un panel sin nada que mostrar dice por qué y ofrece el paso siguiente. Un indicador de carga aparece solo cuando una operación tarda más de 300 ms. Un estado de error nombra lo que salió mal y tiene un botón de recuperación.
- **Una falla se queda en su región.** Si el editor, el panel inferior o la barra de herramientas lanzan una excepción al dibujarse, esa región muestra qué se detuvo y un botón **Reintentar**, y el resto de la ventana sigue funcionando, así que todavía puede guardar. Si la falla está fuera de toda región, la ventana entera muestra el mismo mensaje con **Reintentar** y una forma de cerrar el proyecto.

Nivel de evidencia: host. `packages/zplc-ide/src/store/notifications.test.ts` y `packages/zplc-ide/src/components/ErrorBoundary.test.tsx` cubren los modelos, y los recorridos 20 y 36 de `bun run test:journeys` rompen regiones y compilaciones en la aplicación real y siguen **Detalles** hasta su panel. Una notificación de carga necesita un dispositivo y ningún recorrido la cubre.

## Las palabras de la interfaz

ZPLC usa una palabra para cada idea, en los dos idiomas, en la barra de comandos, la línea de estado, los avisos y los resultados. Los formatos de archivo conservan sus propios nombres: una prueba se guarda como un archivo de escenario.

| Idea                                      | Inglés            | Español                 | En lugar de                                                    |
| ----------------------------------------- | ----------------- | ----------------------- | -------------------------------------------------------------- |
| Aquello en lo que usted trabaja           | Project           | Proyecto                | espacio de trabajo, espacio de trabajo guardado                |
| Ejecutar en esta computadora              | Simulation        | Simulación              | sesión del simulador, runtime nativo, host, POSIX local        |
| Un controlador físico                     | Board             | Placa                   | hardware, dispositivo, controlador                             |
| Adónde va Ejecutar                        | Target            | Destino                 | modo                                                           |
| Convertir las fuentes en un programa      | Build             | Compilar                | compilación canónica                                           |
| Enviar un programa a una placa            | Deploy            | Cargar                  | subir, desplegar                                               |
| Una comprobación escrita de un programa   | Test              | Prueba                  | escenario, escenario del host, prueba del espacio de trabajo   |
| La comprobación calificada de una lección | Check             | Comprobar               | escenario verificado, evidencia de la lección                  |
| La máquina que un programa gobierna       | Plant             | Planta                  | laboratorio                                                    |
| Un resultado obtenido en simulación       | Simulation result | Resultado en simulación | solo evidencia del host, no es evidencia de hardware ni de HIL |
| Un resultado obtenido en una placa        | Board result      | Resultado en placa      |                                                                |

Los términos de la implementación (POSIX, nativo, host, espacio de trabajo, adaptador, artefacto, bytecode, SHA-256, máquina virtual) van en **Detalles**, en el Inspector, en la Terminal y en la Salida detallada. Una comprobación de CI hace fallar la compilación cuando uno de ellos aparece en el texto de la barra de comandos, la línea de estado, un aviso o el veredicto de una prueba o de la comprobación de una lección, y cuando cualquier superficie que no sea la insignia de un resultado indica su límite.
