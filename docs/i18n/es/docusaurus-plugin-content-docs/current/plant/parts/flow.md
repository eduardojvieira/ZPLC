---
title: "Componentes de la planta: flujo"
sidebar_label: "Flujo"
description: "Los ajustes, las señales y las acciones de falla de cada componente de esta familia: empujador, brazo desviador, tope retráctil, alineador y rampa de deslizamiento."
tags: [reference, generated]
toc_max_heading_level: 2
---

# Componentes de la planta: flujo

{/* >>> GENERATED (tools/docs/plant-parts-reference.ts): plant/parts/flow. Do not edit. >>> */}

El nombre de una señal en una planta es el nombre dado al componente, un punto y la señal que figura aquí.

## Empujador

`pusher`

Una placa que empuja piezas hacia un lado. Su posición es el centro de la placa retraída, justo sobre la superficie; se mueve a lo largo de su propio +z (derecha) strokeM a speedMps, con accelMps2, mientras extend es TRUE y vuelve en caso contrario. Ajustes: strokeM, widthM, heightM, speedMps, accelMps2. Señales: extend, extended, retracted (a menos de 1 mm de un extremo). Falla: stuck detiene la placa donde está.

### Ajustes

| Ajuste | Tipo | Rango o valores | Valor por defecto | Unidad |
| --- | --- | --- | --- | --- |
| `strokeM` | número | 0.2 a 1 | `0.6` | m |
| `widthM` | número | 0.2 a 0.8 | `0.4` | m |
| `heightM` | número | 0.1 a 0.4 | `0.25` | m |
| `speedMps` | número | 0.2 a 1.5 | `0.8` | m/s |
| `accelMps2` | número | 1 a 10 | `4` | m/s2 |

### Señales

| Señal | Dirección | Tipo | Unidad | Rango |
| --- | --- | --- | --- | --- |
| `extend` | orden | BOOL |   |   |
| `extended` | sensor | BOOL |   |   |
| `retracted` | sensor | BOOL |   |   |

### Acciones de falla

`stuck`

## Brazo desviador

`diverter-arm`

Una placa articulada en la posición del componente que reposa a lo largo de su propio +x (home). Mientras divert es TRUE gira hacia su propio +z (derecha) angleDeg a degPerS, con una rampa corta, y vuelve en caso contrario; una caja que viaja a lo largo de +x se desvía hacia la derecha. Ajustes: lengthM, heightM, angleDeg (15 a 35: un brazo más inclinado detiene las cajas contra él), degPerS. La longitud predeterminada de 0,8 m a 35 grados solo alcanza 0,46 m de lado, así que una escena que necesite una cinta lateral define un brazo más largo. Señales: divert, diverted, home (a menos de 0,5 grados de un extremo). Falla: stuck detiene el brazo donde está.

### Ajustes

| Ajuste | Tipo | Rango o valores | Valor por defecto | Unidad |
| --- | --- | --- | --- | --- |
| `lengthM` | número | 0.4 a 1.2 | `0.8` | m |
| `heightM` | número | 0.1 a 0.4 | `0.25` | m |
| `angleDeg` | número | 15 a 35 | `35` | deg |
| `degPerS` | número | 30 a 180 | `90` | deg/s |

### Señales

| Señal | Dirección | Tipo | Unidad | Rango |
| --- | --- | --- | --- | --- |
| `divert` | orden | BOOL |   |   |
| `diverted` | sensor | BOOL |   |   |
| `home` | sensor | BOOL |   |   |

### Acciones de falla

`stuck`

## Tope retráctil

`stop-blade`

Una placa a través de una cinta en la posición del componente (el centro de la superficie de la cinta). Tarda 0,4 s en recorrer; extended y retracted indican los límites. Señales: extend, extended, retracted. Falla: stuck.

### Ajustes

| Ajuste | Tipo | Rango o valores | Valor por defecto | Unidad |
| --- | --- | --- | --- | --- |
| `widthM` | número | 0.2 a 1 | `0.6` | m |
| `heightM` | número | 0.1 a 0.6 | `0.3` | m |

### Señales

| Señal | Dirección | Tipo | Unidad | Rango |
| --- | --- | --- | --- | --- |
| `extend` | orden | BOOL |   |   |
| `extended` | sensor | BOOL |   |   |
| `retracted` | sensor | BOOL |   |   |

### Acciones de falla

`stuck`

## Alineador

`aligner`

Dos guías a los lados de una cinta, en la posición del componente (el centro de la superficie de la cinta), de lengthM de largo. Abiertas, quedan separadas widthM; align en TRUE las cierra a gapM en 0,4 s y al soltarlo se abren de nuevo. Una caja torcida entre las guías queda alineada con el eje de la cinta cuando gapM es cercano a su ancho. Un gapM mayor que widthM cierra a widthM. aligned y open indican los dos límites. Señales: align, aligned, open. Falla: stuck (las guías se quedan donde están).

### Ajustes

| Ajuste | Tipo | Rango o valores | Valor por defecto | Unidad |
| --- | --- | --- | --- | --- |
| `widthM` | número | 0.4 a 1 | `0.7` | m |
| `gapM` | número | 0.2 a 0.6 | `0.35` | m |
| `lengthM` | número | 0.2 a 0.8 | `0.4` | m |

### Señales

| Señal | Dirección | Tipo | Unidad | Rango |
| --- | --- | --- | --- | --- |
| `align` | orden | BOOL |   |   |
| `aligned` | sensor | BOOL |   |   |
| `open` | sensor | BOOL |   |   |

### Acciones de falla

`stuck`

## Rampa de deslizamiento

`chute`

Una placa fija de lengthM por widthM, inclinada tiltDeg (5 a 35) para que las piezas se deslicen a lo largo de +x, desde la entrada in en el extremo alto hasta la salida out en el extremo bajo. Su posición es el centro de la superficie superior. El rozamiento es bajo (0,2), de modo que la pieza se acelera por gravedad; la placa no tiene bordes y nada frena la pieza. No tiene señales ni fallas.

### Ajustes

| Ajuste | Tipo | Rango o valores | Valor por defecto | Unidad |
| --- | --- | --- | --- | --- |
| `lengthM` | número | 0.4 a 2 | `1` | m |
| `widthM` | número | 0.4 a 1 | `0.6` | m |
| `tiltDeg` | número | 5 a 35 | `20` | deg |

### Señales

Ninguna.

### Acciones de falla

Ninguna.

{/* <<< END GENERATED: plant/parts/flow <<< */}

Esta página se genera: para cambiarla, se cambia su fuente y se ejecuta `bun run docs:generate`.
