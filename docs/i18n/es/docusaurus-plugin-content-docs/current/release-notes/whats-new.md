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

## Seguridad con la placa

Estas son las razones para grabar el firmware 2.1.0 en una placa que usted usa:

- **Un forzado que podía quedarse puesto.** El firmware de 2.0.0 y 2.0.1 podía dejar encendida una salida forzada
  después de liberarla, cuando el programa escribía otro bit del mismo byte, y guardaba el valor forzado de una variable retenida.
  En 2.1 una liberación que encuentra un ciclo ocupado se reintenta y cuenta solo cuando se completó, un forzado tras ocho
  anteriores y un Detener conserva su dueño, los bits que comparten un byte se fuerzan y se liberan juntos, se avisa una
  liberación que hace la placa y un forzado no puede caer en otro programa. Un cable no libera un forzado: la placa suelta
  los forzados de una sesión tras 30 s sin actividad, y ZPLC mantiene viva la sesión mientras está conectado.
- **Un Detener que se podía perder.** En el enlace serie, Detener sale de inmediato, no espera detrás de otro comando y se
  vuelve a enviar hasta que la placa lo confirma, por hasta 30 s; después de 2 s sin confirmación ZPLC dice que el programa
  puede seguir en ejecución. Detener interrumpe una carga y dice si la placa conservó su programa o que no se sabe.
  Mientras Detener no termina, Ejecutar, un forzado y una escritura se rechazan y no se ejecutan después. Con el enlace con
  tramas, Detener también detiene la placa mientras otra computadora la tiene abierta. Un Detener reemplazado por otro ya
  no muestra un error, y una consola cuya salida no se lee ya no retiene el ciclo ni la liberación de forzados de la placa.
- **Un programa que corría tras una carga fallida.** Una carga cuenta como buena solo cuando la placa dice que tiene todos
  los bytes; en 2.0.1 una carga que perdía bytes podía terminar como hecha. En una placa cuyo firmware lo informa, el
  diálogo de carga muestra el tamaño y el CRC-32 del programa que la placa tiene. **Salida** conserva el
  motivo de una carga fallida. Después de una conexión nueva, **Ejecutar** inicia el programa que la placa ya tiene cuando
  es la compilación actual, sin una carga nueva; con firmware anterior a 2.1.0, cargue una vez después de cada conexión.
- **Una línea que llega completa.** En el shell de texto, un forzado, una liberación, una escritura, un punto de
  interrupción o una dirección Modbus llegan a la placa solo después de que la placa muestra la línea completa tal como se
  escribió; una línea dañada se vuelve a escribir. Cuando ZPLC se conecta o empieza una carga, primero limpia una línea
  que otro programa dejó escrita en el shell.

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
ejecución en la pestaña **Resultados de las pruebas** sin salir de la lección. Rechaza más programas equivocados, y dice
el número que vio cuando uno está mal; algunas comprobaciones son más estrictas, así que un programa anterior que pasaba
puede fallar si vuelve a pulsar **Comprobar**, mientras que una lección que usted aprobó sigue aprobada. El
[esquema del curso](../learn/course-outline.md) lista todas las lecciones.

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

- **Ejecutar en una simulación es una sola acción.** Guarda el proyecto (o pregunta primero, como dice **Antes de ejecutar y
  compilar**), lo compila cuando está desactualizado e inicia el programa, sin **Conectar**; el selector de destino elige
  entre la simulación y la placa. Abrir otro proyecto o una lección detiene el programa que el anterior dejó en ejecución.
- **Un bloque de escalera conserva la alimentación de su peldaño.** Guardar un parámetro como el preset de un temporizador
  ya no desconecta la entrada de alimentación del bloque, de modo que compilaba y nunca arrancaba; `SR` y `RS` también
  toman la alimentación del peldaño. **Propiedades del elemento** edita cada pin, un contacto puede leer cualquier salida
  `BOOL` como `C1.QU`, y un peldaño en ejecución muestra su energía como una línea continua.
- **La pestaña Traza y Observación.** Traza muestra hasta ocho entradas y salidas de su programa, con el tiempo desde el
  inicio de la ejecución. El editor y **Observación** leen un valor según su tipo, y **Observación** nombra un miembro que
  observar. **Buscar todas las referencias** e **Ir a la definición** funcionan en los cinco lenguajes, el mapeo de E/S y
  la tabla de observación.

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
- **El Asistente.** Mientras haya un proveedor de IA configurado, el Asistente es una vista de la barra lateral derecha. Se
  abre con contexto desde un problema, una prueba fallida, una lección o una selección, recuerda los últimos tres
  intercambios, convierte en enlaces los lugares que nombra su respuesta, y tiene un botón **Probar la conexión**. Cuando
  el proveedor rechaza una solicitud, ZPLC dice por qué, y un proveedor en su propia computadora no necesita clave. En una
  lección da primero una pista y una solución solo cuando usted la pide con claridad, nunca mientras la opción de clase
  oculta las soluciones.
- **MCP para más clientes.** El servidor atiende a clientes de las revisiones de 2025 del protocolo, informa `audit` con
  cada `execution`, y responde un escenario, una señal o un modo equivocado con los valores válidos. Tiene 26 herramientas
  y 26 recursos.

Un asistente y el servidor MCP nunca graban firmware, despliegan, fuerzan, inician ni detienen un programa, abren un puerto
serie en crudo ni ejecutan una shell. Consulte [Usar un asistente de IA y MCP con seguridad](../guides/ai-and-mcp.md) y
[Herramientas y recursos MCP](../reference/mcp.md).

{/* capture-pending: whats-new/assistant-mcp-es.png (PUB-003) */}

## Placas

El firmware 2.1.0 se compila con Zephyr 4.5.1, donde 2.0 usaba 4.4.2; las correcciones que trae por el puerto USB de la
Arduino Opta y la GIGA, y un guardado seguro tras un reinicio en la Nucleo-H743ZI, son correcciones de Zephyr y no se
midieron en una placa. En las placas RP2040 y la ESP32-S3 un hilo que desborda su pila ahora deja las salidas seguras y
reinicia la placa en STOP. La ESP32-S3 tiene memoria para una sesión TLS y lee certificados firmados con SHA-384. Una
conexión TLS verificada comprueba las fechas del certificado y una credencial de Azure necesita la hora, así que active el
servidor de hora con `zplc ntp enable` (o `zplc ntp server <nombre>` en una planta sin salida a internet); `zplc ntp sync`
se rechaza mientras corre un programa. Después de `zplc config reset` y de un reinicio la placa ya no usa ni muestra la red Wi-Fi y su
contraseña; los datos viejos pueden seguir legibles en la memoria ([qué hacer antes de entregar una placa](../operations/shell.md#antes-de-entregar-la-placa-a-otra-persona)). Un corte de energía
mientras la Nucleo-H743ZI guarda ya no termina sus guardados (se mostró en una flash simulada, no en una placa). La
STM32F746G Discovery usa su generador de números aleatorios de hardware, así que puede guardar una clave y ofrecer
sesiones autenticadas; su puerto Modbus RTU (D0, D1 y D9) está en la referencia de placas.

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
   instrucciones también dejan de compilar. Si el proyecto tiene un archivo `src/globals.gvl` de un proyecto nuevo de
   2.0.1, Compilar advierte que no lo lee: mueva su bloque `VAR_GLOBAL` a un archivo de texto estructurado de `src`, como
   `src/globals.st` ([Proyectos](../ide/projects.md)); ZPLC no cambia el archivo `.gvl`. Consulte
   [Pasar desde 2.0](./index.md#pasar-desde-20) en las notas de la versión.
2. Anote los valores retentivos que necesita antes de grabar el firmware o cargar el programa. El primer arranque con el
   firmware nuevo y la primera carga de un programa compilado con 2.1 los descartan una vez cada uno, aunque el programa no
   haya cambiado. Para perderlos una sola vez, grabe el firmware y cargue la compilación nueva antes de iniciar el programa.
3. Grabe el firmware de la placa de 2.1.0, desde su imagen de versión o una compilación de este árbol
   ([Grabar el firmware](../guides/flash-firmware.md)). Los ajustes y los certificados de una placa que ejecutaba la
   2.0.1 se conservan. Después cargue la compilación nueva antes de iniciar el programa, como dice el paso 2.
4. Si la placa usa TLS verificado (MQTT, AWS o Azure), active el servidor de hora después de grabar: `zplc ntp enable`,
   también `zplc ntp server <nombre>` en una planta sin salida a internet, y después `zplc config save`, para que la placa
   lo conserve tras un reinicio. Una conexión TLS verificada comprueba las fechas del
   certificado y una placa no crea una credencial de Azure sin la hora; `zplc ntp sync` se rechaza mientras corre un
   programa. TLS está apagado en la Nucleo-H743ZI y la Arduino Opta hasta que su generador aleatorio tenga un registro en
   la placa.
5. Si un cliente MCP llama a `trace_get` solo con `scenarioId`, o lee `zplc://runtime/trace/{scenarioId}`, y necesita la
   traza completa, llame a `trace_get` con `mode: "full"`.
6. Revise un programa que guarda `LEN`, `FIND`, `STRCMP`, `UPTIME` o `CYCLE_TIME` en un `REAL` o un `LREAL`: el valor
   cambia y la compilación no da ningún error. Ahora se convierten como lo hace una variable `INT` (`LEN`, `FIND`,
   `STRCMP`) o `DINT` (`UPTIME`, `CYCLE_TIME`); en 2.0, `r := LEN(s)` daba un valor cercano a cero.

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
