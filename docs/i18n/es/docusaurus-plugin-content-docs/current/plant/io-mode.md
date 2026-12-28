---
title: 'E/S de planta'
sidebar_label: 'E/S de planta'
description: 'Alimentar una placa desde la planta: qué hace el modo, quién puede iniciarlo, qué hacen las salidas de la placa, cómo termina, el protocolo, la regla de latencia y qué evidencia existe en cada nivel. Aún no se ha medido ninguna placa.'
tags: [plant, hardware, evidence]
---

# E/S de planta

El modo de E/S de planta permite que una placa ejecute su programa contra la planta simulada. Las entradas que enlaza el mapa de la planta toman sus valores de la planta por el enlace del dispositivo, en lugar de tomarlos de los pines de la placa, y la imagen de salidas de la placa se publica a la planta. Su programa no cambia. Es la forma en que una lección de escena llega a una placa sin una máquina real.

Esta página dice qué hace el modo y qué se ha demostrado de él. Donde no se ha demostrado nada, lo dice.

**Ninguna placa tiene todavía evidencia de hardware del modo de E/S de planta.** Todo resultado de esta página viene del host, del simulador nativo, de QEMU, de la emulación o de una compilación.

## Qué se ha demostrado

| Afirmación                                                                                                                                                                  | Nivel                                           | Evidencia                                                                                                                                                                                                                                                                                             |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| El firmware valida cada trama, aplica las entradas en el ciclo, mantiene los pines seguros y sale del modo por una regla                                                    | Host (pruebas unitarias en C)                   | `firmware/lib/zplc_core/tests/test_plant.c`, `test_plant_sched.c` y `test_plant_attack.c`                                                                                                                                                                                                             |
| El motor del enlace del dispositivo atiende los cinco mensajes, exige una sesión, termina el modo con la sesión y pide autenticación a un enlace de red                     | Host (pruebas unitarias en C)                   | `firmware/lib/zplc_core/tests/test_proto_plant.c`                                                                                                                                                                                                                                                     |
| El módulo del firmware corre sobre el planificador de Zephyr y responde tramas                                                                                              | Simulador nativo                                | `firmware/tests/plant_io`, `firmware/tests/app_plant_link/test_app_plant_link.py` y el registro de ensayo que sigue                                                                                                                                                                                   |
| La misma suite corre en un juego de instrucciones Cortex-M de 32 bits, sin los casos que observan un pin                                                                    | QEMU                                            | `firmware/tests/plant_io` en `qemu_cortex_m3`                                                                                                                                                                                                                                                         |
| Un pin de salida retenido se mantiene en su nivel seguro y sigue la imagen cuando la réplica de las salidas está activa                                                     | Emulación (el emulador de GPIO de `native_sim`) | `test_hold_on_gpio_emul` en `firmware/tests/plant_io`                                                                                                                                                                                                                                                 |
| ZPLC alimenta una placa desde la planta, en un lazo, y mide el tiempo de respuesta y el pulso más corto que el enlace puede llevar                                          | Host (doble de prueba)                          | las pruebas de `packages/zplc-ide/src/plant/board`, que usan una placa falsa                                                                                                                                                                                                                          |
| La acción, su confirmación, la réplica, la detención y cada forma en que termina el modo (entrada rechazada, tiempo agotado, enlace perdido, desconexión) funcionan en ZPLC | Host (doble de prueba)                          | `plantIoAdapter.test.ts`, `PlantIoMode.test.tsx` y `OperationalStatusBar.dom.test.tsx` en `packages/zplc-ide`, con la placa falsa                                                                                                                                                                     |
| La aplicación del firmware compila, con el modo activado y desactivado, para las siete placas de la matriz del CI                                                           | Compilación para el destino                     | la compilación de tamaños del commit `d7d03cc6` para esas 7 placas; `CONFIG_ZPLC_PLANT_IO` es `default y` y ningún archivo de placa lo desactiva. El CI alojado compila las mismas 7 placas con el modo activado (`ci.yml`, ejecución 99, commit `77a381522`) y no comprueba la capacidad de cada una |
| El modo corre en una placa física, por USB serie o por TCP                                                                                                                  | HIL                                             | **Ninguna. Aún no existe una ejecución en una placa física.**                                                                                                                                                                                                                                         |

La única medición que existe es un ensayo en el simulador nativo, registrado en `specs/012-zplc-2-1-plant-simulation/evidence/plant-io-native-sim-rehearsal.json`. Un host Linux envió 500 tramas, una cada 20 ms, al simulador por una pseudoterminal. El viaje de ida y vuelta de una trama fue de 19,02 ms en la mediana (p50), 19,49 ms en el percentil 95 (p95) y 20,27 ms como máximo, y la ejecución no tuvo ningún ciclo tardío, ninguna trama rechazada ni ningún tiempo agotado. Es un host que habla con un simulador. No es una placa, no es un enlace real y no dice nada sobre los tiempos en una placa.

La tasa de cuadros y la latencia del enlace en una placa aún no se han medido. Esta documentación no da ninguna cifra para ellas ni una lista de placas que funcionen. Las ejecuciones que las medirán, en la ESP32-S3-DevKitC-1 y en la Raspberry Pi Pico, están escritas en `tools/hil/BENCH-2.1.md` y se hacen con `tools/hil/plant_io_bench.py`; todavía no se ha hecho ninguna.

## Quién lo inicia

Entrar al modo es una operación física: las salidas de una placa las decide algo distinto de sus propios pines. Por eso:

- **Una persona lo inicia, en cada sesión.** La acción es el comando **Alimentar la placa desde la planta**. ZPLC pregunta antes de iniciarlo. La pregunta dice que las entradas que enlaza el mapa de la planta toman sus valores de la planta simulada y no de sus terminales, y nombra las entradas que no están enlazadas: esas siguen leyendo sus terminales. También dice que los pines de las salidas quedan en su nivel seguro hasta que usted active la réplica, que el programa sigue actuando por la red cuando el proyecto usa Modbus o MQTT, que minimizar la ventana termina el modo y mostrar otra pestaña no, y que la placa detiene su programa o lo deja en pausa cuando el modo termina.
- **La IA y MCP nunca lo inician.** El servidor MCP no tiene ninguna herramienta que entre, alimente o replique una planta, y una prueba lo comprueba. Un agente puede ejecutar el escenario de una escena sin interfaz contra un entorno de ejecución simulado, lo que no toca ninguna placa.
- **El comando solo pregunta.** **Alimentar la placa desde la planta** (el menú En línea y un botón del documento de la planta) solo está disponible en modo de placa, con una placa conectada cuyo firmware ofrece la capacidad `PLANT` y con una planta cargada que ninguna simulación esté manejando. Se ofrece solo cuando ZPLC sabe que la placa tiene la compilación abierta; en otro caso la acción se deshabilita con el motivo: la placa tiene otro programa, ZPLC todavía no sabe qué programa tiene la placa, o el firmware no dice qué programa tiene. Abre la confirmación y no inicia nada. Cancelar es la opción predeterminada del diálogo, y no se construye ni se envía nada a la placa hasta que usted confirma. **Dejar de alimentar la placa** se atiende en cualquier momento, también mientras el modo aún arranca: la placa sale en cuanto responde a la entrada. Cuando usted desconecta la placa, ZPLC cierra la conexión antes de poder enviar la salida, así que la propia placa termina el modo por su tiempo de espera (`TIMEOUT`) y deja su programa detenido con las salidas seguras. Cuando usted cierra la ventana de ZPLC, pregunta antes ([qué lo termina en ZPLC](#qué-lo-termina-en-zplc-y-qué-no)), y la ventana se cierra cuando la placa salió del modo. Si la ventana desaparece sin la pregunta, como cuando la aplicación se cierra por un error, el mismo tiempo de espera termina el modo. Una placa conectada cuyo firmware no se puede alimentar, o un proyecto sin programa compilado, muestra la acción desactivada con el motivo al lado.
- **La barra de estado lo muestra.** Mientras el modo arranca o corre, la barra de estado muestra un tercer estado propio, distinto de Simulación y de Placa: **Iniciando el modo E/S de planta**, después **Modo E/S de planta**, con **Réplica de salidas activa** mientras la réplica de las salidas está activa. Sus detalles muestran **Tiempo de respuesta de la planta**, el último y el peor tiempo de ida y vuelta, o **Aún sin medir**. Si el modo no arranca, o la placa lo termina mientras sigue conectada, la barra vuelve a Placa y el documento de la planta dice por qué. Al lado del estado, **Mostrar la planta** y **Dejar de alimentar la placa** siguen a la vista mientras el modo corre, también cuando otra pestaña, un documento maximizado, el inicio de Aprender o una página de lectura tapa la planta.
- **La planta se mueve bajo la placa.** Mientras el modo corre, la planta sigue el reloj de pared y lee la imagen de salidas de la placa, así que el documento de la planta se mueve bajo el programa de la placa como lo hace bajo una simulación.

El firmware entra al modo solo dentro de una sesión abierta del enlace del dispositivo, y solo mientras el programa está en marcha.

## Firmware sin la capacidad

El modo es una capacidad que el firmware ofrece en el enlace de control: el bit `PLANT` del saludo. Una compilación con `CONFIG_ZPLC_PLANT_IO` desactivado no la ofrece y responde los cinco mensajes como no admitidos. Con ese firmware ZPLC lo dice, y una lección muestra su modalidad de hardware como no disponible, con el motivo:

- un firmware que solo habla el shell de texto: "Este firmware solo habla el shell de texto, por lo que no se puede alimentar desde la planta. Actualice el firmware a una versión con E/S de planta y vuelva a conectar, o ejecute la escena en simulación."
- un firmware con tramas pero sin el bit: "Este firmware no ofrece E/S de planta. Actualice el firmware a una versión que la ofrezca, o ejecute la escena en simulación."

## Qué hacen las salidas de la placa

- **Se mantienen seguras mientras el modo está activo.** Los pines de la placa conservan su nivel seguro documentado mientras la placa se alimenta desde la planta. La imagen de salidas sigue llevando lo que escribe su programa, y la planta la lee. El nivel seguro es el que se configuró para cada salida, así que no siempre es apagado.
- **Solo se retienen los pines.** Modbus y MQTT no conocen el modo. El programa se ejecuta, así que lo que escribe por la red sigue saliendo: un programa que manda a un variador por Modbus puede moverlo mientras los pines están retenidos. Antes de iniciar, desconecte o deje en condición segura los equipos que el programa manda por la red.
- **Replicar es una segunda decisión.** Una persona puede activar la réplica de las salidas para la sesión, y solo entonces los pines siguen la imagen de salidas. Está desactivado cada vez que el modo se inicia. Mientras el modo corre, el documento de la planta muestra la casilla **Replicar las salidas en la placa**, que la activa y la desactiva y dice que las salidas reales de la placa se mueven mientras está activa, y el botón **Dejar de alimentar la placa**.
- **El intercambio no retrasa el ciclo.** El ciclo toma los valores de la planta sin esperar al enlace, y la placa cuenta como tardío un ciclo que no encuentra una trama nueva (vea [qué puede ver mientras corre](#qué-puede-ver-mientras-corre)).

## Cómo termina el modo

El modo termina cuando usted lo cierra, cuando la placa no recibe una trama a tiempo, cuando termina la sesión, cuando se pierde el enlace, cuando el programa se detiene, se pausa o se reinicia, cuando la placa informa una falla o cuando las tramas rompen el protocolo: la placa desiste tras ocho tramas rechazadas seguidas, y ZPLC termina el modo con el primero. Estos son los motivos; [qué puede ver mientras corre](#qué-puede-ver-mientras-corre) dice cuándo los muestra el documento de la planta:

| Motivo        | Qué terminó el modo                                                         |
| ------------- | --------------------------------------------------------------------------- |
| `CLOSED`      | una persona lo cerró                                                        |
| `TIMEOUT`     | no llegó ninguna trama válida dentro del tiempo límite de la entrada        |
| `SESSION_END` | terminó la sesión: se cerró, quedó inactiva, la tomó otro o cambió su clave |
| `LINK_LOST`   | la placa vio caer su enlace                                                 |
| `RUN_CONTROL` | el programa se detuvo, se reinició, se cargó, se pausó o se reanudó         |
| `FAULT`       | la placa informó una falla                                                  |
| `PROTOCOL`    | una trama rompió el protocolo y fue rechazada                               |

Todo motivo termina igual: **el programa se detiene y las salidas pasan a su nivel seguro**, como las deja un comando STOP (imagen de salidas reiniciada, forzados liberados). Un caso es distinto: cuando una pausa o un punto de interrupción termina el modo, el programa queda en pausa, con los pines en su nivel seguro y con su imagen de salidas y sus forzados conservados. La placa no sigue con valores viejos de la planta ni vuelve sola a sus pines. Para seguir, una persona vuelve a poner el programa en marcha, y este empieza leyendo sus pines.

### Qué lo termina en ZPLC, y qué no

El modo depende de su decisión, de la placa y del proyecto, no de la disposición de la ventana.

- **Sigue** cuando usted cambia el tamaño, divide o maximiza, mueve la planta al otro grupo, muestra otra pestaña, otra actividad, el inicio de Aprender o la página de lectura de una lección, pasa a otra aplicación, cambia el tema, el idioma o la densidad, ve el esquema en lugar de la vista 3D, o cuando un archivo se lee o se guarda otra vez con el mismo contenido.
- **Pregunta antes** cuando la planta desaparecería: cuando usted cierra su pestaña, cierra el proyecto, abre otro proyecto o una lección, o cierra la ventana. La pregunta es **¿Dejar de alimentar la placa?** Una respuesta es **Dejar de alimentar la placa**. La otra es la predeterminada y nombra lo que queda: **Seguir con la pestaña abierta**, **Seguir con el proyecto abierto** o **Seguir con la ventana abierta**. Es la última pregunta: la de los cambios sin guardar, los valores forzados y la elección de una carpeta van antes. No se envía nada a la placa antes de su respuesta. Si el modo termina solo mientras la pregunta está abierta, la pregunta se va y no se cierra nada.
- **Termina y dice por qué** cuando cambia el contenido de la escena o del mapa de la planta, cuando se carga otro programa, cuando usted elige otra planta, cuando la placa se desconecta, cuando usted minimiza u oculta la ventana, cuando un error cierra la barra de herramientas o el documento de la planta, y cuando falla en ZPLC el temporizador que marca el ritmo de las tramas (el siguiente inicio crea uno nuevo). El programa que cuenta es el que se cargó: una edición que no se cargó no termina el modo, y tampoco un archivo de escena a medio escribir.

**Minimizar la ventana termina el modo.** Ni la planta ni la marca del modo están a la vista entonces. Otra aplicación encima de la ventana no lo termina. Esto se probó en Linux; en Windows y en macOS no se probó.

Todo mensaje dice también qué pasa con la placa: detiene su programa y lleva sus salidas al nivel seguro, o queda en pausa con sus salidas en el nivel seguro. El mensaje después de **Dejar de alimentar la placa** dice lo mismo. Está en el documento de la planta o, cuando otra pestaña lo tapa, en una notificación.

**Qué tan viejo puede ser un valor de la planta.** El tiempo límite se pide al iniciar el modo, y el firmware concede un valor de 50 ms a 2000 ms. Cuando no llega ninguna trama válida dentro de él, el modo termina con `TIMEOUT`. Un valor de la planta que el programa lee tiene, por lo tanto, como máximo la antigüedad del tiempo límite más un ciclo. Una trama rechazada no cuenta como trama: no cambia ninguna entrada y no reinicia el tiempo límite.

En una placa cuyo puerto USB no informa el estado de la línea, como el puerto USB-Serial/JTAG de la ESP32-S3, el tiempo límite es lo que detecta un cable desconectado. Estas reglas se muestran en las pruebas del firmware a nivel de host, de simulador nativo y de emulación. Todavía no se muestran en una placa.

## El protocolo

El modo usa cinco mensajes de petición y respuesta del [enlace del dispositivo por tramas](../reference/runtime-api.md) y un evento. Por USB serie, las tramas viajan como líneas `zplc link <hex>` del shell, como cualquier otro mensaje por tramas. Cada mensaje exige una sesión abierta.

| Mensaje          | Id     | Petición                                                                                           | Respuesta, después del byte de estado                                                                                                         |
| ---------------- | ------ | -------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `PLANT_ENTER`    | `0x70` | el tiempo límite, la cantidad de entradas y de salidas, y un descriptor de 3 bytes por cada ranura | el id de la entrada, los bytes de entradas y de salidas, las ranuras por dirección, el tiempo límite concedido                                |
| `PLANT_FRAME`    | `0x71` | el id de la entrada, un número de secuencia y los valores de las entradas                          | la última secuencia que aplicó un ciclo, los ciclos, el indicador de réplica, los conteos de tardíos y rechazados, los valores de las salidas |
| `PLANT_EXIT`     | `0x72` | nada                                                                                               | el motivo (`CLOSED`), los conteos de tramas, tardíos y rechazados                                                                             |
| `PLANT_MIRROR`   | `0x73` | 0 o 1                                                                                              | el estado de la réplica                                                                                                                       |
| `PLANT_STATUS`   | `0x74` | nada                                                                                               | activo, el id de la entrada, la réplica, los conteos de tramas, tardíos y rechazados, la antigüedad de la última trama                        |
| `EVT_PLANT_EXIT` | `136`  | (un evento que envía la placa)                                                                     | el motivo y las tramas                                                                                                                        |

Un descriptor nombra un desplazamiento en bytes de la imagen de entradas o de salidas y un tipo: BOOL con su bit, INT o REAL. Los valores viajan igual en los dos sentidos: un mapa de bits con los valores BOOL, después cada INT en 2 bytes y cada REAL en 4 bytes (IEEE 754), en orden little endian. Una entrada enlaza como máximo 32 ranuras por dirección (`CONFIG_ZPLC_PLANT_MAX_SLOTS`, de 8 a 64). El firmware comprueba cada trama antes de cambiar una entrada: el CRC de la trama, la sesión, el id de la entrada, la longitud exacta, los bits de relleno, que cada REAL sea un número finito y que la secuencia sea más nueva que la anterior.

TCP no está disponible para este modo. El firmware de Zephyr no tiene transporte TCP para el enlace del dispositivo; solo las pruebas del host muestran que el motor pide autenticación a un enlace de red antes de atender el modo.

## La latencia y el aviso de pulso

En cada intercambio ZPLC mide dos tiempos, sobre los últimos 200 intercambios:

- el **viaje de ida y vuelta**, desde que envía una trama hasta que lee su respuesta (el último valor, la mediana, el percentil 95 y el peor);
- el **intervalo**, entre dos respuestas seguidas (el último valor y el peor).

La placa también informa sus conteos de tardíos y rechazados con cada respuesta.

Un pulso de sensor más corto que el intervalo entre dos tramas puede caer entre ellas, y un ciclo de margen cubre la captura. Un pulso se puede perder cuando el peor intervalo más un ciclo es más largo que el pulso más corto de la escena. ZPLC hace esta comparación en cada intercambio, con el peor intervalo que midió y el intervalo de la tarea que lee la planta, como lo informa la placa, o como lo da el proyecto cuando la placa no lo informó. Mientras un pulso se puede perder, el documento de la planta muestra una nota debajo del botón **Dejar de alimentar la placa**. Su título es **El programa puede perder un pulso corto**, y da cuatro tiempos: el pulso de sensor más corto de la escena, lo que un pulso tiene que durar en esta conexión, el tiempo más largo entre dos respuestas de la placa y un ciclo del programa.

La nota es un aviso, no una falla: el modo sigue en marcha y nada cambia en la placa. Un lector de pantalla la dice una vez cada vez que el modo corre. Permanece unos segundos después de que la condición termina, para que no aparezca y desaparezca mientras el intervalo se mueve alrededor del límite, y se va cuando el modo termina.

Qué puede hacer:

- Ejecute la escena en simulación. Allí la planta y el programa se turnan, ciclo a ciclo, así que ningún pulso cae en un intervalo del enlace. Es la manera de comprobar un programa que tiene que reaccionar a cada pulso.
- Mire el ciclo. Cuando el tiempo de la nota es sobre todo el ciclo, un intervalo más corto de la tarea baja lo que un pulso necesita. ZPLC envía una trama cada 20 ms, así que con una tarea de 10 ms un pulso necesita al menos 30 ms en cualquier conexión: una escena con un pulso más corto, como _Paletizador de capas_ (20 ms), siempre muestra el aviso.
- En una escena propia, `shortestPulseMs` del [archivo de la escena](./scene-format.md) es el pulso que ZPLC compara. Sin un valor allí, ZPLC no avisa.

**Un pulso corto de salida se pierde de la misma manera, y ZPLC no avisa de eso.** Cada respuesta de la placa lleva las salidas como están en ese momento, y la placa no guarda lo que pasó entre dos respuestas. Una salida que está en TRUE durante un ciclo de 10 ms puede encenderse y apagarse entre dos respuestas, así que la planta nunca la ve. _Cola contada_ es un ejemplo: su programa pide la segunda y la tercera caja con un ciclo de `Emit`. Cuando ese pulso se pierde la caja no llega, y el programa la espera con la cinta en marcha. En simulación esto no pasa. Qué puede hacer en su programa:

- Mantenga la salida hasta que un sensor de la planta confirme lo que pidió. Es la única manera que no depende del enlace.
- O manténgala, por ejemplo con un `TP`, más que el tiempo más largo entre dos respuestas de la placa. La nota de arriba da ese tiempo mientras está en pantalla. Es lo que se midió hasta ahora, y no un límite: un momento más lento del enlace todavía puede perder el pulso.
- O dé a la tarea un intervalo más largo que ese tiempo, para que un ciclo dure más que él. El pulso que necesitan los sensores crece con el intervalo.

La misma regla decide qué escenas pueden ofrecer la modalidad de hardware: el pulso más corto debe ser al menos el peor intervalo más un ciclo en las dos placas del estudiante por USB serie, y solo cuenta una ejecución registrada en una placa en el banco. Cada escena incluida declara su pulso. Las cuatro plantas de 2.0 no declaran ninguno, así que ZPLC usa el pulso de sensor más corto de los escenarios calificados de sus lecciones, sin cambiar ningún escenario, hash ni calificación: 20 ms para el motor, 10 ms para la cinta, 20 ms para el tanque y 60 ms para el cruce peatonal. La tabla `specs/012-zplc-2-1-plant-simulation/evidence/plant-io-qualification.json` es provisional: se hace con la placa falsa de las pruebas, no con una placa, y no ofrece ninguna escena ni ninguna planta.

### Qué puede ver mientras corre

| Qué                                                         | Dónde en ZPLC 2.1                                                                                                                                                                                                                                                                     |
| ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| La planta que se mueve bajo el programa de la placa         | El documento de la planta                                                                                                                                                                                                                                                             |
| El último y el peor viaje de ida y vuelta                   | Los detalles de la barra de estado, **Tiempo de respuesta de la planta**                                                                                                                                                                                                              |
| Por qué terminó el modo, y que la placa detiene su programa | El documento de la planta, o una notificación cuando otra pestaña lo tapa, la placa se desconectó, o cambió la planta, sus archivos, el programa o el proyecto                                                                                                                        |
| El conteo de tardíos y el conteo de rechazados de la placa  | No se muestran. La herramienta de banco `tools/hil/plant_io_bench.py` escribe ambos en su registro ([en el banco](../development/hardware-in-the-loop.md#el-modo-es-de-planta-en-el-banco))                                                                                           |
| Un pulso que se puede perder, con el peor intervalo         | El documento de la planta, como una nota mientras se cumple, y los detalles de la barra de estado, **Se puede perder un pulso corto**, con el pulso de la escena y el que el enlace necesita. El pulso más corto de una escena incluida está en la página de la [escena](./scenes.md) |

- **El conteo de tardíos** es la cantidad de ciclos que no encontraron una trama nueva. ZPLC envía una trama cada 20 ms, así que una tarea de 10 ms encuentra una trama nueva en uno de cada dos ciclos, aproximadamente, y el conteo crece con el otro. Es normal: es información, no un error.
- **El conteo de rechazados** es la cantidad de tramas que la placa rechazó. No lo necesita para saber que algo anda mal: ZPLC termina el modo con la primera trama rechazada, y el documento de la planta dice "El modo de E/S de planta terminó: la placa rechazó una trama que no cumplía el protocolo."

Nivel de evidencia: host, con la placa falsa de las pruebas. Nada de esto se ha visto en una placa física.

## Qué conectar

Para una escena, la placa solo necesita la conexión con ZPLC: un cable USB serie al computador. Las entradas que enlaza el mapa de la planta no necesitan nada en sus terminales, porque la planta las suministra. Una entrada que el mapa no enlaza sigue leyendo su terminal, así que lo que esté conectado a ella llega al programa. Las salidas se mantienen seguras, así que una lámpara o un relé conectado a una salida no sigue a la planta a menos que active la réplica de las salidas.

Ninguna lección ofrece hoy la modalidad de hardware por el modo de E/S de planta. Toda lección de escena es solo de simulación y dice por qué. Aun así, una escena puede alimentar una placa fuera de una lección: abra un proyecto que tenga un `scene.json` y un `plant-map.json`, por ejemplo la carpeta de una lección de escena, que es un proyecto común, elija la placa en **Configuración del proyecto**, **Destino**, compílelo para la placa y cárguelo con **Cargar**. ZPLC avisa mientras el enlace puede perder el pulso más corto de la escena (vea [la latencia y el aviso de pulso](#la-latencia-y-el-aviso-de-pulso)). Todavía no hay ninguna escena calificada para una placa. Cuando una lección la ofrezca, su página dirá qué conectar para esa lección, y una comprobación en la placa se rotulará como un resultado de hardware, como en la [modalidad de hardware](../learn/hardware-track.md).

## Lo que no se afirma

Ninguna placa ha corrido este modo en una prueba registrada. La prueba en una placa está pendiente del registro del banco del dueño del proyecto (`tools/hil/BENCH-2.1.md`, que incluye los pasos de la acción de ZPLC). En Windows y macOS el modo no está medido: nadie lo ha ejecutado allí. Esta página no da tiempos, tasa de cuadros ni lista de placas para él. Cuando se registre una ejecución de hardware, esta página citará su archivo y el peor intervalo que midió.

## Consulte también

- [El editor de escenas](./scene-editor.md)
- [Las escenas incluidas](./scenes.md)
- [El reloj de la planta](./clock.md)
- [Modalidad de hardware](../learn/hardware-track.md)
- [Pruebas del firmware](../development/firmware-testing.md#plant-io-mode)
