---
sidebar_position: 3
slug: /runtime/persistence
id: persistence
title: Persistencia y memoria retentiva
sidebar_label: Persistencia
description: 'Qué conserva ZPLC entre reinicios: el programa verificado y la región RETAIN, cómo se sobrevive a un corte de energía, qué restaura un reinicio, el presupuesto de desgaste de la flash de cada placa y qué no se ha medido.'
---

# Persistencia y memoria retentiva

ZPLC conserva dos cosas entre reinicios: el programa verificado y los valores de las variables declaradas `RETAIN`. Esta página explica dónde se guarda cada una, cómo se sobrevive a un corte de energía, qué restaura un reinicio y cuánto dura la flash de cada placa. Léala antes de depender de que un valor sobreviva a un reinicio.

Una restauración publica el programa detenido y listo. Nunca lo inicia: una persona emite `zplc start`. Lo que hacen las salidas antes de eso es el estado seguro descrito en [la página del planificador](./scheduler.md#estado-seguro-de-una-salida), y requiere evidencia registrada en la placa exacta.

## Dónde se guarda cada cosa

El núcleo guarda mediante las llamadas de persistencia del HAL, de modo que cada plataforma conserva los mismos registros a su manera.

| Plataforma                        | Backend                                                                                                                                                                                                                                                                                                                             |
| --------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Firmware Zephyr                   | El almacén de programas, cuando el perfil lo habilita, usa NVS, o ZMS en una placa cuyos sectores de flash superan los 64 KB que NVS acepta (la Nucleo-H743ZI). Los registros `RETAIN`, las claves de configuración y las credenciales usan las mismas llamadas del HAL.                                                            |
| Simulación nativa                 | Archivos en el directorio de persistencia: el almacén de programas y los registros `RETAIN`. ZPLC usa la carpeta `native-simulation` de su carpeta de datos de usuario; un `zplc_runtime` iniciado a mano usa `ZPLC_PERSIST_ROOT`, por defecto `~/.zplc`.                                                                           |
| Runtime de software (WebAssembly) | Los registros `RETAIN` pasan por las llamadas del HAL del módulo a la página anfitriona, que los guarda en la carpeta `build/retain` del proyecto abierto, o en la memoria de la página cuando no hay proyecto abierto. El almacén de programas de la sesión está en memoria. Véase [el runtime de software](./browser-runtime.md). |

## Conservar el programa

Cuando un perfil tiene un almacén de programas operativo, una carga `.zplc` verificada se confirma a través de él. Al arrancar, el almacén entrega el artefacto para su verificación y el runtime lo restaura detenido.

```mermaid
flowchart LR
  Load[Carga .zplc verificada] --> Save[Confirmación en el almacén de programas]
  Save --> Ready[Cargado y detenido]
  Boot[Reinicio del dispositivo] --> Restore[Verificar y restaurar]
  Restore --> Ready
  Ready --> Start[zplc start explícito]
```

### Cómo sobrevive el almacén a un corte de energía

El almacén tiene dos ranuras, A y B, y un registro activo pequeño que nombra la ranura que debe ejecutarse. Una ranura es el artefacto, un pie de 8 bytes (`ZPE1` y la longitud del artefacto) y un registro de metadatos de 32 bytes, y todos los registros llevan un CRC-32 y la versión de formato. El runtime de host y el firmware ejecutan el mismo código, `zplc_program_store.c`, sobre las llamadas de persistencia del HAL.

Una carga escribe la ranura que no está activa, la relee y la verifica, escribe los metadatos como preparados y los relee, y solo entonces escribe el registro activo. Esa escritura es el único punto en que el programa nuevo pasa a ser el que se restaura. Después los metadatos se reescriben como confirmados.

| Un corte de energía ...                                         | Qué encuentra la siguiente restauración                                                                               |
| --------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| antes de escribir el registro activo                            | El programa anterior. Un almacén que nunca tuvo uno está vacío.                                                       |
| a mitad del contenido nuevo                                     | El programa anterior: una ranura a medias vieja y a medias nueva no pasa el CRC-32 de su artefacto y nunca se acepta. |
| después del registro activo y antes de reescribir los metadatos | El programa nuevo: la ranura se releyó antes de mover el puntero.                                                     |
| que daña el registro activo                                     | La última ranura confirmada y completa.                                                                               |

Los registros que existen y no verifican nunca se toman por un almacén vacío: la restauración los informa como no verificables y una carga se niega a escribir encima. Un almacén escrito por el primer firmware (una clave, `code_len` y `code`) se restaura tal cual y se migra en el siguiente carga.

Un almacén clave-valor en flash guarda una entrada dentro de un sector de borrado, así que el contenido se corta en trozos de `CONFIG_ZPLC_PROGRAM_STORE_CHUNK_SIZE` bytes (1024 por defecto), cada uno bajo su propia clave.

### El tamaño de un programa

El mayor artefacto es un único número, `CONFIG_ZPLC_CODE_SIZE_MAX`. Es la región de código, el mayor artefacto que acepta el cargador, el tamaño de los búferes de recepción y de restauración, el `max_artifact_size` que informa `zplc sys info` y el tamaño que se comunica a ZPLC para la placa. La compilación falla si dos ranuras de ese tamaño, en trozos, no caben en la partición de almacenamiento. Los perfiles Raspberry Pi Pico y Waveshare RP2040-Zero fijan 24576 bytes (su partición de 128 KB también guarda los registros RETAIN), el perfil STM32F746G Discovery 16384 y el perfil Arduino Opta WiFi 32768 (su RAM), el perfil ESP32-S3 mantiene sus 8192 y los demás perfiles mantienen 45056. El búfer de recepción de la carga y la VM guardan cada uno un programa en RAM, así que un perfil gasta dos veces su tamaño de código.

### Revertir una carga fallida

Una carga tiene que saber, antes de escribir, que existe un programa real al que volver. El almacén lee ese programa en el búfer de recepción cuando empieza una carga (`zplc load`, `zplc sched load` y el inicio de una transferencia de programa del enlace de dispositivo), mientras el búfer está libre. La confirmación del final sigue adelante solo si el registro activo y los dos registros de metadatos son todavía los de los que se leyó la respuesta; si no, no se escribe nada. Un almacén cuyos registros no verifican nada no da reversión, y la confirmación se niega.

### Evidencia

Nivel de evidencia: host y destino emulado. Se inyectó un corte de energía en cada operación de una carga y una escritura truncada en cada registro, en el host (`test_program_store`, que también barre la carga como lo hace el firmware), y en cada operación de una carga del tamaño máximo sobre el simulador de flash de NVS en `native_sim` (`program_store_nvs`). No se ha probado un corte de energía en una placa: el controlador de flash, el tiempo de borrado y la alimentación de cada perfil necesitan el registro de hardware de ese perfil.

## Variables retentivas

El compilador acepta `VAR RETAIN` y `VAR_GLOBAL RETAIN`, coloca esas variables en la región retentiva (dirección `0x4000`, 4 KB por defecto) y aplica sus valores iniciales declarados solo cuando la región no contiene estado guardado. El runtime guarda la región y la restaura cuando se vuelve a cargar el mismo programa. Para una guía de uso en un proyecto, véase [Variables retentivas](../guides/retained-variables.md).

Todo lo que sigue es evidencia de host, de simulador y de compilación. No se midió ninguna placa y ninguna ha pasado por un corte de energía bajo prueba.

### Qué se guarda y cuándo

| Momento                                          | Qué ocurre                                                                                                                                                                                                                                                                             |
| ------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Carga de programa y restauración al arrancar     | La región se restaura desde los registros guardados antes del primer ciclo, o se inicializa en cero cuando ningún registro coincide. El estado dice cuál.                                                                                                                              |
| `STOP` (ordenado)                                | La región se guarda con los valores del último ciclo completo. Una parada de un runtime con falla no guarda nada.                                                                                                                                                                      |
| Mientras corre                                   | La región se guarda como máximo una vez por intervalo, en un límite de ciclo, y solo si cambió desde el último registro guardado.                                                                                                                                                      |
| Apagado limpio del runtime de host               | Se guarda como un `STOP`.                                                                                                                                                                                                                                                              |
| Restablecer en la simulación (`execution.reset`) | Un reinicio en frío: la región se inicializa y esa región inicializada se guarda, de modo que los valores anteriores no vuelven.                                                                                                                                                       |
| Restablecer en una placa (`zplc reset`)          | El programa se detiene, lo que guarda la región, y el programa guardado se carga de nuevo, lo que la restaura: los valores se conservan. Después de una falla no se guarda nada, y vuelve el último registro. Probado con la aplicación del firmware en `native_sim`, no en una placa. |

En el firmware un guardado periódico corre en su propia cola de trabajo, fuera del ciclo, y mantiene el cerrojo de memoria solo durante la copia de la región, nunca durante la escritura al almacenamiento. En el host corre en el bucle principal entre dos ciclos. Un corte de energía entre dos guardados pierde los cambios desde el último registro; esa es la razón del intervalo, que el presupuesto de flash de abajo acota desde el otro lado.

### Cuánto puede perder un corte de energía

En una placa el firmware revisa una vez por intervalo, contado desde la carga del programa, y omite el guardado cuando el último registro tiene menos de un intervalo. Por eso la pérdida depende de lo que ocurrió antes del corte:

- Un programa que corrió sin detenerse pierde los cambios de hasta un intervalo, aproximadamente.
- Después de un `STOP` y un arranque del mismo programa, la pérdida puede llegar a unos **dos intervalos**. La parada guardó un registro entre dos revisiones, de modo que la siguiente lo encuentra demasiado reciente y deja el guardado para la que sigue.

| Placa                                                                        | Intervalo | Lo máximo después de una parada y un arranque, aproximadamente |
| ---------------------------------------------------------------------------- | --------- | -------------------------------------------------------------- |
| ESP32-S3-DevKitC-1, Arduino GIGA R1, Arduino Opta WiFi, STM32F746G Discovery | 60 s      | 2 minutos                                                      |
| Raspberry Pi Pico, Waveshare RP2040-Zero                                     | 300 s     | 10 minutos                                                     |
| STM32 Nucleo-H743ZI                                                          | 600 s     | 20 minutos                                                     |
| Una placa que no fija un intervalo propio                                    | 3600 s    | 2 horas                                                        |

Una revisión que encuentra el runtime ocupado con un comando, como una carga o una parada, y un guardado que falla dejan el guardado para la revisión siguiente, lo que suma un intervalo más. El runtime de host revisa entre dos ciclos, de modo que pierde hasta un intervalo, aproximadamente. Esto se leyó en el código. En un recorrido del firmware en `native_sim`, con un intervalo de 60 s, el guardado llegó 2 minutos después de una parada y un arranque. No se midió ninguna placa.

### El registro

Dos registros se alternan, de modo que un corte de energía durante un guardado nunca destruye el último bueno. Un guardado escribe la ranura más antigua con un número de secuencia uno por encima del más nuevo. Cada registro se corta en trozos de como máximo `CONFIG_ZPLC_RETAIN_CHUNK_SIZE` bytes (1024 por defecto), guardados bajo las claves `retain_a0`, `retain_a1`, ... y `retain_b0`, ..., porque una entrada del almacenamiento puede ser menor que la región.

| Desplazamiento | Tamaño | Campo                                                                               |
| -------------- | ------ | ----------------------------------------------------------------------------------- |
| 0              | 4      | Número mágico `ZRTN`                                                                |
| 4              | 2      | Versión de formato, 1                                                               |
| 6              | 2      | Reservado, cero                                                                     |
| 8              | 4      | Número de secuencia, nunca 0                                                        |
| 12             | 4      | Identidad del programa: la palabra de identidad, descrita abajo                     |
| 16             | 4      | Identidad del programa: la palabra de tamaño de código de la cabecera del artefacto |
| 20             | 4      | Hash de disposición                                                                 |
| 24             | 4      | Longitud del contenido, el tamaño de la región `RETAIN`                             |
| 28             | n      | Contenido, los bytes de la región                                                   |
| 28+n           | 4      | CRC-32 de todos los bytes anteriores                                                |

La palabra de identidad es el CRC-32 de 8 bytes: la palabra CRC32 de la cabecera del artefacto y la [identidad de compilación](./isa.md#profundidad-de-las-tareas-e-identidad-de-compilación) del programa, en little-endian. La identidad de compilación cambia con el código y las tareas, y la palabra de la cabecera cambia con las etiquetas de comunicación y los valores seguros, de modo que un cambio en cualquiera de ellos descarta los valores retentivos. La palabra de la cabecera sola no alcanza: en un artefacto compilado por 2.0.0 o 2.0.1, es la misma para todos los programas de un mismo tamaño que no tienen etiquetas ni valores seguros. Para un artefacto sin identidad de compilación, la palabra de identidad es la de la cabecera.

El runtime de 2.0.0 y 2.0.1 guardaba solo la palabra de la cabecera. Un runtime posterior rechaza ese registro una vez, con el motivo `identity_mismatch`, y arranca con la región inicializada. [Variables retentivas](../guides/retained-variables.md#3-qué-descarta-los-valores) dice qué hacer con una placa que todavía tiene ese firmware.

El hash de disposición es un CRC-32 sobre el tamaño de la región, la dirección de la región, la versión de la ISA, el contador de borrador del contrato y la identidad del programa. Un programa que cambia en un byte tiene otra identidad, de modo que una recompilación descarta los valores retenidos: el runtime no tiene una disposición a nivel de variable para llevarlos a través de un cambio.

### Qué hace un reinicio

La restauración toma el registro válido con la secuencia más alta cuya identidad y disposición coinciden. Si un registro falla su suma de verificación, se prueba el otro. Si ninguno coincide, la región se pone en cero y el estado dice por qué:

| `reason`            | Significado                                                                                                                        |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `restored`          | Se restauró un registro válido de este programa y disposición.                                                                     |
| `none`              | Ningún registro en ninguna de las dos ranuras: primer arranque, almacenamiento borrado o sin backend de almacenamiento.            |
| `identity_mismatch` | Existen registros válidos, escritos por otro programa.                                                                             |
| `layout_mismatch`   | El mismo programa, pero otro tamaño de región, dirección o disposición del runtime.                                                |
| `corrupt`           | Existen registros y ninguno pasa las comprobaciones de formato y de suma de verificación.                                          |
| `io_error`          | El backend de almacenamiento falló en ambas ranuras. Los guardados se rechazan hasta que una restauración lea de nuevo el backend. |
| `reset`             | Un reinicio en la simulación inicializó la región. En una placa, reiniciar da `restored`.                                          |
| `not_restored`      | No hay programa cargado.                                                                                                           |

El estado del runtime nativo lleva esto junto a los campos existentes:

```json
"retain": {"reason": "restored", "restored": true, "sequence": 12, "saves": 3, "save_errors": 0, "saved_at_ms": 94000}
```

`saved_at_ms` es el tiempo de actividad del runtime del último registro escrito en esta sesión, o `null` cuando no hubo ninguno. En el firmware los mismos valores están en `zplc sched status` y `zplc sched status --json`.

### Runtimes de host y WebAssembly

El host POSIX aplica el mismo módulo y las mismas reglas. Su intervalo de guardado periódico es de 30 segundos por defecto y se puede fijar con la variable de entorno `ZPLC_RETAIN_SAVE_INTERVAL_MS`: `0` desactiva los guardados periódicos (un `STOP` y un apagado siguen guardando), un valor de 100 a 86400000 fija el intervalo, y cualquier otro valor se ignora con un mensaje en la salida de error estándar. Un programa en el simulador de host conserva por eso sus valores `RETAIN` de una sesión a la siguiente, como lo hace un controlador; use `execution.reset`, u otro directorio de persistencia, para partir de los valores declarados.

El runtime WebAssembly enlaza el mismo módulo. Guarda en `STOP`, en `execution.reset` y al cerrar, y restaura cuando se carga un programa. La página guarda los registros en la carpeta `build/retain` del proyecto abierto, o en su memoria cuando no hay proyecto abierto. El intervalo periódico es de 30 segundos, porque un módulo no tiene variable de entorno. La escritura en la carpeta sigue a la llamada que guarda, así que una página que se cierra entre ambas puede perder ese registro; el anterior sigue siendo válido porque se alternan dos registros.

### Activarlo en una placa de firmware

`CONFIG_ZPLC_RETAIN_PERSIST` está activado en el perfil de cada placa distribuida. La opción en sí está desactivada por defecto, de modo que un archivo de placa propio debe fijar `CONFIG_ZPLC_RETAIN_PERSIST=y`. La ruta de escritura está cubierta por la suite `retain_persist` en `native_sim` y por la aserción de desgaste en tiempo de compilación de más abajo, y una escritura en flash puede detener la búsqueda de instrucciones en componentes que ejecutan desde la misma flash. Estar activado no es un registro de hardware: que un valor sobreviva a un ciclo de energía en una placa es lo que mide el paso de ciclo de energía del plan de hardware en el lazo, con la imagen HIL (`-DCONFIG_ZPLC_HIL_IMAGE=y`, que nunca se distribuye), y esa imagen cuesta unos 8,5 KB más de RAM en los perfiles RP2040.

## Presupuesto de desgaste de flash por placa

Cada guardado de una región modificada cuesta borrados de flash, y el peor caso es una región que cambia en cada intervalo. Para una placa:

- un guardado escribe el registro más la sobrecarga de entrada de cada trozo (unos 64 bytes cada uno, una estimación que cubre un bloque de escritura de 32 bytes);
- la partición de almacenamiento absorbe los bytes de desgaste de la tabla por cada borrado de todos los sectores: los sectores menos el que NVS mantiene libre, menos los datos vivos que la recolección de basura copia en cada rotación (las dos ranuras de programa y el registro RETAIN que no se está escribiendo; en la Pico, unos 59.000 bytes);
- la flash está especificada para un número de ciclos de borrado por sector.

Guardados que aguanta la flash = ciclos de borrado x bytes de desgaste / bytes por guardado, y vida = guardados x intervalo. La compilación falla cuando el intervalo hace esa vida más corta que `CONFIG_ZPLC_RETAIN_LIFE_YEARS` (10 por defecto), de modo que una placa no puede salir con un intervalo que sus propios números no sostienen.

Todos los números de abajo son estimaciones de ingeniería a partir de la clase de hoja de datos del componente y de la disposición de las particiones del archivo de la placa. Ninguna placa se midió.

| Placa                                              | Partición de almacenamiento                                                                 | RETAIN     | Ciclos nominales | Bytes de desgaste | Intervalo | Vida estimada en el peor caso |
| -------------------------------------------------- | ------------------------------------------------------------------------------------------- | ---------- | ---------------- | ----------------- | --------- | ----------------------------- |
| Raspberry Pi Pico y Waveshare RP2040-Zero (RP2040) | 128 KB de la NOR QSPI de la placa, 32 sectores de 4 KB                                      | 4 KB       | 100.000          | 67.000            | 300 s     | 14,3 años                     |
| Arduino GIGA R1 (STM32H747 M7)                     | `zplc_nvs_partition`: 7 MB de la NOR QSPI externa, sectores de 4 KB supuestos               | 4 KB       | 100.000          | 7.300.000         | 60 s      | más de 100 años               |
| Arduino Opta WiFi (STM32H747 M7)                   | `zplc_nvs_partition`: 7 MB de la NOR QSPI externa, sectores de 4 KB supuestos               | 4 KB       | 100.000          | 7.300.000         | 60 s      | más de 100 años               |
| STM32F746G Discovery                               | `zplc_nvs_partition`: 15 MB de la NOR QSPI externa, subsectores de 4 KB supuestos           | 4 KB       | 100.000          | 15.700.000        | 60 s      | más de 100 años               |
| ESP32-S3-DevKitC-1 (N8R8)                          | `zplc_nvs_partition`: 192 KB de la NOR SPI del módulo a partir de 4 MB, 48 sectores de 4 KB | 1 KB       | 100.000          | 184.000           | 60 s      | 29,5 años                     |
| STM32 Nucleo-H743ZI                                | `zplc_nvs_partition`: 384 KB de la flash interna, 3 sectores de 128 KB, en ZMS              | 4 KB       | 10.000           | 253.000           | 600 s     | 10,8 años                     |
| Una placa sin números                              | cualquiera                                                                                  | cualquiera | 10.000           | 40.000            | 3600 s    | 10,3 años para 4 KB           |

Lea dos veces la fila de la Pico: a 30 segundos, el valor por defecto del host, la misma placa agotaría su almacenamiento en unos 1,4 años. El intervalo es un mínimo, pues una región que no cambia nunca se escribe, de modo que un programa cuyos valores retenidos cambian poco desgasta la flash mucho menos de lo que dice esta tabla.

Un `STOP` de una región modificada es un guardado más y no forma parte del presupuesto, porque es una orden de una persona. Un script que detiene y arranca el controlador cada pocos segundos, con valores retenidos que cambian en cada ejecución, gasta el presupuesto de un año en días.

## Qué almacén ocupa qué partición

Una placa con firmware tiene hasta dos almacenes en la flash: los registros del HAL (las ranuras del programa, `RETAIN`, las claves de configuración `cfg_00` a `cfg_99` y las credenciales) y, en las placas con red, el sistema de archivos de configuración (LittleFS: el archivo de configuración, los archivos de certificados y, donde las credenciales de Wi-Fi pasan por la configuración, esas credenciales). Dos almacenes en una misma partición se sobrescriben entre sí, de modo que cada uno tiene la suya. El HAL ocupa `zplc_nvs_partition` cuando el devicetree de la placa la define, y `storage_partition` en otro caso; el sistema de archivos de configuración monta `storage_partition`. La compilación se detiene cuando una placa que incluye el sistema de archivos no tiene `zplc_nvs_partition`, o cuando las dos se superponen.

Una configuración de certificado o de clave (`mqtt_ca_cert_path`, `mqtt_client_cert_path`, `mqtt_client_key_path`, `aws_claim_cert_path`, `aws_claim_key_path`) nombra un archivo del sistema de archivos o uno de los dos registros de credenciales, `persist://aws_cert_pem` y `persist://aws_key_pem`. `zplc config set` rechaza cualquier otro nombre `persist://`, un valor guardado que contenga uno no se aplica y nunca se lee: ninguna configuración puede entregar el programa ni una clave del enlace del dispositivo a la pila TLS.

| Placa                            | Registros del HAL                                                                        | Sistema de archivos de configuración                        | Ranura de la imagen                                          |
| -------------------------------- | ---------------------------------------------------------------------------------------- | ----------------------------------------------------------- | ------------------------------------------------------------ |
| Raspberry Pi Pico (RP2040)       | NVS, `storage_partition`, 128 KB en 0x1e0000 de la NOR QSPI de la placa                  | no incluido                                                 | `code_partition`, de 0x100 a 0x1e0000                        |
| Waveshare RP2040-Zero            | NVS, `storage_partition`, 128 KB en 0x1e0000 de la NOR QSPI de la placa                  | no incluido                                                 | `code_partition`, de 0x100 a 0x1e0000                        |
| ESP32-S3-DevKitC-1 (N8R8)        | NVS, `zplc_nvs_partition`, 192 KB en 0x400000 de la NOR SPI del módulo                   | `storage_partition`, 192 KB en 0x3b0000                     | de 0 a 0x101c00, el presupuesto de flash de la placa         |
| Arduino GIGA R1 (STM32H747 M7)   | NVS, `zplc_nvs_partition`, 7 MB en 0x700000 de la NOR QSPI externa                       | `storage_partition`, 1 MB en 0x600000 de la NOR QSPI        | `slot0_partition`, de 0x40000 a 0x100000 de la flash interna |
| Arduino Opta WiFi (STM32H747 M7) | NVS, `zplc_nvs_partition`, 7 MB en 0x700000 de la NOR QSPI externa                       | `storage_partition`, 1 MB en 0x600000 de la NOR QSPI        | `slot0_partition`, de 0x40000 a 0x100000 de la flash interna |
| STM32F746G Discovery             | NVS, `zplc_nvs_partition`, 15 MB en 0xa0000 de la NOR QSPI externa                       | `storage_partition`, 640 KB en 0 de la NOR QSPI             | de 0 a 1 MB, la flash interna                                |
| STM32 Nucleo-H743ZI              | ZMS, `zplc_nvs_partition`, 384 KB en 0x1a0000 de la flash interna (3 sectores de 128 KB) | `storage_partition`, 1152 KB en 0x80000 de la flash interna | `slot0_partition`, de 0 a 512 KB                             |

Las direcciones son las del devicetree de cada compilación. `tools/hil/check_storage_partitions.py` las lee del `zephyr.dts` y del `.config` que `run.sh size` conserva para cada placa, y falla cuando dos almacenes comparten o superponen una partición, cuando un almacén tiene menos de dos bloques de borrado o bloques que su backend no puede montar (NVS rechaza un sector de más de 64 KB), o cuando un almacén queda dentro de la ranura de la imagen, el rango de flash que el enlazador puede llenar con la imagen. Las dos placas RP2040 terminan su `code_partition` antes de los registros, de modo que el enlazador rechaza una imagen que crecería sobre ellos. El enlazador de la ESP32-S3 no acota la imagen, así que su ranura es el presupuesto de flash de la placa, que la verificación de tamaño de la misma ejecución hace cumplir. Las siete placas pasan, y `tools/hil/storage-partitions-open.json`, la lista de placas con una falla conocida, está vacía. Para las placas del curso, una prueba de la descripción de la placa también falla cuando dos almacenes comparten una partición. Nivel de evidencia: compilación para el destino. Cómo se comporta la flash de cada placa corresponde al banco del plan de hardware en el lazo, y no se midió ninguna placa.

:::note
Esto trata de una placa que ejecutaba una imagen anterior a la 2.0.0. De la 2.0.1 a la 2.1 ningún almacén cambia de lugar. Desde la 2.0.0 el sistema de archivos de configuración se monta en toda placa que lo incluye, y formatea `storage_partition` en el primer arranque después de esa actualización. En la GIGA R1, la Opta y la STM32F746G los registros del HAL conservan el área que tenían, de modo que la placa conserva su programa guardado, sus valores `RETAIN` y sus claves de configuración. Una ESP32-S3 con una imagen así guardaba sus registros en `storage_partition`, así que después de la actualización no se conservan su programa guardado, sus valores `RETAIN` ni sus claves de configuración: cargue el programa de nuevo y escriba de nuevo la configuración.
:::

## Límites

- **No medido:** los números de resistencia salen de la clase de hoja de datos de los componentes, y las disposiciones de partición de la GIGA, la Opta y la F746G se leen de la descripción de la placa, no de una placa.
- **No demostrado:** que un guardado sobreviva a un corte de energía en alguna placa. El formato del registro y el orden de las escrituras se prueban con fallas inyectadas en cada paso en el host y en `native_sim`, y nada más.
- **No medido:** cuánto tiempo detiene al procesador una escritura en flash. En componentes que ejecutan código desde la misma flash una escritura puede retener la captura de instrucciones durante un borrado. El guardado periódico corre en su propia cola de trabajo, pero que un ciclo se retrase depende del controlador de flash.
- **No demostrado en una placa:** que los dos almacenes de una placa conserven los datos del otro. Sus particiones están separadas en cada compilación, y en `native_sim` el sistema de archivos de configuración y los registros se escriben uno junto al otro y ambos se leen de vuelta (`hal_persist_keys`).
- **ZMS:** la Nucleo-H743ZI guarda sus registros en ZMS. En `native_sim`, `hal_persist_keys` corre sobre ZMS, y `persist_torn_write` corta la energía en medio de un registro: lo guardado se vuelve a leer y el guardado siguiente funciona. Ninguna placa lo ha ejecutado, y no se sabe qué deja un corte en un bloque de la flash real. Su perfil guarda la región `RETAIN` como máximo cada 600 s, porque su flash está especificada para 10.000 ciclos de borrado.
- Una recompilación del programa, incluso una que solo mueve código, cambia su identidad y descarta los valores retenidos.
- El modo de firmware de una sola tarea (planificador desactivado) no persiste `RETAIN`.
- No confíe en `RETAIN` para estado crítico de recuperación hasta que existan los registros de hardware del perfil exacto: un corte de energía en el momento equivocado pierde los valores desde el último guardado, [hasta unos dos intervalos de ellos](#cuánto-puede-perder-un-corte-de-energía).
