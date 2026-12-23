---
title: "Piezas de la planta: transportadores"
sidebar_label: "Transportadores"
description: "Los ajustes, las señales y las acciones de falla de cada pieza de esta familia: cinta transportadora, transportador de rodillos, transportador curvo, transferencia de cadenas, mesa giratoria y elevador."
tags: [reference, generated]
toc_max_heading_level: 2
---

# Piezas de la planta: transportadores

{/* >>> GENERATED (tools/docs/plant-parts-reference.ts): plant/parts/conveyors. Do not edit. >>> */}

El nombre de una señal en una planta es el nombre dado a la pieza, un punto y la señal que figura aquí.

## Cinta transportadora

`belt`

Una cinta transportadora. Su posición es el centro de la superficie superior; corre a lo largo de +x. Señales: run, runReverse.

### Ajustes

| Ajuste | Tipo | Rango o valores | Valor por defecto | Unidad |
| --- | --- | --- | --- | --- |
| `length` | number | 0.5 a 8 | `2` | m |
| `width` | number | 0.4 a 0.8 | `0.6` | m |
| `speedMps` | number | 0.1 a 1 | `0.5` | m/s |
| `accelMps2` | number | 0.1 a 5 | `1` | m/s2 |
| `allowReverse` | boolean |   | `false` |   |

### Señales

| Señal | Dirección | Tipo | Unidad | Rango |
| --- | --- | --- | --- | --- |
| `run` | command | BOOL |   |   |

### Acciones de falla

`stall`, `jam`

## Transportador de rodillos

`roller`

Un transportador de rodillos. Mueve las piezas como una cinta; los rodillos son decoración. Señales: run, runReverse.

### Ajustes

| Ajuste | Tipo | Rango o valores | Valor por defecto | Unidad |
| --- | --- | --- | --- | --- |
| `length` | number | 0.5 a 8 | `2` | m |
| `width` | number | 0.4 a 0.8 | `0.6` | m |
| `speedMps` | number | 0.1 a 1 | `0.5` | m/s |
| `accelMps2` | number | 0.1 a 5 | `1` | m/s2 |
| `allowReverse` | boolean |   | `false` |   |

### Señales

| Señal | Dirección | Tipo | Unidad | Rango |
| --- | --- | --- | --- | --- |
| `run` | command | BOOL |   |   |

### Acciones de falla

`stall`, `jam`

## Transportador curvo

`curved`

Un transportador de cuarto de vuelta con el radio de línea central indicado. Las piezas viajan a la velocidad del catálogo por la línea central.

### Ajustes

| Ajuste | Tipo | Rango o valores | Valor por defecto | Unidad |
| --- | --- | --- | --- | --- |
| `radius` | number | 0.5 a 3 | `1` | m |
| `hand` | enum | `right`, `left` | `right` |   |
| `width` | number | 0.4 a 0.8 | `0.6` | m |
| `speedMps` | number | 0.1 a 1 | `0.5` | m/s |
| `accelMps2` | number | 0.1 a 5 | `1` | m/s2 |
| `allowReverse` | boolean |   | `false` |   |

### Señales

| Señal | Dirección | Tipo | Unidad | Rango |
| --- | --- | --- | --- | --- |
| `run` | command | BOOL |   |   |

### Acciones de falla

`stall`, `jam`

## Transferencia de cadenas

`chain-transfer`

Un módulo dentro de una línea de cintas. Su posición es el centro de la superficie superior cuando está bajado. Bajado, mueve las piezas a lo largo de +x como una cinta (run, y runReverse si se permite el sentido inverso). Con lift en TRUE sube liftM en liftTravelMs (0,4 s por defecto); subido, mueve las piezas de lado: moveRight a lo largo de +z, moveLeft a lo largo de -z. La superficie se detiene antes de cambiar de sentido, y las órdenes en conflicto (run con lift, moveLeft con moveRight) no hacen nada. Señales: lift, run, runReverse, moveRight, moveLeft, raised, lowered. Fallas: liftStuck, stall, jam.

### Ajustes

| Ajuste | Tipo | Rango o valores | Valor por defecto | Unidad |
| --- | --- | --- | --- | --- |
| `lengthM` | number | 0.4 a 2 | `0.8` | m |
| `widthM` | number | 0.4 a 0.8 | `0.6` | m |
| `liftM` | number | 0.02 a 0.2 | `0.05` | m |
| `liftTravelMs` | number | 100 a 2000 | `400` | ms |
| `speedMps` | number | 0.1 a 1 | `0.5` | m/s |
| `accelMps2` | number | 0.1 a 5 | `1` | m/s2 |
| `allowReverse` | boolean |   | `false` |   |

### Señales

| Señal | Dirección | Tipo | Unidad | Rango |
| --- | --- | --- | --- | --- |
| `lift` | command | BOOL |   |   |
| `run` | command | BOOL |   |   |
| `moveRight` | command | BOOL |   |   |
| `moveLeft` | command | BOOL |   |   |
| `raised` | sensor | BOOL |   |   |
| `lowered` | sensor | BOOL |   |   |

### Acciones de falla

`liftStuck`, `stall`, `jam`

## Mesa giratoria

`turntable`

Una plataforma cuadrada cuya posición es el centro de su superficie superior. Gira sobre su eje vertical a tres posiciones: centro, izquierda (hacia -z) y derecha (hacia +z), y su superficie lleva las piezas a lo largo de su propio +x. toLeft o toRight eligen la posición, sin ninguna vuelve al centro y con ambas conserva el ángulo. La superficie se detiene antes de que la plataforma gire y arranca de nuevo al llegar, de modo que run puede seguir en TRUE. Las órdenes contradictorias no hacen nada. Los ángulos usan una tabla en pasos de 0,25 grados. Señales: run, runReverse, toLeft, toRight, atCentre, atLeft, atRight (a 0,5 grados). Fallas: stall, turnStuck, jam.

### Ajustes

| Ajuste | Tipo | Rango o valores | Valor por defecto | Unidad |
| --- | --- | --- | --- | --- |
| `sizeM` | number | 0.6 a 1.2 | `0.9` | m |
| `speedMps` | number | 0.1 a 1 | `0.5` | m/s |
| `accelMps2` | number | 0.1 a 5 | `1` | m/s2 |
| `angleDeg` | number | 30 a 90 | `90` | deg |
| `degPerS` | number | 30 a 120 | `90` | deg/s |
| `allowReverse` | boolean |   | `false` |   |

### Señales

| Señal | Dirección | Tipo | Unidad | Rango |
| --- | --- | --- | --- | --- |
| `run` | command | BOOL |   |   |
| `toLeft` | command | BOOL |   |   |
| `toRight` | command | BOOL |   |   |
| `atCentre` | sensor | BOOL |   |   |
| `atLeft` | sensor | BOOL |   |   |
| `atRight` | sensor | BOOL |   |   |

### Acciones de falla

`stall`, `turnStuck`, `jam`

## Elevador

`lift`

Una plataforma con superficie de cinta que se mueve en vertical entre niveles. Su posición es el centro de la superficie superior en el nivel 1, el más bajo; el nivel K está (K - 1) veces levelPitchM por encima, con 2 a 4 niveles. up en TRUE la sube y down en TRUE la baja a travelSpeedMps con accelMps2; con ambas o ninguna se mantiene, y se detiene en los extremos. La superficie lleva las piezas a lo largo de su propio +x (la derecha es +z): run, y runReverse si se permite el sentido inverso, a speedMps. atLevelK es TRUE a menos de 0,01 m del nivel K cuando la plataforma se mueve a 0,02 m/s o menos. Tiene entrada y salida en cada nivel (in1 a inN, out1 a outN). Los ajustes lengthM y widthM dan el tamaño. No confundir con la transferencia de cadenas, cuya señal lift sube un módulo corto; aquí las órdenes son up y down. La planta no inhibe nada: una plataforma que se mueve con la superficie en marcha puede perder su carga. Hechos: axis\:Nombre\:y, la altura sobre el nivel 1 en metros. Fallas: stuck, stall, levelStuckOff.

### Ajustes

| Ajuste | Tipo | Rango o valores | Valor por defecto | Unidad |
| --- | --- | --- | --- | --- |
| `levels` | number | 2 a 4 | `2` |   |
| `levelPitchM` | number | 0.3 a 1.5 | `0.6` | m |
| `lengthM` | number | 0.8 a 1.6 | `1` | m |
| `widthM` | number | 0.5 a 1 | `0.7` | m |
| `speedMps` | number | 0.1 a 1 | `0.5` | m/s |
| `travelSpeedMps` | number | 0.1 a 1 | `0.4` | m/s |
| `accelMps2` | number | 0.1 a 3 | `0.8` | m/s2 |
| `allowReverse` | boolean |   | `false` |   |

### Señales

| Señal | Dirección | Tipo | Unidad | Rango |
| --- | --- | --- | --- | --- |
| `up` | command | BOOL |   |   |
| `down` | command | BOOL |   |   |
| `run` | command | BOOL |   |   |
| `atLevel1` | sensor | BOOL |   |   |
| `atLevel2` | sensor | BOOL |   |   |

### Acciones de falla

`stuck`, `stall`, `levelStuckOff`

{/* <<< END GENERATED: plant/parts/conveyors <<< */}

Esta página se genera: para cambiarla, se cambia su fuente y se ejecuta `bun run docs:generate`.
