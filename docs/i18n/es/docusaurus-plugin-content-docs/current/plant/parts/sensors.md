---
title: "Componentes de la planta: sensores"
sidebar_label: "Sensores"
description: "Los ajustes, las señales y las acciones de falla de cada componente de esta familia: sensor óptico difuso, sensor óptico retrorreflectivo, sensor inductivo, sensor capacitivo, sensor de color, cortina de luz, báscula, sensor de visión y final de carrera."
tags: [reference, generated]
toc_max_heading_level: 2
---

# Componentes de la planta: sensores

{/* >>> GENERATED (tools/docs/plant-parts-reference.ts): plant/parts/sensors. Do not edit. >>> */}

El nombre de una señal en una planta es el nombre dado al componente, un punto y la señal que figura aquí.

## Sensor óptico difuso

`sensor-diffuse`

Detecta cualquier pieza que entre en su haz. El haz parte de la posición del componente, corre a lo largo de +x durante rangeM y está heightM por encima. Señal: detect. Fallas: stuckOn, stuckOff.

### Ajustes

| Ajuste | Tipo | Rango o valores | Valor por defecto | Unidad |
| --- | --- | --- | --- | --- |
| `rangeM` | número | 0.05 a 2 | `0.5` | m |
| `heightM` | número | 0 a 2 | `0.1` | m |

### Señales

| Señal | Dirección | Tipo | Unidad | Rango |
| --- | --- | --- | --- | --- |
| `detect` | sensor | BOOL |   |   |

### Acciones de falla

`stuckOn`, `stuckOff`

## Sensor óptico retrorreflectivo

`sensor-retro`

Un haz hasta un reflector a rangeM de distancia; detecta una pieza que corte el haz. Señal: detect. Fallas: stuckOn, stuckOff.

### Ajustes

| Ajuste | Tipo | Rango o valores | Valor por defecto | Unidad |
| --- | --- | --- | --- | --- |
| `rangeM` | número | 0.05 a 2 | `1.5` | m |
| `heightM` | número | 0 a 2 | `0.1` | m |

### Señales

| Señal | Dirección | Tipo | Unidad | Rango |
| --- | --- | --- | --- | --- |
| `detect` | sensor | BOOL |   |   |

### Acciones de falla

`stuckOn`, `stuckOff`

## Sensor inductivo

`sensor-inductive`

Detecta solo piezas metálicas; las piezas de plástico, las cajas y las tarimas pasan sin ser vistas; el piso y las cintas nunca cuentan. La zona de detección empieza a heightM sobre la posición del componente y corre a lo largo de +x durante rangeM; la vista 3D la dibuja como una línea. Señal: detect. Fallas: stuckOn, stuckOff.

### Ajustes

| Ajuste | Tipo | Rango o valores | Valor por defecto | Unidad |
| --- | --- | --- | --- | --- |
| `rangeM` | número | 0.02 a 0.3 | `0.1` | m |
| `heightM` | número | 0 a 2 | `0.1` | m |

### Señales

| Señal | Dirección | Tipo | Unidad | Rango |
| --- | --- | --- | --- | --- |
| `detect` | sensor | BOOL |   |   |

### Acciones de falla

`stuckOn`, `stuckOff`

## Sensor capacitivo

`sensor-capacitive`

Detecta cualquier pieza o tarima, sea metálica o no; el piso y las cintas nunca cuentan. La zona de detección empieza a heightM sobre la posición del componente y corre a lo largo de +x durante rangeM; la vista 3D la dibuja como una línea. Señal: detect. Fallas: stuckOn, stuckOff.

### Ajustes

| Ajuste | Tipo | Rango o valores | Valor por defecto | Unidad |
| --- | --- | --- | --- | --- |
| `rangeM` | número | 0.02 a 0.5 | `0.15` | m |
| `heightM` | número | 0 a 2 | `0.1` | m |

### Señales

| Señal | Dirección | Tipo | Unidad | Rango |
| --- | --- | --- | --- | --- |
| `detect` | sensor | BOOL |   |   |

### Acciones de falla

`stuckOn`, `stuckOff`

## Sensor de color

`sensor-colour`

Sensor de color con aprendizaje: detect es TRUE con cualquier pieza en su haz y match es TRUE cuando esa pieza tiene el color de target (rojo o azul); una pieza sin color nunca coincide. El haz corre a lo largo de +x durante rangeM a heightM. Señales: detect, match. Fallas: stuckOn, stuckOff, wrongColour (invierte match).

### Ajustes

| Ajuste | Tipo | Rango o valores | Valor por defecto | Unidad |
| --- | --- | --- | --- | --- |
| `rangeM` | número | 0.05 a 1 | `0.3` | m |
| `heightM` | número | 0 a 2 | `0.1` | m |
| `target` | lista | `red`, `blue` | `red` |   |

### Señales

| Señal | Dirección | Tipo | Unidad | Rango |
| --- | --- | --- | --- | --- |
| `detect` | sensor | BOOL |   |   |
| `match` | sensor | BOOL |   |   |

### Acciones de falla

`stuckOn`, `stuckOff`, `wrongColour`

## Cortina de luz

`light-array`

Una fila de haces a través de la línea, uno cada pitchM, el primero a medio paso por encima del componente. Señales: height (REAL, m, 0 a beams * pitchM) es el borde superior de la pieza más alta que corta un haz, en pasos de pitchM (0,20, 0,30 y 0,40 para las tres cajas con el 0,05 m por defecto; una tapa sobre una base lee la parte superior de la tapa), 0 cuando ningún haz está cortado; detect (BOOL) es TRUE mientras algún haz esté cortado. Hecho: count (flancos ascendentes de detect). Fallas: readingStuck mantiene la lectura, readingOffset suma un paso.

### Ajustes

| Ajuste | Tipo | Rango o valores | Valor por defecto | Unidad |
| --- | --- | --- | --- | --- |
| `beams` | número | 4 a 32 | `12` |   |
| `pitchM` | número | 0.025 a 0.1 | `0.05` | m |
| `spanM` | número | 0.4 a 1.2 | `0.8` | m |

### Señales

| Señal | Dirección | Tipo | Unidad | Rango |
| --- | --- | --- | --- | --- |
| `height` | sensor | REAL | m | 0 a 0.6 |
| `detect` | sensor | BOOL |   |   |

### Acciones de falla

`readingStuck`, `readingOffset`

## Báscula

`scale`

Una báscula estática: suma las masas de las piezas y tarimas cuyo centro está dentro de su volumen de pesaje (lengthM a lo largo del componente, widthM a lo ancho, heightM hacia arriba). Señales: weight (REAL, kg, 0 a rangeKg) es esa suma, redondeada a 0,01 kg, solo mientras es estable y, si no, 0 (una carga mayor lee rangeKg); stable (BOOL) es TRUE cuando al menos una pieza lleva settleMs en reposo (como máximo 0,05 m/s). No lee la fuerza de contacto. Fallas: readingStuck mantiene el peso, readingOffset suma 2 kg.

### Ajustes

| Ajuste | Tipo | Rango o valores | Valor por defecto | Unidad |
| --- | --- | --- | --- | --- |
| `rangeKg` | número | 5 a 200 | `20` | kg |
| `lengthM` | número | 0.3 a 1.5 | `0.6` | m |
| `widthM` | número | 0.3 a 1.2 | `0.6` | m |
| `heightM` | número | 0.2 a 1 | `0.5` | m |
| `settleMs` | número | 0 a 2000 | `300` | ms |

### Señales

| Señal | Dirección | Tipo | Unidad | Rango |
| --- | --- | --- | --- | --- |
| `weight` | sensor | REAL | kg | 0 a 20 |
| `stable` | sensor | BOOL |   |   |

### Acciones de falla

`readingStuck`, `readingOffset`

## Sensor de visión

`vision-sensor`

Lee la identidad de la pieza a la vista como un código, no como una imagen. El campo es un cuadrado de fieldM por fieldM centrado en el componente, desde su posición hacia arriba heightM. Señales: code (INT, 0 a 9) es el código de la pieza cuyo centro está más cerca del centro del campo, 0 cuando el campo está vacío o la pieza no tiene código; detect (BOOL) es TRUE mientras haya una pieza en el campo. Fallas: blind lee 0, misread lee otro código.

### Ajustes

| Ajuste | Tipo | Rango o valores | Valor por defecto | Unidad |
| --- | --- | --- | --- | --- |
| `fieldM` | número | 0.2 a 1 | `0.5` | m |
| `heightM` | número | 0.2 a 1 | `0.5` | m |

### Señales

| Señal | Dirección | Tipo | Unidad | Rango |
| --- | --- | --- | --- | --- |
| `code` | sensor | INT | code | 0 a 9 |
| `detect` | sensor | BOOL |   |   |

### Acciones de falla

`blind`, `misread`

## Final de carrera

`limit-switch`

Una palanca mecánica en la parte delantera del interruptor. La palanca es una caja de reachM de largo a lo largo de +x, 0,1 m de ancho y heightM de alto, que parte de la posición del componente. contact es TRUE mientras el centro de una pieza o tarima está dentro, y el hecho count\:Nombre cuenta cada vez que pasa a TRUE. La palanca no detiene la pieza. Señal: contact. Fallas: stuckOn, stuckOff.

### Ajustes

| Ajuste | Tipo | Rango o valores | Valor por defecto | Unidad |
| --- | --- | --- | --- | --- |
| `reachM` | número | 0.02 a 0.2 | `0.05` | m |
| `heightM` | número | 0 a 2 | `0.1` | m |

### Señales

| Señal | Dirección | Tipo | Unidad | Rango |
| --- | --- | --- | --- | --- |
| `contact` | sensor | BOOL |   |   |

### Acciones de falla

`stuckOn`, `stuckOff`

{/* <<< END GENERATED: plant/parts/sensors <<< */}

Esta página se genera: para cambiarla, se cambia su fuente y se ejecuta `bun run docs:generate`.
