---
title: "Cableado: Contadores en diagrama de bloques de función: contar piezas hasta completar un lote en Raspberry Pi Pico (RP2040)"
sidebar_label: "counter-batch-fbd"
description: "Cómo cablear la lección counter-batch-fbd en la Raspberry Pi Pico (RP2040), generado a partir de su archivo de cableado."
tags: [learn, hardware, generated]
displayed_sidebar: docsSidebar
---

# Cableado: Contadores en diagrama de bloques de función: contar piezas hasta completar un lote en Raspberry Pi Pico (RP2040)

{/* >>> GENERATED (tools/docs/generate_hardware_pages.ts): reference/learner-kits/rpi-pico-rp2040/counter-batch-fbd. Do not edit. >>> */}

El cableado de la lección [Contadores en diagrama de bloques de función: contar piezas hasta completar un lote](../../../learn/lessons/counter-batch-fbd.md) en la [Raspberry Pi Pico (RP2040)](../rpi-pico-rp2040.md). Haga el cableado con el cable USB desconectado.

## Límite de tensión

- Los pines de E/S de las dos placas del estudiante funcionan solo con lógica de 3.3 V.
- Nunca conecte 5 V (incluidos los pines 5V, VBUS y VSYS), una batería de más de 3.3 V ni nada que provenga de la red eléctrica a un pin GPIO, ADC o 3V3.
- Alimente los componentes solo desde el pin 3V3 de la placa y una las tierras (GND).
- Mantenga cada salida por debajo de 10 mA: un LED con una resistencia de 330 Ω consume unos 4 mA. En la Pico, mantenga el total de todos los pines por debajo de 50 mA.
- Cablee con el cable USB desconectado y revise el cableado dos veces antes de conectarlo.

## Diagrama

![Cableado de Contadores en diagrama de bloques de función: contar piezas hasta completar un lote en Raspberry Pi Pico (RP2040)](/img/wiring/rpi-pico-rp2040/counter-batch-fbd.es.svg)

## Tarjeta de cableado

1. Sensor de pieza: pulsador entre GP15 (pin 20 del conector, DI0) y GND (GND · pin 38); la placa lo lee con su resistencia de pull-up interna.
2. Reset: pulsador entre GP14 (pin 19 del conector, DI1) y GND (GND · pin 38); la placa lo lee con su resistencia de pull-up interna.
3. Lote completo: LED verde con una resistencia de 330 Ω en serie, desde GP0 (pin 1 del conector, DO0) hasta GND (GND · pin 38).

{/* <<< END GENERATED: reference/learner-kits/rpi-pico-rp2040/counter-batch-fbd <<< */}

Esta página se genera: para cambiarla, se cambia su fuente y se ejecuta `bun run docs:generate`.
