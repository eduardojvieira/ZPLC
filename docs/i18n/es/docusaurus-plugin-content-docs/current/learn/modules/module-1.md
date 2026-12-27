---
title: "Módulo 1: Cómo piensa un PLC: el ciclo de escaneo y un primer parpadeo"
sidebar_label: "Módulo 1"
description: "Las lecciones del módulo 1 del curso, generadas de los paquetes de lecciones."
tags: [learn, generated]
displayed_sidebar: docsSidebar
---

# Módulo 1: Cómo piensa un PLC: el ciclo de escaneo y un primer parpadeo

{/* >>> GENERATED (tools/docs/generate_course_pages.ts): learn/modules/module-1. Do not edit. >>> */}

Un PLC repite un ciclo: leer las entradas, ejecutar el programa y escribir las salidas. Sin el ciclo de escaneo no se entienden la autorretención, los flancos ni los temporizadores, por eso va primero, y enseguida sigue un primer parpadeo en diagrama de escalera y en texto estructurado.

- Nivel: Fundamentos
- Modalidades: Simulación, Hardware
- Requiere el módulo: [0](./module-0.md)

## Lecciones

| Lección | Id | Lenguajes | minutos |
| --- | --- | --- | --- |
| [Qué es un PLC: su primer peldaño](../lessons/ld-what-is-a-plc.md) | `ld-what-is-a-plc` | LD | 15 |
| [El ciclo de escaneo: por qué importa el orden de los peldaños](../lessons/ld-scan-cycle.md) | `ld-scan-cycle` | LD | 15 |
| [Ciclo de escaneo y memoria de un ciclo](../lessons/scan-cycle-one-scan-memory.md) | `scan-cycle-one-scan-memory` | ST | 10 |
| [Elegir uno de tres estados con IF, ELSIF y ELSE](../lessons/st-if-then-else.md) | `st-if-then-else` | ST | 12 |
| [Oscilador TON y realimentación de salida](../lessons/blinky-ladder-timer-feedback.md) | `blinky-ladder-timer-feedback` | LD | 20 |
| [Escriba un parpadeador en texto estructurado](../lessons/blink-structured-text.md) | `blink-structured-text` | ST | 15 |

{/* <<< END GENERATED: learn/modules/module-1 <<< */}

Esta página se genera: para cambiarla, se cambia su fuente y se ejecuta `bun run docs:generate`.
