---
title: "Nivel de tanque, fallas y reset"
sidebar_label: "tank-level-fault-reset"
description: "La lección tank-level-fault-reset: nivel, tiempo, lenguajes y objetivos, generados de su paquete."
tags: [learn, generated]
displayed_sidebar: docsSidebar
---

# Nivel de tanque, fallas y reset

{/* >>> GENERATED (tools/docs/generate_course_pages.ts): learn/lessons/tank-level-fault-reset. Do not edit. >>> */}

Esta lección se abre en la aplicación ZPLC, no en el navegador: [descargue ZPLC](/download), abra la aplicación y elija **Aprender**. Esta página dice de qué trata la lección.

Recorra el control de nivel y las memorias de falla y de reset del ejemplo Tank Level.

## Datos

- Módulo: [6](../modules/module-6.md)
- Nivel: Intermedio
- Tiempo estimado: 25 minutos
- Lenguajes: ST
- Modalidades: Simulación
- Página de lectura: sí
- Planta: [`tank-v1`](../plants.md)
- Requisitos previos: [motor-plant-feedback](./motor-plant-feedback.md)

## Objetivos

- Mantenga la bomba funcionando desde LevelLow hasta LevelHigh, aunque LevelLow pasa a FALSE en cuanto sube el nivel.
- Mantenga Alarm en ON después de que PumpFault o EStop se hayan ido, y libérela solo con un Reset pulsado después de que la entrada de falla se haya normalizado.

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

La dinámica del nivel de la planta del tanque y sus fallas existen solo en simulación, y la lección lee seis entradas cuando las placas del estudiante tienen cuatro. Complétela en Simulación, donde una falla no cuesta nada y se puede repetir.

{/* <<< END GENERATED: learn/lessons/tank-level-fault-reset <<< */}

Esta página se genera: para cambiarla, se cambia su fuente y se ejecuta `bun run docs:generate`.
