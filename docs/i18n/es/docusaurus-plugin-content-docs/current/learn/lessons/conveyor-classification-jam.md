---
title: "Cinta de clasificación y atasco seguro"
sidebar_label: "conveyor-classification-jam"
description: "La lección conveyor-classification-jam: nivel, tiempo, lenguajes y objetivos, generados de su paquete."
tags: [learn, generated]
displayed_sidebar: docsSidebar
---

# Cinta de clasificación y atasco seguro

{/* >>> GENERATED (tools/docs/generate_course_pages.ts): learn/lessons/conveyor-classification-jam. Do not edit. >>> */}

Esta lección se abre en la aplicación ZPLC, no en el navegador: [descargue ZPLC](/download), abra la aplicación y elija **Aprender**. Esta página dice de qué trata la lección.

Recorra la clasificación de piezas y el bloqueo seguro por atasco del ejemplo Conveyor 01.

## Datos

- Módulo: [8](../modules/module-8.md)
- Nivel: Avanzado
- Tiempo estimado: 25 minutos
- Lenguajes: ST
- Modalidades: Simulación
- Página de lectura: sí
- Planta: [`conveyor-v1`](../plants.md)
- Requisitos previos: [motor-plant-feedback](./motor-plant-feedback.md), [tank-level-fault-reset](./tank-level-fault-reset.md)

## Objetivos

- Detenga la cinta y encienda FaultLamp mientras la planta informa JamDetected.
- Evite que Reset libere la falla mientras el atasco siga presente.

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

Las piezas y el atasco provienen de la planta simulada del transportador, y la lección lee siete entradas cuando las placas del estudiante tienen cuatro. Complétela en Simulación, donde el transportador y el atasco forman parte del escenario.

{/* <<< END GENERATED: learn/lessons/conveyor-classification-jam <<< */}

Esta página se genera: para cambiarla, se cambia su fuente y se ejecuta `bun run docs:generate`.
