---
title: "Componentes de la planta: manipuladores"
sidebar_label: "Manipuladores"
description: "Los ajustes, las señales y las acciones de falla de cada componente de esta familia: manipulador de dos ejes y pórtico de tres ejes."
tags: [reference, generated]
toc_max_heading_level: 2
---

# Componentes de la planta: manipuladores

{/* >>> GENERATED (tools/docs/plant-parts-reference.ts): plant/parts/manipulators. Do not edit. >>> */}

El nombre de una señal en una planta es el nombre dado al componente, un punto y la señal que figura aquí.

## Manipulador de dos ejes

`pick-place`

Un manipulador de dos ejes con pinza de vacío o de mordazas (ajuste gripper). X corre a lo largo del componente, Y es vertical. Su posición es el punto del piso bajo la ventosa en la posición 0 de los ejes; la cara inferior de la ventosa queda a la altura del componente más la posición Y. Variante digital: órdenes que mueven mientras se mantienen (xPlus, xMinus, yPlus, yMinus) y sensores de límite (xAtMin, xAtMax, yAtMin, yAtMax); con ambos sentidos a la vez no se mueve. Variante numérica: consignas (xSet, ySet) y posiciones (xPos, yPos) en metros, limitadas a la carrera. Ambas variantes tienen grip (vacío activo o mordazas cerradas) y gripped. Un agarre sobre una pieza en movimiento falla, y una pieza por encima de maxLoadKg nunca se sujeta. Fallas: stuckX, stuckY, gripFail, dropLoad, grippedStuckOn, grippedStuckOff. Hechos: picked, placed y drops por pieza (picked\:Nombre, placed\:Nombre, drops\:Nombre) y las posiciones de los ejes (axis\:Nombre\:x, axis\:Nombre\:y) en metros, redondeadas a 0,001.

### Ajustes

| Ajuste | Tipo | Rango o valores | Valor por defecto | Unidad |
| --- | --- | --- | --- | --- |
| `variant` | lista | `digital`, `numeric` | `digital` |   |
| `gripper` | lista | `vacuum`, `clamp` | `vacuum` |   |
| `strokeXM` | número | 0.4 a 3 | `1.2` | m |
| `strokeYM` | número | 0.2 a 1.2 | `0.5` | m |
| `speedMps` | número | 0.1 a 2 | `0.8` | m/s |
| `accelMps2` | número | 0.5 a 10 | `3` | m/s2 |
| `maxLoadKg` | número | 1 a 25 | `5` | kg |

### Señales

| Señal | Dirección | Tipo | Unidad | Rango |
| --- | --- | --- | --- | --- |
| `xPlus` | orden | BOOL |   |   |
| `xMinus` | orden | BOOL |   |   |
| `yPlus` | orden | BOOL |   |   |
| `yMinus` | orden | BOOL |   |   |
| `xAtMin` | sensor | BOOL |   |   |
| `xAtMax` | sensor | BOOL |   |   |
| `yAtMin` | sensor | BOOL |   |   |
| `yAtMax` | sensor | BOOL |   |   |
| `grip` | orden | BOOL |   |   |
| `gripped` | sensor | BOOL |   |   |

### Acciones de falla

`stuckX`, `stuckY`, `gripFail`, `dropLoad`, `grippedStuckOn`, `grippedStuckOff`

### Variantes

| Ajuste | Valor | Señales |
| --- | --- | --- |
| `variant` | `numeric` | xSet REAL, ySet REAL, xPos REAL, yPos REAL, grip BOOL, gripped BOOL |

### Ecuaciones

Por eje y por paso de la planta dt = 0,005 s: la velocidad se acerca a la velocidad objetivo en como máximo accel * dt y luego p = p + v * dt, limitada a 0..carrera (v = 0 en un tope). Con orden mantenida, la velocidad objetivo es el sentido por speed. Con consigna, el eje frena cuando la distancia restante es como máximo v * v / (2 * accel) y se ajusta a la consigna a menos de 0,5 mm. Un eje atascado no se mueve.

## Pórtico de tres ejes

`gantry`

Un manipulador de tres ejes con pinza de vacío o de mordazas (ajuste gripper). X corre a lo largo del componente, Y es vertical y Z corre a través de ella. Su posición es el punto del piso bajo la ventosa en la posición 0 de los ejes; la cara inferior de la ventosa queda a la altura del componente más la posición Y. Variante digital: órdenes que mueven mientras se mantienen (xPlus, xMinus, yPlus, yMinus) y sensores de límite (xAtMin, xAtMax, yAtMin, yAtMax); con ambos sentidos a la vez no se mueve. Variante numérica: consignas (xSet, ySet) y posiciones (xPos, yPos) en metros, limitadas a la carrera. Ambas variantes tienen grip (vacío activo o mordazas cerradas) y gripped. Un agarre sobre una pieza en movimiento falla, y una pieza por encima de maxLoadKg nunca se sujeta. Fallas: stuckX, stuckY, stuckZ, gripFail, dropLoad, grippedStuckOn, grippedStuckOff. Hechos: picked, placed y drops por pieza (picked\:Nombre, placed\:Nombre, drops\:Nombre) y las posiciones de los ejes (axis\:Nombre\:x, axis\:Nombre\:y, axis\:Nombre\:z) en metros, redondeadas a 0,001.

### Ajustes

| Ajuste | Tipo | Rango o valores | Valor por defecto | Unidad |
| --- | --- | --- | --- | --- |
| `variant` | lista | `digital`, `numeric` | `digital` |   |
| `gripper` | lista | `vacuum`, `clamp` | `vacuum` |   |
| `strokeXM` | número | 0.4 a 3 | `1.2` | m |
| `strokeYM` | número | 0.2 a 1.2 | `0.5` | m |
| `strokeZM` | número | 0.4 a 3 | `1` | m |
| `speedMps` | número | 0.1 a 2 | `0.8` | m/s |
| `accelMps2` | número | 0.5 a 10 | `3` | m/s2 |
| `maxLoadKg` | número | 1 a 25 | `5` | kg |

### Señales

| Señal | Dirección | Tipo | Unidad | Rango |
| --- | --- | --- | --- | --- |
| `xPlus` | orden | BOOL |   |   |
| `xMinus` | orden | BOOL |   |   |
| `yPlus` | orden | BOOL |   |   |
| `yMinus` | orden | BOOL |   |   |
| `zPlus` | orden | BOOL |   |   |
| `zMinus` | orden | BOOL |   |   |
| `xAtMin` | sensor | BOOL |   |   |
| `xAtMax` | sensor | BOOL |   |   |
| `yAtMin` | sensor | BOOL |   |   |
| `yAtMax` | sensor | BOOL |   |   |
| `zAtMin` | sensor | BOOL |   |   |
| `zAtMax` | sensor | BOOL |   |   |
| `grip` | orden | BOOL |   |   |
| `gripped` | sensor | BOOL |   |   |

### Acciones de falla

`stuckX`, `stuckY`, `stuckZ`, `gripFail`, `dropLoad`, `grippedStuckOn`, `grippedStuckOff`

### Variantes

| Ajuste | Valor | Señales |
| --- | --- | --- |
| `variant` | `numeric` | xSet REAL, ySet REAL, zSet REAL, xPos REAL, yPos REAL, zPos REAL, grip BOOL, gripped BOOL |

### Ecuaciones

Por eje y por paso de la planta dt = 0,005 s: la velocidad se acerca a la velocidad objetivo en como máximo accel * dt y luego p = p + v * dt, limitada a 0..carrera (v = 0 en un tope). Con orden mantenida, la velocidad objetivo es el sentido por speed. Con consigna, el eje frena cuando la distancia restante es como máximo v * v / (2 * accel) y se ajusta a la consigna a menos de 0,5 mm. Un eje atascado no se mueve.

{/* <<< END GENERATED: plant/parts/manipulators <<< */}

Esta página se genera: para cambiarla, se cambia su fuente y se ejecuta `bun run docs:generate`.
