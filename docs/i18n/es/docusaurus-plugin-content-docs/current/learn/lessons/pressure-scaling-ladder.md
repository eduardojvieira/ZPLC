---
title: "Escalado de un transmisor de presión en escalera: un compresor entre dos límites"
sidebar_label: "pressure-scaling-ladder"
description: "La lección pressure-scaling-ladder: nivel, tiempo, lenguajes y objetivos, generados de su paquete."
tags: [learn, generated]
displayed_sidebar: docsSidebar
---

# Escalado de un transmisor de presión en escalera: un compresor entre dos límites

{/* >>> GENERATED (tools/docs/generate_course_pages.ts): learn/lessons/pressure-scaling-ladder. Do not edit. >>> */}

Esta lección se abre en la aplicación ZPLC, no en el navegador: [descargue ZPLC](/download), abra la aplicación y elija **Aprender**. Esta página dice de qué trata la lección.

Dibuje cada peldaño de un tanque de aire a partir de sus declaraciones: escale un transmisor de presión de 4 a 20 mA a décimas de bar, haga funcionar el compresor entre 6,0 y 8,0 bar y encienda una lámpara por debajo de 3,5 bar.

## Datos

- Módulo: [4](../modules/module-4.md)
- Nivel: Intermedio
- Tiempo estimado: 30 minutos
- Lenguajes: LD
- Modalidades: Simulación
- Página de lectura: sí
- Planta: ninguna
- Requisitos previos: [ld-analog-scaling](./ld-analog-scaling.md)

## Objetivos

- Escale las cuentas de un transmisor con cero vivo a unidades de ingeniería: reste el cero, multiplique por el rango del resultado y después divida por el rango de las cuentas.
- Actúe sobre el valor escalado con dos límites, de modo que una máquina arranque en un valor y se detenga en otro en lugar de arrancar y detenerse en cada ciclo de escaneo.

## Etapas

1. **Objetivo**
2. **Prediga**
3. **Edite**
4. **Ejecute**
5. **Observe**
6. **Reflexione**

## Qué cubre la evidencia

Aprobar significa que su programa se comportó correctamente en el simulador de esta computadora. No dice nada sobre una máquina real, sus tiempos ni su seguridad. El escenario solo fija entradas BOOL, así que dos peldaños de su programa reemplazan al transmisor y al tanque: la lección no muestra cuán preciso, ruidoso o bien calibrado es un transmisor real, ni cómo se cablea.

## En una placa

La lección reemplaza el transmisor de presión y el tanque de aire con peldaños del programa, y no incluye cableado para las placas del estudiante. Complétela en Simulación, que da el mismo resultado cada vez y no necesita placa.

{/* <<< END GENERATED: learn/lessons/pressure-scaling-ladder <<< */}

Esta página se genera: para cambiarla, se cambia su fuente y se ejecuta `bun run docs:generate`.
