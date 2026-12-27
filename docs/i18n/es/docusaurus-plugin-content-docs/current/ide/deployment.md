# Carga y sesiones del runtime

Use esta página para poner un programa en un dispositivo con seguridad y para leer lo que la aplicación de ZPLC le dice del dispositivo al que está conectada. Compilar el firmware, grabarlo, cargar un programa y ejecutar o depurar son cuatro operaciones distintas. Una persona inicia cada una. Ningún asistente ni herramienta MCP inicia ninguna.

## El camino corto

1. Compile, pruebe y simule el programa que piensa cargar.
2. Elija el perfil de placa exacto y conecte el runtime que le corresponde.
3. Abra el diálogo de carga y lea la comparación: placa, firmware, ABI, hash del programa, tamaño y número de tareas.
4. Confirme la carga usted mismo. La placa queda detenida después, así que revise su estado antes de pulsar Ejecutar.

## Las cuatro operaciones

| Operación              | Qué hace                                                       | Quién la inicia                                        |
| ---------------------- | -------------------------------------------------------------- | ------------------------------------------------------ |
| Compilar el firmware   | Produce las imágenes de firmware de Zephyr.                    | Una persona.                                           |
| Grabar el firmware     | Escribe el firmware y la cadena de arranque en un dispositivo. | Una persona, con el procedimiento del perfil.          |
| Cargar el programa PLC | Envía un artefacto `.zplc` verificado a un runtime compatible. | Una persona, que confirma con los datos del artefacto. |
| Ejecutar / depurar     | Observa el dispositivo o cambia su estado de operación.        | Una persona, con el procedimiento de la instalación.   |

## A qué está conectado ZPLC

La línea de estado bajo la barra de comandos siempre dice a qué está conectado ZPLC, con palabras, un icono y un color. El color nunca es la única señal.

| Indicador                        | Icono y color             | Significado                                                                                                                                                        |
| -------------------------------- | ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Sin conexión                     | Enchufe, gris             | Nada se está ejecutando.                                                                                                                                           |
| Simulación                       | Monitor, azul             | El programa se ejecuta en el simulador nativo de esta computadora.                                                                                                 |
| Simulación · limitada            | Globo, azul               | El programa se ejecuta en el runtime de software (WebAssembly), que es degradado. La barra lista lo que le falta.                                                  |
| Conectando con la placa          | Indicador de carga, ámbar | ZPLC está abriendo el enlace con una placa.                                                                                                                        |
| Placa conectada · placa · enlace | Chip, ámbar               | ZPLC está conectado a una placa real. El nombre es el que la placa informó, y el enlace es el enlace con tramas o el enlace de shell de texto, que es el anterior. |
| Falla de la placa · placa        | Triángulo de aviso, rojo  | La placa conectada informa una falla.                                                                                                                              |

En una simulación el indicador nunca dice **Sin conexión**, porque la sesión es implícita; solo una placa se conecta y se desconecta, con **Conectar** y **Desconectar** en la barra de comandos. La línea de estado es una sola línea: el indicador, el estado del programa, el intervalo de ciclo y, si los hay, los ciclos excedidos. **Detalles** abre el runtime, los ciclos, las tareas, el firmware y el protocolo.

La cantidad de forzados activos, con una marca ámbar, tiene un lugar propio al final de la línea de estado, junto a **Detalles**, donde ni un estado largo ni un aviso la desplazan. Una alerta roja bajo la línea la reemplaza cuando no se puede confirmar un forzado: reconecte y verifique antes de operar.

## El diálogo de carga

Toda carga pasa por un solo diálogo, sin importar si lo inicia desde la barra de herramientas, el menú, la paleta de comandos o el teclado. Nada envía un programa a una placa sin él.

El diálogo compara el proyecto con la placa, fila por fila:

| Fila                    | Qué se compara                                                                                                                                          |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Placa y perfil de placa | La placa para la que se compila el proyecto y la placa que informa la placa.                                                                            |
| Versión del firmware    | El firmware que informa la placa. El proyecto no fija uno.                                                                                              |
| Versión de ABI          | La versión del bytecode y el borrador del contrato del programa y de la placa.                                                                          |
| Programa                | El nombre y el SHA-256 del programa, y el tamaño y el CRC-32 del que tiene la placa. Un firmware anterior a 2.1.0 no lo dice: "La placa no lo informa". |
| Tamaño                  | El tamaño del programa y el programa más grande que acepta la placa, cuando lo dice.                                                                    |
| Tareas                  | El número de tareas del programa y el número que admite la placa.                                                                                       |

Cada fila tiene un veredicto en palabras y un icono: Coincide, No coincide, Se reemplaza (la placa tiene otro programa), Sin informar o No se compara. Una fila que no coincide se resalta, y una frase bajo la tabla dice qué está mal y qué hacer. Una placa que no coincide no se puede confirmar. El diálogo se llama entonces "Carga bloqueada", no se envía nada y su único botón es Cerrar. Su primera frase dice por qué ZPLC no envió el programa y qué hacer: el proyecto no tiene placa, es para otra placa, el programa es demasiado grande o el firmware es de otra versión. La placa no rechazó nada: ZPLC compara antes de enviar.

Una carga que puede seguir adelante también declara qué hacen las salidas. El firmware mantiene cada salida en su valor seguro mientras el programa anterior se detiene, se escribe el nuevo y la placa permanece detenida. El valor seguro es apagado, salvo que el proyecto declare otro valor para esa salida, que el diálogo entonces lista. Las pruebas en el host y en el simulador comprueban esto. ZPLC no mide los pines de una placa, y solo un registro de hardware en el lazo (HIL) lo hace.

El diálogo dice qué pasa con las [variables retenidas](../guides/retained-variables.md). Conservan sus valores solo si la placa ya tenía este mismo programa; un programa que cambió empieza desde sus valores declarados. Una placa con el firmware de 2.0.0 o 2.0.1 también puede conservarlos en un programa que cambió, así que compruébelos después de la carga.

Una carga lleva el programa y no la configuración de comunicación del proyecto (Modbus, MQTT, Wi-Fi, nube): escríbala en la consola de la placa, como explica [Conectividad](../runtime/connectivity.md).

El botón de acción se nombra por su efecto: **Detener programa y cargar** cuando la placa está en ejecución o en pausa, y **Cargar** cuando está detenida. El foco empieza en Cancelar, así que Intro o Espacio no confirman por accidente, y Escape cancela. Ejecutar es una acción aparte después de la carga.

Después de una conexión nueva no hace falta cargar otra vez si la placa ya tiene la compilación actual: ZPLC compara el tamaño y la suma de comprobación de los dos archivos, y Ejecutar inicia el programa. Si la placa tiene otro programa, no tiene ninguno o no indica cuál tiene, Ejecutar no inicia nada. Un aviso dice cuál de estos casos es y ofrece **Cargar**.

Un programa que compiló ZPLC 2.0.0 o 2.0.1 cuenta como otro programa, aunque el proyecto no haya cambiado desde entonces: cárguelo una vez más. Una placa con un firmware anterior a 2.1.0 nunca indica qué programa tiene, así que con ella hay que cargar después de cada conexión nueva antes de que Ejecutar inicie algo.

## Diálogos de alerta

Toda acción destructiva o física se confirma en un diálogo de alerta. Su botón de acción nombra la acción, Cancelar tiene el foco inicial, Escape cancela, y ni un clic fuera del diálogo ni una tecla accidental lo descartan. El diálogo aparece para:

- borrar un archivo o una carpeta, descartar cambios sin guardar, y cerrar un proyecto o una ventana con cambios sin guardar;
- solo en una placa real: Detener, Restablecer, forzar una variable, cambiar un valor forzado, liberar un forzado y liberar todos los forzados;
- en una placa real con su programa en ejecución o en pausa, o con un forzado activo: **Desconectar**, en la barra de comandos o en la Terminal, y un cambio de destino. El diálogo dice que el programa sigue en ejecución con sus salidas encendidas, que se pausa con salidas seguras si llega a un punto de interrupción que quedó en la placa, y que los forzados se liberan. Cerrar la ventana no pregunta por la placa.

Una simulación no pregunta, porque no hay nada físico en juego.

Ejecutar, pausar y avanzar un paso no se confirman, porque son una acción explícita suya. ZPLC nunca graba una placa, así que no hay diálogo de grabación.

## Límite de la evidencia

El adaptador nativo POSIX es una simulación en el host. Una conexión serie y un perfil de placa de compilación cruzada no lo convierten en evidencia de hardware en el lazo. Hoy los perfiles catalogados tienen cero referencias de evidencia HIL. Use el procedimiento exacto de Zephyr de la placa y registre una ejecución HIL antes de afirmar un comportamiento en el destino. Vea [Compatibilidad de hardware](../reference/capabilities-evidence.md) y [Seguridad y limitaciones](../safety-and-limitations.md).

ZPLC ofrece la compilación del firmware en Linux y macOS, y no en Windows. Aún no hay registro de una compilación del firmware de ZPLC en macOS ni en Windows.

## Cuando falla una conexión o una carga

Una conexión que falla dice qué tenía de malo la respuesta:

- **Nada respondió en este puerto.** El puerto no es el de la placa, la placa no tiene el firmware de ZPLC u otro programa usa el puerto.
- **Algo respondió en este puerto, pero no como el firmware de ZPLC.** En ese puerto hay otro dispositivo u otro firmware.
- **A su estado le falta un campo o no es válido.** El mensaje nombra el campo. El firmware y ZPLC pueden ser de versiones distintas: actualice el más antiguo.
- **La placa se desconectó antes de responder.** Revise el cable.

No reintente a ciegas. Revise de nuevo el perfil de placa seleccionado y la ABI del runtime, y siga [Límites de recuperación](../operations/recovery.md). Una carga de programa no es una recuperación de firmware y no reemplaza el procedimiento del runner de la placa.
