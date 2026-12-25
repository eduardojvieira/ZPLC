---
title: "Proyecto final: una estación de empaque, de la descripción al programa probado"
sidebar_label: "capstone-packing-station"
description: "La lección capstone-packing-station: nivel, tiempo, lenguajes y objetivos, generados de su paquete."
tags: [learn, generated]
displayed_sidebar: docsSidebar
---

# Proyecto final: una estación de empaque, de la descripción al programa probado

{/* >>> GENERATED (tools/docs/generate_course_pages.ts): learn/lessons/capstone-packing-station. Do not edit. >>> */}

Esta lección se abre en la aplicación ZPLC, no en el navegador: [descargue ZPLC](/download), abra la aplicación y elija **Aprender**. Esta página dice de qué trata la lección.

Convierta la descripción escrita de una pequeña estación de empaque en un programa en texto estructurado: una cinta que sigue encendida y se detiene por cada motivo que da la descripción, un lote de tres piezas y una falla por un sensor bloqueado, y demuestre que funciona con un escenario que también comprueba lo que no debe ocurrir.

## Datos

- Módulo: [11](../modules/module-11.md)
- Nivel: Avanzado
- Tiempo estimado: 60 minutos
- Lenguajes: ST
- Modalidades: Simulación
- Página de lectura: sí
- Planta: ninguna
- Requisitos previos: [temporal-assertions-jam-fault](./temporal-assertions-jam-fault.md)

## Objetivos

- Convierta cinco requisitos escritos en un solo programa en texto estructurado: una cinta que sigue encendida y se detiene por cada motivo que da la descripción, un lote de tres piezas y una falla por un sensor bloqueado.
- Lea un escenario que comprueba tanto lo que debe ocurrir como lo que no debe ocurrir, y use sus aserciones fallidas para encontrar el requisito que pasó por alto.

## Etapas

1. **Objetivo**
2. **Prediga**
3. **Edite**
4. **Ejecute**
5. **Observe**
6. **Reflexione**

## Qué cubre la evidencia

Aprobar significa que su programa se comportó correctamente en el simulador de esta computadora. No dice nada sobre una máquina real, sus tiempos ni su seguridad, y no demuestra requisitos de una línea de empaque, el comportamiento de funciones de seguridad, tiempos de sensores ni el comportamiento de una máquina real.

## En una placa

La estación lee cinco entradas digitales (Start, Stop, EStop, Part y Reset), y las placas del estudiante tienen cuatro. Complétela en Simulación: su calificación es la misma cada vez y no necesita placa.

{/* <<< END GENERATED: learn/lessons/capstone-packing-station <<< */}

Esta página se genera: para cambiarla, se cambia su fuente y se ejecuta `bun run docs:generate`.
