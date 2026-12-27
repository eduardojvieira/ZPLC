---
title: "Fallas, parada y reinicio en un diagrama"
sidebar_label: "fault-stop-reset-sfc"
description: "La lección fault-stop-reset-sfc: nivel, tiempo, lenguajes y objetivos, generados de su paquete."
tags: [learn, generated]
displayed_sidebar: docsSidebar
---

# Fallas, parada y reinicio en un diagrama

{/* >>> GENERATED (tools/docs/generate_course_pages.ts): learn/lessons/fault-stop-reset-sfc. Do not edit. >>> */}

Esta lección se abre en la aplicación ZPLC, no en el navegador: [descargue ZPLC](/download), abra la aplicación y elija **Aprender**. Esta página dice de qué trata la lección.

Detenga un ciclo de alimentación y prensa en cuanto aparece una falla, mantenga la alarma en ON hasta que la falla haya desaparecido y alguien la reinicie, y entonces permita un nuevo ciclo.

## Datos

- Módulo: [6](../modules/module-6.md)
- Nivel: Intermedio
- Tiempo estimado: 25 minutos
- Lenguajes: SFC
- Modalidades: Simulación
- Página de lectura: sí
- Planta: ninguna
- Requisitos previos: [sfc-fill-mix-sequence](./sfc-fill-mix-sequence.md), [tank-level-fault-reset](./tank-level-fault-reset.md)

## Objetivos

- Diga cómo se detiene un diagrama desde cada paso de trabajo cuando aparece una falla, y por qué las transiciones de falla van por delante de las temporizadas.
- Devuelva el diagrama a su paso inicial con un Reset que no pueda ocultar una falla que sigue presente.

## Etapas

1. **Objetivo**
2. **Prediga**
3. **Edite**
4. **Ejecute**
5. **Observe**
6. **Reflexione**

## Qué cubre la evidencia

Aprobar significa que su programa se comportó correctamente en el simulador de esta computadora. No dice nada sobre una máquina real, sus tiempos ni su seguridad, y no demuestra una parada segura, una función de seguridad ni el comportamiento de una prensa.

## En una placa

La celda de prensa lee un botón de inicio, un sensor de falla y un botón de reinicio y maneja un alimentador, una prensa y una lámpara de alarma; su parada y su reinicio se califican en el simulador nativo, y esta lección no incluye cableado para las placas del estudiante. Complétela en Simulación, que da el mismo resultado cada vez y no necesita placa.

{/* <<< END GENERATED: learn/lessons/fault-stop-reset-sfc <<< */}

Esta página se genera: para cambiarla, se cambia su fuente y se ejecuta `bun run docs:generate`.
