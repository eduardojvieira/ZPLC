---
title: "Componentes de la planta: proceso"
sidebar_label: "Proceso"
description: "Los ajustes, las señales y las acciones de falla de cada componente de esta familia: tanque."
tags: [reference, generated]
toc_max_heading_level: 2
---

# Componentes de la planta: proceso

{/* >>> GENERATED (tools/docs/plant-parts-reference.ts): plant/parts/process. Do not edit. >>> */}

El nombre de una señal en una planta es el nombre dado al componente, un punto y la señal que figura aquí.

## Tanque

`tank`

Un tanque que se llena por una válvula de entrada y se vacía por gravedad por una válvula de salida. La variante digital tiene válvulas todo o nada (fill, drain) y dos interruptores de nivel (levelLow, levelHigh); la variante numérica tiene válvulas proporcionales (fill, drain, 0 a 100 %) e instrumentos (level en m, flowIn y flowOut en L/s). Hechos: level, volume, spilledL, highs, inBand. Fallas: inletStuck, outletStuck, levelStuck, leak. Es un modelo numérico, no una simulación de fluidos; las ecuaciones se listan a continuación.

### Ajustes

| Ajuste | Tipo | Rango o valores | Valor por defecto | Unidad |
| --- | --- | --- | --- | --- |
| `variant` | lista | `digital`, `numeric` | `numeric` |   |
| `widthM` | número | 0.2 a 2 | `0.4` | m |
| `depthM` | número | 0.2 a 2 | `0.25` | m |
| `heightM` | número | 0.3 a 2 | `1` | m |
| `initialFraction` | número | 0 a 1 | `0` |   |
| `inletMaxLps` | número | 1 a 50 | `20` | L/s |
| `outletCoef` | número | 1 a 50 | `12` | L/s per square root of m |
| `valveTauS` | número | 0 a 5 | `0.5` | s |
| `highFraction` | número | 0.5 a 1 | `0.8` |   |
| `lowFraction` | número | 0 a 0.5 | `0.2` |   |
| `bandLow` | número | 0 a 1 | `0` |   |
| `bandHigh` | número | 0 a 1 | `1` |   |
| `leakLps` | número | 0 a 10 | `1` | L/s |

### Señales

| Señal | Dirección | Tipo | Unidad | Rango |
| --- | --- | --- | --- | --- |
| `fill` | orden | REAL | % | 0 a 100 |
| `drain` | orden | REAL | % | 0 a 100 |
| `level` | sensor | REAL | m | 0 a 1 |
| `flowIn` | sensor | REAL | L/s | 0 a 20 |
| `flowOut` | sensor | REAL | L/s | 0 a 12 |

### Acciones de falla

`inletStuck`, `outletStuck`, `levelStuck`, `leak`

### Variantes

| Ajuste | Valor | Señales |
| --- | --- | --- |
| `variant` | `digital` | fill BOOL, drain BOOL, levelLow BOOL, levelHigh BOOL |

### Ecuaciones

Estado: nivel h (m), aperturas de válvula uIn y uOut (0 a 1), volumen derramado (L). Área A = widthM * depthM (m2); paso dt = 0,005 s. En cada paso, en orden: (1) objetivo de la válvula: en digital TRUE es 1 y FALSE es 0, en numérico es clamp(valor, 0, 100) / 100; una válvula atascada conserva su apertura. (2) Retardo de primer orden de la válvula: u = objetivo si valveTauS &lt;= dt, si no u = u + (objetivo - u) * dt / valveTauS. (3) Caudales en L/s: qIn = inletMaxLps * uIn; descarga por gravedad (Torricelli) qOut = outletCoef * uOut * raíz(h); con la falla de fuga sale además una constante leakLps. (4) Nivel: h = h + (qIn - qOut - qLeak) * dt / (1000 * A), nunca por debajo de 0. (5) Desborde: si h > heightM entonces derramado = derramado + (h - heightM) * 1000 * A y h = heightM. La raíz cuadrada es una iteración de Newton solo con + - * / (40 iteraciones, semilla (1 + h) / 2), de modo que una ejecución se repite bit a bit. Con apertura total un tanque se vacía en un tiempo finito 2 * raíz(h0) * 1000 * A / outletCoef.

{/* <<< END GENERATED: plant/parts/process <<< */}

Esta página se genera: para cambiarla, se cambia su fuente y se ejecuta `bun run docs:generate`.
