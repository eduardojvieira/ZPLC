---
title: "Llenar y vaciar con temporizadores en diagrama de escalera"
sidebar_label: "plant-timed-tank-ladder"
description: "La lección plant-timed-tank-ladder: nivel, tiempo, lenguajes y objetivos, generados de su paquete."
tags: [learn, generated]
displayed_sidebar: docsSidebar
---

# Llenar y vaciar con temporizadores en diagrama de escalera

{/* >>> GENERATED (tools/docs/generate_course_pages.ts): learn/lessons/plant-timed-tank-ladder. Do not edit. >>> */}

Esta lección se abre en la aplicación ZPLC, no en el navegador: [descargue ZPLC](/download), abra la aplicación y elija **Aprender**. Esta página dice de qué trata la lección.

Ejecute un ciclo de llenado, retención y vaciado de un tanque con temporizadores TON en peldaños, un arranque de panel y un paro de emergencia.

## Datos

- Módulo: [13](../modules/module-13.md)
- Nivel: Avanzado
- Tiempo estimado: 30 minutos
- Lenguajes: LD
- Modalidades: Simulación
- Página de lectura: sí
- Planta: [Tanque temporizado](../../plant/scenes/timed-tank.md)
- Requisitos previos: [timers-on-delay-off-delay](./timers-on-delay-off-delay.md)

## Objetivos

- Mida un paso de un proceso con un temporizador de retardo a la conexión (TON), con un temporizador para cada paso.
- Use un temporizador como límite de seguridad en un paso que normalmente termina con un sensor, y deje que el paro de emergencia aborte el ciclo.

## Etapas

1. **Objetivo**
2. **Prediga**
3. **Edite**
4. **Ejecute**
5. **Observe**
6. **Reflexione**

## Qué cubre la evidencia

La calificación ejecuta el tanque simulado en el simulador de esta computadora. No dice nada sobre un tanque, una válvula o un sensor reales, sus tiempos ni su seguridad.

## En una placa

El tanque, las válvulas y el paro de emergencia que leen y gobiernan los contactos y bobinas de este ciclo temporizado son simulados; una placa del estudiante no tiene un tanque que llenar, así que los tres temporizadores TON no medirían nada. Complétela en Simulación, donde el tanque, sus válvulas y el paro de emergencia forman parte del escenario.

{/* <<< END GENERATED: learn/lessons/plant-timed-tank-ladder <<< */}

Esta página se genera: para cambiarla, se cambia su fuente y se ejecuta `bun run docs:generate`.
