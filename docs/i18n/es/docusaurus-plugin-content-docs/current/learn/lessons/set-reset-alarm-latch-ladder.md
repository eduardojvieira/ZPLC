---
title: "Retener una alarma en escalera: bobinas SET y RESET, y el orden de los peldaños"
sidebar_label: "set-reset-alarm-latch-ladder"
description: "La lección set-reset-alarm-latch-ladder: nivel, tiempo, lenguajes y objetivos, generados de su paquete."
tags: [learn, generated]
displayed_sidebar: docsSidebar
---

# Retener una alarma en escalera: bobinas SET y RESET, y el orden de los peldaños

{/* >>> GENERATED (tools/docs/generate_course_pages.ts): learn/lessons/set-reset-alarm-latch-ladder. Do not edit. >>> */}

Esta lección se abre en la aplicación ZPLC, no en el navegador: [descargue ZPLC](/download), abra la aplicación y elija **Aprender**. Esta página dice de qué trata la lección.

Mantenga una falla en memoria con bobinas SET y RESET, y compruebe que en escalera el peldaño que va al final decide cuál gana.

## Datos

- Módulo: [2](../modules/module-2.md)
- Nivel: Fundamentos
- Tiempo estimado: 20 minutos
- Lenguajes: LD
- Modalidades: Simulación, Hardware
- Página de lectura: sí
- Planta: ninguna
- Requisitos previos: [set-reset-alarm-latch](./set-reset-alarm-latch.md), [blinky-ladder-timer-feedback](./blinky-ladder-timer-feedback.md)

## Objetivos

- Mantenga una alarma después de que la falla desaparezca con una bobina SET y bórrela solo con una bobina RESET.
- Dé a dos salidas prioridades opuestas entre set y reset, y compruebe el ciclo en que los dos llegan juntos.

## Etapas

1. **Objetivo**
2. **Prediga**
3. **Edite**
4. **Ejecute**
5. **Observe**
6. **Reflexione**

## Qué cubre la evidencia

Aprobar significa que su programa se comportó correctamente en el simulador de esta computadora. No dice nada sobre una máquina real, sus tiempos ni su seguridad, y no muestra cómo una planta real debe manejar y reconocer sus alarmas.

## Cableado

- [Raspberry Pi Pico (RP2040)](../../reference/learner-kits/rpi-pico-rp2040/set-reset-alarm-latch-ladder.md)
- [ESP32-S3-DevKitC-1 (N8R8)](../../reference/learner-kits/esp32-s3-devkitc/set-reset-alarm-latch-ladder.md)

{/* <<< END GENERATED: learn/lessons/set-reset-alarm-latch-ladder <<< */}

Esta página se genera: para cambiarla, se cambia su fuente y se ejecuta `bun run docs:generate`.
