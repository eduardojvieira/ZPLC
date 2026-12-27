---
title: "El ciclo de escaneo: por qué importa el orden de los peldaños"
sidebar_label: "ld-scan-cycle"
description: "La lección ld-scan-cycle: nivel, tiempo, lenguajes y objetivos, generados de su paquete."
tags: [learn, generated]
displayed_sidebar: docsSidebar
---

# El ciclo de escaneo: por qué importa el orden de los peldaños

{/* >>> GENERATED (tools/docs/generate_course_pages.ts): learn/lessons/ld-scan-cycle. Do not edit. >>> */}

Esta lección se abre en la aplicación ZPLC, no en el navegador: [descargue ZPLC](/download), abra la aplicación y elija **Aprender**. Esta página dice de qué trata la lección.

Aprenda que un PLC lee sus entradas, resuelve los peldaños de arriba hacia abajo y luego escribe sus salidas, y corrija un programa cuya lámpara sigue al pulsador un ciclo demasiado tarde.

## Datos

- Módulo: [1](../modules/module-1.md)
- Nivel: Fundamentos
- Tiempo estimado: 15 minutos
- Lenguajes: LD
- Modalidades: Simulación
- Página de lectura: sí
- Planta: ninguna
- Requisitos previos: [ld-what-is-a-plc](./ld-what-is-a-plc.md)

## Objetivos

- Describa el ciclo de escaneo: leer las entradas, resolver los peldaños de arriba hacia abajo, escribir las salidas y repetir.
- Encuentre por qué una salida va un ciclo detrás de su entrada, corríjalo sin cambiar ningún contacto ni bobina, y vea en la traza registrada la diferencia de un ciclo.

## Etapas

1. **Objetivo**
2. **Prediga**
3. **Edite**
4. **Ejecute**
5. **Observe**
6. **Reflexione**

## Qué cubre la evidencia

Aprobar significa que su programa se comportó correctamente en el simulador de esta computadora. No dice nada sobre una máquina real, sus tiempos ni su seguridad, y no mide cuánto dura un ciclo en un controlador real.

## En una placa

El orden de los peldaños se califica ciclo por ciclo, y una placa no puede mostrar una diferencia de un ciclo sin instrumentos; la simulación registra cada ciclo. Complétela en Simulación, donde se registra cada ciclo y el resultado es el mismo cada vez.

{/* <<< END GENERATED: learn/lessons/ld-scan-cycle <<< */}

Esta página se genera: para cambiarla, se cambia su fuente y se ejecuta `bun run docs:generate`.
