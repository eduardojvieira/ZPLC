---
title: "Nivel de tanque, fallas y reset en escalera: biestables y orden de los peldaños"
sidebar_label: "tank-level-fault-reset-ladder"
description: "La lección tank-level-fault-reset-ladder: nivel, tiempo, lenguajes y objetivos, generados de su paquete."
tags: [learn, generated]
displayed_sidebar: docsSidebar
---

# Nivel de tanque, fallas y reset en escalera: biestables y orden de los peldaños

{/* >>> GENERATED (tools/docs/generate_course_pages.ts): learn/lessons/tank-level-fault-reset-ladder. Do not edit. >>> */}

Esta lección se abre en la aplicación ZPLC, no en el navegador: [descargue ZPLC](/download), abra la aplicación y elija **Aprender**. Esta página dice de qué trata la lección.

Controle la bomba de un tanque con una autorretención, conserve una falla en la alarma después de que su causa desaparezca y bórrela solo con un Reset nuevo, en un programa que sigue el nivel de la planta.

## Datos

- Módulo: [6](../modules/module-6.md)
- Nivel: Intermedio
- Tiempo estimado: 30 minutos
- Lenguajes: LD
- Modalidades: Simulación
- Página de lectura: sí
- Planta: [`tank-v1`](../plants.md)
- Requisitos previos: [tank-level-fault-reset](./tank-level-fault-reset.md), [blinky-ladder-timer-feedback](./blinky-ladder-timer-feedback.md)

## Objetivos

- Mantenga la bomba encendida desde LevelLow hasta LevelHigh con una autorretención, con todas las condiciones de parada en serie.
- Mantenga la alarma encendida después de cualquiera de las dos fallas, y libérela solo con una nueva pulsación de Reset una vez que la falla haya desaparecido.

## Etapas

1. **Objetivo**
2. **Prediga**
3. **Edite**
4. **Ejecute**
5. **Observe**
6. **Reflexione**

## Qué cubre la evidencia

Aprobar significa que su programa se comportó correctamente en el simulador de esta computadora. No dice nada sobre una máquina real, sus tiempos ni su seguridad.

## En una placa

Los sensores de nivel y la falla de la bomba de este programa en escalera provienen de la planta del tanque, que existe solo en simulación, y el programa lee seis entradas cuando las placas del estudiante tienen cuatro. Complétela en Simulación, donde una falla no cuesta nada y se puede repetir.

{/* <<< END GENERATED: learn/lessons/tank-level-fault-reset-ladder <<< */}

Esta página se genera: para cambiarla, se cambia su fuente y se ejecuta `bun run docs:generate`.
