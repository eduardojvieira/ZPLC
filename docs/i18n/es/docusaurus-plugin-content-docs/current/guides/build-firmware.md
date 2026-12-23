---
slug: /guides/build-firmware
id: build-firmware
title: Compilar el firmware desde el código fuente
sidebar_label: Compilar el firmware
description: 'Compile la imagen del runtime de ZPLC para una placa con el script del repositorio, compruebe su presupuesto de tamaño y sepa qué demuestra una compilación terminada.'
tags: [how-to, hardware, firmware]
---

# Compilar el firmware desde el código fuente

Siga esta página para producir la imagen del runtime de una placa. Compilar es un paso aparte de [grabar](./flash-firmware.md), cargar y ejecutar. Usted inicia cada uno: el asistente de ZPLC y el servidor MCP nunca graban, cargan, fuerzan, arrancan ni detienen un dispositivo.

:::note Nivel de evidencia: compilación para el destino
La integración continua compila cada placa del manifiesto con `west build -p always` y comprueba su presupuesto de flash y RAM con `fwtest.py size`, el verificador que llama `run.sh size`. Esta página se escribió sin ejecutar una compilación de Zephyr en la máquina de quien la redactó, así que los pasos se leyeron de los scripts y no de una ejecución en una máquina limpia.
:::

## 1. Cree el espacio de trabajo una vez

Cuente con unos 15 GB libres y acceso a la red la primera vez: el espacio de trabajo ocupa unos 6,6 GB, el SDK de Zephyr unos 7 GB instalado completo y las salidas de compilación el resto. El script no instala el SDK, así que instale antes usted el SDK de Zephyr 1.0.1. En Linux sobre x86-64, descargue su archivo (unos 2,1 GB) y compruébelo:

```bash
cd ~
wget https://github.com/zephyrproject-rtos/sdk-ng/releases/download/v1.0.1/zephyr-sdk-1.0.1_linux-x86_64_gnu.tar.xz
wget -O - https://github.com/zephyrproject-rtos/sdk-ng/releases/download/v1.0.1/sha256.sum | sha256sum --check --ignore-missing
```

Cuando la comprobación imprima `OK` para el archivo (o `La suma coincide`, en un sistema en español), extráigalo en su directorio personal e instale sus herramientas de host:

```bash
tar xf zephyr-sdk-1.0.1_linux-x86_64_gnu.tar.xz
rm zephyr-sdk-1.0.1_linux-x86_64_gnu.tar.xz
zephyr-sdk-1.0.1/setup.sh -h
```

Son los pasos de [la documentación de Zephyr](https://docs.zephyrproject.org/4.4.0/develop/toolchains/zephyr_sdk.html#zephyr-sdk-installation), cuyo `setup.sh`, sin `-h`, pregunta qué instalar: las cadenas de herramientas ya vienen en este archivo. Sin el SDK, el script de ZPLC se detiene e imprime una línea `west sdk install`, que solo funciona cuando usted ya tiene `west` y un espacio de trabajo de Zephyr. Los scripts buscan el SDK en `~/zephyr-sdk-1.0.1`, o en la carpeta que indique `ZEPHYR_SDK_INSTALL_DIR`.

Después ejecute el script desde la raíz de su copia del repositorio. Crea o verifica el espacio de trabajo de Zephyr fuera del repositorio, en `~/zplc-zephyr-ws`. Defina `ZPLC_FW_WS` para usar otra carpeta.

```bash
tools/firmware-test/setup.sh
```

Los requisitos y la salida del script están en [Pruebas de firmware](../development/firmware-testing.md#preparación-única).

## 2. Compile una placa

Indique el `board_id` del manifiesto ([Placas](../reference/boards.md)):

```bash
tools/firmware-test/run.sh size rpi-pico-rp2040
tools/firmware-test/run.sh size esp32-s3-devkitc
```

El script ejecuta `west build` para esa placa y compara el uso de flash y RAM con el presupuesto registrado. Las imágenes quedan en `$ZPLC_FW_WS/out/size/<placa>/zephyr/`: `zephyr.uf2` para las dos placas RP2040, `zephyr.bin` para las demás y `zephyr.elf`, para un depurador, en todas. Para el ESP32-S3 el script también descarga los blobs de HAL que publica Espressif.

Los trabajos de integración continua y la canalización de publicación no llaman al script. Ejecutan `west build` directamente desde la raíz del espacio de trabajo, donde su copia del repositorio es la carpeta `zplc`, desde cero y sin superposición. Para hacer lo mismo, cargue antes el entorno. La imagen queda entonces en `build/zephyr/` del espacio de trabajo:

```bash
. tools/firmware-test/env.sh
cd "$ZPLC_FW_WS"
west blobs fetch hal_espressif   # una vez, para el ESP32-S3
west build -p always -b rpi_pico/rp2040 zplc/firmware/app
```

## 3. Siguiente paso

[Grabe el firmware](./flash-firmware.md) y siga [Su primera placa](../tutorials/first-board.md).

## Qué está verificado y qué no

| Parte                                                      | Verificado                                       | Nivel                       |
| ---------------------------------------------------------- | ------------------------------------------------ | --------------------------- |
| El firmware de cada placa compila y cabe en su presupuesto | Integración continua, con los comandos de arriba | Compilación para el destino |
| Los pasos de esta página en una máquina limpia             | No ejecutados                                    | Ninguno                     |
| Que la imagen se ejecute en la placa                       | No probado                                       | Ninguno                     |
