---
title: "Lista de instrucciones: llamar a un temporizador de retardo a la desconexión y a la conexión"
sidebar_label: "timers-on-delay-off-delay-il"
description: "La lección timers-on-delay-off-delay-il: nivel, tiempo, lenguajes y objetivos, generados de su paquete."
tags: [learn, generated]
displayed_sidebar: docsSidebar
---

# Lista de instrucciones: llamar a un temporizador de retardo a la desconexión y a la conexión

{/* >>> GENERATED (tools/docs/generate_course_pages.ts): learn/lessons/timers-on-delay-off-delay-il. Do not edit. >>> */}

Esta lección se abre en la aplicación ZPLC, no en el navegador: [descargue ZPLC](/download), abra la aplicación y elija **Aprender**. Esta página dice de qué trata la lección.

Llame a un temporizador TOF con CAL para mantener una luz encendida después de soltar un pulsador, y a un temporizador TON para ignorar un pulso de sensor demasiado corto, y lea la salida de cada temporizador después de su llamada.

## Datos

- Módulo: [3](../modules/module-3.md)
- Nivel: Fundamentos
- Tiempo estimado: 15 minutos
- Lenguajes: IL
- Modalidades: Simulación, Hardware
- Página de lectura: sí
- Planta: ninguna
- Requisitos previos: [timers-on-delay-off-delay](./timers-on-delay-off-delay.md), [boolean-logic-two-hand-guard-il](./boolean-logic-two-hand-guard-il.md)

## Objetivos

- Llame a una instancia de temporizador con CAL en cada ciclo, pasándole su entrada y su valor preestablecido, y lea su salida después de la llamada.
- Mantenga una salida en ON durante un tiempo fijo después de que su entrada cae, e ignore una entrada que está en ON menos de un tiempo fijo.

## Etapas

1. **Objetivo**
2. **Prediga**
3. **Edite**
4. **Ejecute**
5. **Observe**
6. **Reflexione**

## Qué cubre la evidencia

Aprobar significa que su programa se comportó correctamente en el simulador de esta computadora. No dice nada sobre una máquina real, sus tiempos ni su seguridad, y no muestra cómo rebota un pulsador real ni con qué rapidez responde un sensor real.

## Cableado

- [Raspberry Pi Pico (RP2040)](../../reference/learner-kits/rpi-pico-rp2040/timers-on-delay-off-delay-il.md)
- [ESP32-S3-DevKitC-1 (N8R8)](../../reference/learner-kits/esp32-s3-devkitc/timers-on-delay-off-delay-il.md)

{/* <<< END GENERATED: learn/lessons/timers-on-delay-off-delay-il <<< */}

Esta página se genera: para cambiarla, se cambia su fuente y se ejecuta `bun run docs:generate`.
