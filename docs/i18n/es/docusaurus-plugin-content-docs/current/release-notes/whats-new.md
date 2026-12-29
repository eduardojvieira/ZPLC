---
id: whats-new
title: Qué hay de nuevo en 2.1
sidebar_label: Qué hay de nuevo en 2.1
description: 'Qué agrega ZPLC 2.1: la planta simulada, el curso, el entorno de trabajo, la IA y los agentes, el estado de las placas, los pasos para pasar desde 2.0 y los límites conocidos.'
tags: [releases, changelog]
---

# Qué hay de nuevo en 2.1

Esta página describe ZPLC 2.1. Dice qué agrega 2.1 a 2.0, los pasos para pasar desde 2.0 y los límites que se conocen. El
registro completo de cada cambio está en `CHANGELOG.md` en el repositorio, y las [notas de versión](./index.md) recogen
las notas de cada versión.

## La planta

Una planta es un modelo de una máquina pequeña contra el que se ejecuta su programa: cintas, piezas, sensores, pulsadores,
lámparas, empujadores, elevadores, un tanque, manipuladores y estaciones. Su programa lee los sensores y los pulsadores como
entradas y maneja el resto como salidas, y la planta y el programa avanzan con un mismo reloj. La planta se abre como un
documento junto al programa, en una vista 3D que dibuja lo que calculó el modelo de la planta; una lección se califica con
el modelo, nunca con la imagen.

ZPLC 2.1 incluye 21 escenas, desde una cinta con un sensor hasta una línea de producción equilibrada y un almacén con un
transelevador. Una escena es un archivo que usted puede editar: agrega componentes del catálogo, conecta sus señales con sus
variables en el mapa de la planta, y **Deshacer** y **Rehacer** del menú Edición actúan sobre la escena mientras la edita.
Una escena editada y no guardada cuenta como trabajo sin guardar, igual que un programa.

![La escena de separación por color, con cada componente rotulado con su nombre, su tipo y las señales conectadas al programa](/img/whats-new/plant-colour-separation-es.png)

{/* capture-pending: whats-new/plant-3d-es.png (PUB-003) */}

import PlantMotion from '@site/src/components/PlantMotion';

<PlantMotion />

Más información en [La planta](../plant/index.md), [Las escenas incluidas](../plant/scenes.md) y la
[Referencia de componentes de la planta](../plant/parts.md).

## El curso

Aprender contiene ahora 113 lecciones en 20 módulos, en inglés y en español, 14 de ellas en dos lenguajes (texto
estructurado o escalera), y cuatro rutas:

- _Diagrama de escalera desde cero_, para quien nunca programó un PLC.
- _Texto estructurado desde cero_, nueva en 2.1, que recorre 33 de sus lecciones, cada una en texto estructurado: desde qué es un PLC hasta una
  máquina pequeña escrita a partir de su descripción, pasando por funciones de usuario, bucles, estructuras, variables
  globales y cadenas.
- _Texto estructurado con plantas simuladas_ y _Diagrama de escalera con plantas simuladas_, donde cada
  programa maneja una escena de la planta y la lección se comprueba contra ella.

Una lección con planta tiene una página de la máquina: una imagen de su escena con cada componente nombrado y cada señal
conectada, como la de arriba. **Comprobar** ejecuta su programa guardado contra el escenario de la lección y publica la
ejecución en la pestaña **Resultados de las pruebas** sin salir de la lección. El [esquema del curso](../learn/course-outline.md)
lista todas las lecciones.

## El entorno de trabajo

- **La Guía.** Una lección abierta es la vista **Lección** de la barra lateral derecha, junto al editor, con sus etapas,
  sus pistas y **Comprobar**. La etapa Reflexione se abre cuando la lección se aprueba o cuando usted elige ver la
  solución. La Guía guarda en un archivo privado pequeño la última etapa que usted tuvo abierta, para que el asistente y
  `zplc://lesson/current` puedan leerla.
- **El índice del curso.** Sin una lección abierta, la actividad Aprender muestra el **Índice del curso** y filtra sus
  lecciones por título o id.
- **El marco de lectura.** Una lección con página de lectura la abre primero, sobre el banco de trabajo. **Practicar**
  cierra la página y dispone la lección junto al editor; **Disposición de la lección** vuelve a disponer el entorno de
  trabajo en cualquier momento.
- **La actividad Planta.** La barra de actividades tiene una entrada **Planta** que lista las señales de la planta abierta,
  y los componentes de una escena mientras usted la edita. Los problemas de una escena están en la pestaña **Problemas**
  bajo Planta, y al elegir uno se selecciona su componente.
- **El Inspector.** La barra lateral derecha contiene el Inspector, con el formulario del componente seleccionado de una
  escena.
- **El engranaje.** El engranaje de la barra de comandos abre **Preferencias**. Los ajustes del proyecto se abren con
  **Configuración del proyecto**, en la actividad Proyecto o al principio de Preferencias.
- **El menú Edición.** **Editar la planta** y **Terminar de editar la planta** están en el menú Edición y en la paleta de
  comandos. Los botones Deshacer y Rehacer del documento de la planta ya no están: **Deshacer** y **Rehacer** del menú
  Edición actúan sobre la escena.
- **Los editores de diagramas.** En escalera, diagrama de bloques de función y diagrama funcional secuencial, un panel
  encima del diagrama, que se abre con **Variables**, enumera las variables del programa y declara una nueva mientras
  usted dibuja. En SFC el mismo panel edita las acciones de un paso y la prioridad de una transición.

{/* capture-pending: whats-new/guide-es.png (PUB-003) */}

{/* capture-pending: whats-new/outline-es.png (PUB-003) */}

{/* capture-pending: whats-new/plant-activity-es.png (PUB-003) */}

En el diagrama de bloques de función y en el diagrama de escalera, cada función del compilador es un bloque, incluidas las
240 conversiones de tipo, de modo que un `REAL` se convierte con un bloque como `REAL_TO_INT`. Consulte
[FBD](../languages/fbd.md) y [Ladder](../languages/ld.md).

## IA y agentes

- **`zplc-mcp` en el instalador.** El instalador de cada sistema incluye ahora el servidor MCP, y el panel MCP escribe su
  ruta completa en la configuración de su cliente. La descarga separada se mantiene. Encuentra el simulador instalado
  junto a él, de modo que un agente ejecuta escenarios y sesiones de depuración sin configurar `ZPLC_NATIVE_SIM_BIN`.
- **Escritura de archivos por MCP.** Un agente escribe programas en los cinco lenguajes, `zplc.json`, escenarios y
  archivos de la planta solo después de que pasan la misma comprobación que ejecuta `workspace_check_write`; un archivo
  rechazado queda como estaba, y ninguna herramienta borra ni renombra un archivo.
- **Depuración en una simulación privada.** Seis herramientas `debug_*` inician una sesión propia del agente, la detienen
  en un punto de interrupción en cualquier lenguaje, la ejecutan paso a paso, fijan sus entradas y leen por nombre
  variables, miembros de bloques de función, pasos SFC y hechos de la planta.
- **Trazas largas por partes.** `trace_get` responde los cambios, una ventana de muestras o un resumen por señal.
- **El Asistente.** Mientras haya un proveedor de IA configurado, el Asistente es una vista de la barra lateral derecha.

Un asistente y el servidor MCP nunca graban firmware, despliegan, fuerzan, inician ni detienen un programa, abren un puerto
serie en crudo ni ejecutan una shell. Consulte [Usar un asistente de IA y MCP con seguridad](../guides/ai-and-mcp.md) y
[Herramientas y recursos MCP](../reference/mcp.md).

{/* capture-pending: whats-new/assistant-mcp-es.png (PUB-003) */}

## Placas

**Alimentar la placa desde la planta** conecta una planta con una placa conectada cuyo firmware ofrece E/S de planta, y
solo cuando ZPLC sabe que la placa tiene la compilación abierta. La placa ejecuta el programa, la planta le da las
entradas que enlaza su mapa de la planta y toma la imagen de salida de la placa, y solo se retienen los pines, así que el
programa todavía puede mandar a otros equipos por Modbus o MQTT. El modo
sobrevive a un cambio de disposición, tema, idioma o densidad; cerrar la planta, el proyecto o la ventana pregunta
primero, y minimizar la ventana lo termina, con el programa detenido y las salidas seguras. Está probado con una placa
simulada, el simulador nativo y las compilaciones para las placas. La prueba en una placa física espera su registro de
banco, y en Windows y macOS no está medido. Cada placa del manifiesto está en el nivel `cross-build`: compila, y ninguna
placa tiene todavía un registro de hardware aprobado. Consulte [E/S de planta](../plant/io-mode.md) y
[Compatibilidad de hardware](../reference/capabilities-evidence.md).

{/* capture-pending: whats-new/board-es.png (PUB-003) */}

## Pasar desde 2.0

1. Compile el proyecto. Una forma de cadena que 2.0 compilaba en un programa que hacía otra cosa (como `CONCAT` con un
   número, o `<` entre dos cadenas) ahora detiene la compilación en su propia línea, y el mensaje dice qué escribir en su
   lugar. También dejan de compilar algunos diagramas: un elemento de escalera al que no llega ningún cable en una rama dentro
   de otra rama, una variable local de FBD con una dirección, y un cable de FBD a una entrada que el bloque no lee. La
   aritmética con `DATE`, los desplazamientos de un `REAL` o un `BOOL` y un valor inicial entre comillas en la lista de
   instrucciones también dejan de compilar. Consulte [Pasar desde 2.0](./index.md#pasar-desde-20) en las notas de la
   versión.
2. Si un cliente MCP llama a `trace_get` solo con `scenarioId`, o lee `zplc://runtime/trace/{scenarioId}`, y necesita la
   traza completa, llame a `trace_get` con `mode: "full"`.
3. Revise un programa que guarda `LEN`, `FIND`, `STRCMP`, `UPTIME` o `CYCLE_TIME` en un `REAL` o un `LREAL`: el valor
   cambia y la compilación no da ningún error. Ahora se convierten como lo hace una variable `INT` (`LEN`, `FIND`,
   `STRCMP`) o `DINT` (`UPTIME`, `CYCLE_TIME`); en 2.0, `r := LEN(s)` daba un valor cercano a cero.
4. Anote los valores retentivos que necesita antes de grabar el firmware o cargar el programa. La primera carga de un
   programa compilado con 2.1 los descarta una vez, aunque el programa no haya cambiado, y el firmware nuevo también. Para
   perderlos una sola vez, grabe el firmware y cargue la compilación nueva antes de iniciar el programa.

La lista completa de cambios incompatibles está en `CHANGELOG.md`.

## Límites conocidos

Estos son los límites que cambian lo que usted escribe. Las [notas de versión](./index.md#límites-conocidos) tienen la lista completa,
cada uno con la evidencia que tiene.

- En FBD y Ladder la compilación rechaza `SEL` y `MUX` con entradas `STRING`; en texto estructurado sí seleccionan cadenas.
  Consulte [Texto estructurado (ST)](../languages/st.md) y la [Referencia de funciones](../reference/functions.md).
- Un literal entero sin tipo tiene 32 bits, así que `ROL(16#8000, 1)` en un `WORD` da 0. Escriba `ROL(WORD#16#8000, 1)`.
  Consulte [Texto estructurado (ST)](../languages/st.md).
- En Windows el simulador no tiene bloques Modbus ni MQTT, ni loopback ni enlace con el dispositivo, igual que en 2.0.1.
  Consulte las [notas de versión](./index.md).
