---
title: "Enclavamientos y permisivos en diagrama de bloques de función: una protección que detiene el motor"
sidebar_label: "interlock-guard-permissive-fbd"
description: "La lección interlock-guard-permissive-fbd: nivel, tiempo, lenguajes y objetivos, generados de su paquete."
tags: [learn, generated]
displayed_sidebar: docsSidebar
---

# Enclavamientos y permisivos en diagrama de bloques de función: una protección que detiene el motor

{/* >>> GENERATED (tools/docs/generate_course_pages.ts): learn/lessons/interlock-guard-permissive-fbd. Do not edit. >>> */}

Esta lección se abre en la aplicación ZPLC, no en el navegador: [descargue ZPLC](/download), abra la aplicación y elija **Aprender**. Esta página dice de qué trata la lección.

Haga que un motor funcione solo mientras su protección esté cerrada, de modo que una protección abierta lo detenga y Start no pueda volver a ponerlo en marcha, y compruébelo con la planta del motor y su realimentación de velocidad.

## Datos

- Módulo: [6](../modules/module-6.md)
- Nivel: Intermedio
- Tiempo estimado: 25 minutos
- Lenguajes: FBD
- Modalidades: Simulación
- Página de lectura: sí
- Planta: [`motor-v1`](../plants.md)
- Requisitos previos: [interlock-guard-permissive](./interlock-guard-permissive.md), [boolean-logic-two-hand-guard-fbd](./boolean-logic-two-hand-guard-fbd.md)

## Objetivos

- Distinga un permisivo, una condición que debe ser TRUE para que la salida esté en ON, de una orden.
- Haga que una protección abierta suelte un motor en marcha e impida que Start lo arranque mientras la protección siga abierta.

## Etapas

1. **Objetivo**
2. **Prediga**
3. **Edite**
4. **Ejecute**
5. **Observe**
6. **Reflexione**

## Qué cubre la evidencia

Aprobar significa que su programa se comportó correctamente en el simulador de esta computadora. No dice nada sobre una máquina real, sus tiempos ni su seguridad, y no demuestra una función de seguridad, el cableado de la protección ni el tiempo de parada.

## En una placa

La realimentación de marcha de este diagrama de bloques de función proviene de la planta simulada del motor; una placa del estudiante no tiene un motor que la dé. Complétela en Simulación, que proporciona el motor y su realimentación de marcha al diagrama de bloques de función.

{/* <<< END GENERATED: learn/lessons/interlock-guard-permissive-fbd <<< */}

Esta página se genera: para cambiarla, se cambia su fuente y se ejecuta `bun run docs:generate`.
