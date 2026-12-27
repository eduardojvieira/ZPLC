---
title: "Contar hacia arriba y hacia abajo con CTUD en escalera"
sidebar_label: "counter-down-up-down-ladder"
description: "La lección counter-down-up-down-ladder: nivel, tiempo, lenguajes y objetivos, generados de su paquete."
tags: [learn, generated]
displayed_sidebar: docsSidebar
---

# Contar hacia arriba y hacia abajo con CTUD en escalera

{/* >>> GENERATED (tools/docs/generate_course_pages.ts): learn/lessons/counter-down-up-down-ladder. Do not edit. >>> */}

Esta lección se abre en la aplicación ZPLC, no en el navegador: [descargue ZPLC](/download), abra la aplicación y elija **Aprender**. Esta página dice de qué trata la lección.

Muestre Full y Empty de un estacionamiento de tres plazas a partir de las señales de sus sensores de entrada y de salida, y ponga la cuenta a cero con un pulsador.

## Datos

- Módulo: [3](../modules/module-3.md)
- Nivel: Fundamentos
- Tiempo estimado: 20 minutos
- Lenguajes: LD
- Modalidades: Simulación
- Página de lectura: sí
- Planta: ninguna
- Requisitos previos: [counter-down-up-down](./counter-down-up-down.md), [edge-counter-pulses-ladder](./edge-counter-pulses-ladder.md)

## Objetivos

- Cuente los autos que entran y los autos que salen con un solo contador que cuenta hacia arriba y hacia abajo, de modo que una señal que dura varios ciclos de escaneo cuente una vez.
- Muestre cuándo la cuenta está en su tope y cuándo está en cero, y mantenga correcta la cuenta cuando un sensor da una señal sin que pueda contarse ningún auto.

## Etapas

1. **Objetivo**
2. **Prediga**
3. **Edite**
4. **Ejecute**
5. **Observe**
6. **Reflexione**

## Qué cubre la evidencia

Aprobar significa que su programa se comportó correctamente en el simulador de esta computadora. No dice nada sobre una máquina real, sus tiempos ni su seguridad, y no muestra cómo se comporta un sensor real con dos autos muy juntos.

## En una placa

La lección dibuja peldaños que cuentan los autos en la entrada y la salida de un estacionamiento y encienden dos lámparas; una placa del estudiante no tiene estacionamiento, y el escenario aporta los sensores y el pulsador. Complétela en Simulación, donde los sensores y el pulsador forman parte del escenario.

{/* <<< END GENERATED: learn/lessons/counter-down-up-down-ladder <<< */}

Esta página se genera: para cambiarla, se cambia su fuente y se ejecuta `bun run docs:generate`.
