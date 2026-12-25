---
title: "Fusionar dos líneas en diagrama de escalera"
sidebar_label: "plant-merge-lines-ladder"
description: "La lección plant-merge-lines-ladder: nivel, tiempo, lenguajes y objetivos, generados de su paquete."
tags: [learn, generated]
displayed_sidebar: docsSidebar
---

# Fusionar dos líneas en diagrama de escalera

{/* >>> GENERATED (tools/docs/generate_course_pages.ts): learn/lessons/plant-merge-lines-ladder. Do not edit. >>> */}

Esta lección se abre en la aplicación ZPLC, no en el navegador: [descargue ZPLC](/download), abra la aplicación y elija **Aprender**. Esta página dice de qué trata la lección.

Arbitre con peldaños de enclavamiento dos alimentadores que comparten una salida: dé prioridad a la línea A, deje pasar una caja a la vez y bloquee entre sí los dos topes retráctiles.

## Datos

- Módulo: [14](../modules/module-14.md)
- Nivel: Avanzado
- Tiempo estimado: 45 minutos
- Lenguajes: LD
- Modalidades: Simulación
- Página de lectura: sí
- Planta: [Fusión de dos líneas](../../plant/scenes/merge-lines.md)
- Requisitos previos: [plant-counted-queue](./plant-counted-queue.md), [interlock-guard-permissive](./interlock-guard-permissive.md)

## Objetivos

- Arbitre dos solicitudes con una prioridad: la línea A gana cuando ambas esperan.
- Enclave dos salidas para que nunca estén activas juntas y libere la concesión solo cuando la caja haya despejado la fusión.

## Etapas

1. **Objetivo**
2. **Predecir**
3. **Editar**
4. **Ejecutar**
5. **Observar**
6. **Reflexionar**

## Qué cubre la evidencia

Aprobar significa que su programa se comportó correctamente en el simulador de esta computadora. No dice nada sobre una máquina real, sus tiempos ni su seguridad.

## En una placa

Los enclavamientos de concesión y las bobinas bloqueadas entre sí de esta lección arbitran cajas que dos alimentadores simulados entregan a una zona de fusión; una placa del estudiante no tiene alimentadores, topes retráctiles ni cajas que los contactos puedan arbitrar. Complétela en Simulación, donde la escena y sus cajas forman parte del escenario.

{/* <<< END GENERATED: learn/lessons/plant-merge-lines-ladder <<< */}

Esta página se genera: para cambiarla, se cambia su fuente y se ejecuta `bun run docs:generate`.
