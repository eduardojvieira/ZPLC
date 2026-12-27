---
title: "Lista de instrucciones: una protección que detiene el motor"
sidebar_label: "interlock-guard-permissive-il"
description: "La lección interlock-guard-permissive-il: nivel, tiempo, lenguajes y objetivos, generados de su paquete."
tags: [learn, generated]
displayed_sidebar: docsSidebar
---

# Lista de instrucciones: una protección que detiene el motor

{/* >>> GENERATED (tools/docs/generate_course_pages.ts): learn/lessons/interlock-guard-permissive-il. Do not edit. >>> */}

Esta lección se abre en la aplicación ZPLC, no en el navegador: [descargue ZPLC](/download), abra la aplicación y elija **Aprender**. Esta página dice de qué trata la lección.

Agregue un permisivo al arranque y la parada de un motor en lista de instrucciones para que el motor funcione solo mientras una protección está cerrada, y compruébelo con la planta del motor y su realimentación de velocidad.

## Datos

- Módulo: [6](../modules/module-6.md)
- Nivel: Intermedio
- Tiempo estimado: 20 minutos
- Lenguajes: IL
- Modalidades: Simulación
- Página de lectura: sí
- Planta: [`motor-v1`](../plants.md)
- Requisitos previos: [interlock-guard-permissive](./interlock-guard-permissive.md), [boolean-logic-two-hand-guard-il](./boolean-logic-two-hand-guard-il.md)

## Objetivos

- Distinga un permisivo, una condición que debe ser verdadera para que la salida esté en ON, de una orden, y escríbalo en lista de instrucciones.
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

El enclavamiento del motor en lista de instrucciones lee la realimentación de marcha de la planta simulada del motor; una placa del estudiante no tiene un motor que la dé. Complétela en Simulación, que proporciona el motor y su realimentación de marcha.

{/* <<< END GENERATED: learn/lessons/interlock-guard-permissive-il <<< */}

Esta página se genera: para cambiarla, se cambia su fuente y se ejecuta `bun run docs:generate`.
