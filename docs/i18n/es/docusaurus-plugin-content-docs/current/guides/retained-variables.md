---
slug: /guides/retained-variables
id: retained-variables
title: Conservar valores entre reinicios
sidebar_label: Variables retentivas
description: 'Declare variables que conservan su valor cuando el programa se detiene o el runtime se reinicia, y vea qué se guarda, cuándo y qué lo descarta.'
tags: [how-to, retain, persistence]
---

# Conservar valores entre reinicios

Una variable retentiva conserva su valor cuando el programa se detiene y cuando el runtime vuelve a iniciar con el mismo programa. Úsela para un contador o un valor de consigna que no debe volver a su valor declarado tras un reinicio.

:::warning Estado de esta página
Verificada en el host, en el simulador y con comprobaciones en tiempo de compilación. En una placa, ningún corte de energía se ha puesto a prueba. No confíe en los valores retentivos para el estado crítico de una recuperación hasta que exista el registro de hardware de su placa exacta ([Persistencia y memoria retentiva](../runtime/persistence.md#límites)).
:::

## 1. Declarar la variable

Declárela en un bloque `VAR RETAIN`, o en `VAR_GLOBAL RETAIN` para una global:

```st runnable expect="Count=3" scans=3 scan_ms=10
PROGRAM Counter
VAR RETAIN
    Count : INT;
END_VAR

Count := Count + 1;
END_PROGRAM
```

El compilador ubica la variable en la región retentiva de la memoria de proceso (4 KB por defecto). El valor inicial declarado se aplica solo cuando la región no tiene un estado guardado. La comprobación de la documentación ejecuta este programa desde un estado limpio: tras tres ciclos `Count` vale 3.

## 2. Verla conservar su valor en el simulador

El runtime nativo del simulador guarda la región y la restaura cuando usted carga de nuevo el mismo programa.

1. Compile el proyecto y ejecútelo en el simulador, como en [Blink sin hardware](../tutorials/blink-without-hardware.md).
2. Pulse **Detener**. La región se almacena con los valores del último ciclo completo.
3. Pulse **Ejecutar** de nuevo, o cierre y reabra ZPLC y ejecute el mismo programa. El contador continúa desde el valor que tenía.

ZPLC guarda el almacén en la carpeta `native-simulation` de su carpeta de datos de usuario: `~/.config/ZPLC` en Linux, `~/Library/Application Support/ZPLC` en macOS y `%APPDATA%\ZPLC` en Windows. Un `zplc_runtime` que usted inicie por su cuenta usa la carpeta que indique `ZPLC_PERSIST_ROOT`, o la carpeta `.zplc` de su directorio personal. Mientras el programa se ejecuta, la región se almacena como máximo una vez por intervalo (30 segundos por defecto) y solo cuando cambió. La variable de entorno `ZPLC_RETAIN_SAVE_INTERVAL_MS` del proceso que inicia el runtime fija el intervalo. `0` desactiva los guardados periódicos, y una detención y un apagado siguen almacenando.

## 3. Qué descarta los valores

| Evento                                                                                    | Valores retentivos                                                              |
| ----------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| **Detener** (Mayús+F5) y **Ejecutar** de nuevo, con el mismo programa                     | Se restauran                                                                    |
| ZPLC o la placa arranca de nuevo, con el mismo programa                                   | Se restauran, como estaban la última vez que se almacenó la región              |
| Un cambio que altera el programa compilado, aunque solo mueva código                      | Se descartan: el programa tiene otra identidad                                  |
| Una recompilación que da el mismo programa: sin cambios, o solo en comentarios o nombres  | Se restauran, por su lugar en la memoria y no por su nombre                     |
| **Restablecer** (F8) en la simulación                                                     | Se descartan: es un arranque en frío, y vuelven a sus valores iniciales         |
| **Restablecer** (F8) en una placa, o `zplc reset` en [su consola](../operations/shell.md) | Se conservan: el runtime las almacena cuando detiene el programa y las restaura |
| Se carga otro programa                                                                    | Se descartan: el registro almacenado pertenece al otro programa                 |
| Una falla                                                                                 | La detención de un runtime con falla no almacena nada                           |

:::warning Dos variables retentivas que intercambian sus nombres también intercambian sus valores
El programa compilado contiene direcciones, no nombres. Si usted intercambia los nombres de dos variables retentivas en todos los lugares donde aparecen, en las declaraciones y en el código, el programa compilado es el mismo, y cada variable empieza con el valor que tenía la otra. El `reason` es `restored`, así que nada le avisa. Para evitarlo, agregue una sentencia al programa en el mismo cambio: así es otro programa, y las dos variables empiezan con sus valores iniciales. Si necesita los valores anteriores, anótelos antes de cargar. Por la misma razón, una variable a la que usted le cambia el nombre conserva su valor.
:::

El estado del runtime dice cuál de estos casos ocurrió, con un `reason` como `restored`, `none`, `identity_mismatch` o `layout_mismatch`. Léalo en el campo `retain` del estado de la sesión, o con `zplc sched status` en una placa.

:::warning Una placa con el firmware de 2.0.0 o 2.0.1 puede conservar los valores de otro programa
Ese firmware no advierte un programa cambiado cuyo código tiene el mismo tamaño que el anterior, por ejemplo cuando solo cambió una constante. Restaura los valores viejos en el programa nuevo, y el `reason` es `restored`.

- Para corregirlo, grabe el firmware de una versión posterior ([Grabar el firmware](./flash-firmware.md)) y cargue el programa de nuevo. El primer arranque con el firmware nuevo descarta los valores retentivos una vez, con el `reason` `identity_mismatch`, porque el registro viejo no dice qué programa lo escribió. Anote los valores que necesite antes de grabar.
- Ese firmware sí advierte un programa compilado con una versión posterior: un programa cambiado del mismo tamaño descarta los valores, con el `reason` `identity_mismatch`. El primer programa que compile con la versión posterior y cargue los descarta una vez, aunque no haya cambiado nada.
- El firmware nuevo y la primera compilación con la versión posterior descartan los valores cada uno por su cuenta. Si el programa se ejecuta entre los dos, sea cual sea el primero, usted los pierde dos veces: la segunda vez pierde los valores almacenados desde la primera. Para perderlos una sola vez, grabe el firmware y cargue la compilación nueva antes de arrancar el programa.
- Con un programa compilado con 2.0.0 o 2.0.1, mire el `reason` después de cargar un programa cambiado y antes de arrancarlo. Si es `restored`, agregue una sentencia al programa, para que su código tenga otro tamaño, y cárguelo de nuevo. Mire otra vez el `reason`: es `identity_mismatch`, salvo que el tamaño nuevo sea el del otro registro de la placa, y entonces sigue siendo `restored`. En ese caso, cambie el tamaño una vez más.
- **Restablecer** no ayuda: en una placa conserva los valores, y ningún comando de la placa los borra. La placa guarda dos registros, de modo que volver a una compilación de un tamaño anterior puede traer de vuelta los valores de ese tamaño.
- En una placa que vuelve de un firmware posterior a 2.0.0 o 2.0.1, el resultado depende de cuántas veces almacenó la región el firmware posterior. Si la almacenó una vez o ninguna, todavía queda un registro de antes de la actualización: la placa restaura esos valores viejos, con el `reason` `restored`. Si la almacenó dos veces o más, los dos registros son nuevos y los valores empiezan en cero, con el `reason` `identity_mismatch`. Mire el `reason` antes de arrancar el programa.

La simulación de ZPLC 2.0.0 y 2.0.1 hace lo mismo, y allí **Restablecer** (F8) descarta los valores.
:::

## 4. En una placa

El perfil de cada placa distribuida fija `CONFIG_ZPLC_RETAIN_PERSIST=y`, así que la región retentiva vuelve tras un ciclo de energía. Una compilación sin la opción inicializa la región en cada arranque.

```ini
# firmware/app/boards/<board>.conf (establecida en cada placa distribuida)
CONFIG_ZPLC_RETAIN_PERSIST=y
```

La ruta de escritura se probó en `native_sim`, y ninguna placa se ha medido. Una escritura en flash puede detener la captura de instrucciones en un componente que ejecuta código desde la misma flash, y los borrados por día están acotados por el presupuesto de flash de la placa. Un programa en ejecución almacena la región como máximo una vez por `CONFIG_ZPLC_RETAIN_SAVE_INTERVAL_S` (3600 s por defecto; cada placa distribuida fija el suyo, de 60 a 600 s; 0 almacena solo al detener), y la compilación falla si el intervalo desgastaría la flash. [Persistencia y memoria retentiva](../runtime/persistence.md#presupuesto-de-desgaste-de-flash-por-placa) tiene el presupuesto de desgaste de cada placa.

La Nucleo-H743ZI guarda sus registros en ZMS, que solo `native_sim` ha ejecutado. Si el almacenamiento falla en una placa, la región se inicializa en cada arranque y el estado dice `io_error`.

## Qué está verificado y qué no

| Parte                                                                        | Verificado                                  | Nivel               |
| ---------------------------------------------------------------------------- | ------------------------------------------- | ------------------- |
| El formato del registro, las ranuras alternas, la restauración y los motivos | Pruebas con fallas inyectadas en cada paso  | Host y `native_sim` |
| Los valores sobreviven a una detención y un arranque del runtime nativo      | Prueba de la sesión nativa                  | Host                |
| **Restablecer** descarta los valores en la simulación                        | Una ejecución del runtime nativo, a mano    | Host                |
| **Restablecer** conserva los valores en una placa                            | Leído en el código del firmware, sin probar | Ninguno             |
| Un corte de energía en una placa                                             | Sin probar                                  | Ninguno             |
| Cuánto retrasa una escritura en flash a un ciclo                             | Sin medir                                   | Ninguno             |

## Vea también

- [Persistencia y memoria retentiva](../runtime/persistence.md): el registro, los motivos y el presupuesto de desgaste.
- [Seguridad y limitaciones](../safety-and-limitations.md).
