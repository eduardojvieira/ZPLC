---
title: "Temporizadores: una luz con retardo a la desconexión y un filtro con retardo a la conexión"
sidebar_label: "timers-on-delay-off-delay"
description: "La lección timers-on-delay-off-delay: nivel, tiempo, lenguajes y objetivos, generados de su paquete."
tags: [learn, generated]
displayed_sidebar: docsSidebar
---

# Temporizadores: una luz con retardo a la desconexión y un filtro con retardo a la conexión

{/* >>> GENERATED (tools/docs/generate_course_pages.ts): learn/lessons/timers-on-delay-off-delay. Do not edit. >>> */}

Esta lección se abre en la aplicación ZPLC, no en el navegador: [descargue ZPLC](/download), abra la aplicación y elija **Aprender**. Esta página dice de qué trata la lección.

Use un temporizador TOF para mantener una luz encendida después de soltar un pulsador, y un TON para ignorar un pulso de sensor demasiado corto.

## Datos

- Módulo: [3](../modules/module-3.md)
- Nivel: Fundamentos
- Tiempo estimado: 15 minutos
- Lenguajes: ST
- Modalidades: Simulación, Hardware
- Página de lectura: sí
- Planta: ninguna
- Requisitos previos: [motor-start-stop-safe](./motor-start-stop-safe.md)

## Objetivos

- Mantenga una salida encendida durante un tiempo fijo después de que su entrada caiga, con una instancia de temporizador que se llama en cada ciclo.
- Ignore una entrada que permanezca en ON menos de un tiempo fijo, y diga cuál de los dos retardos corresponde al inicio de una señal y cuál a su final.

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

- [Raspberry Pi Pico (RP2040)](../../reference/learner-kits/rpi-pico-rp2040/timers-on-delay-off-delay.md)
- [ESP32-S3-DevKitC-1 (N8R8)](../../reference/learner-kits/esp32-s3-devkitc/timers-on-delay-off-delay.md)

{/* <<< END GENERATED: learn/lessons/timers-on-delay-off-delay <<< */}

Esta página se genera: para cambiarla, se cambia su fuente y se ejecuta `bun run docs:generate`.
