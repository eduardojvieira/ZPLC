---
title: "Piezas de la planta: fuentes"
sidebar_label: "Fuentes"
description: "Los ajustes, las señales y las acciones de falla de cada pieza de esta familia: emisor de piezas y retirador de piezas."
tags: [reference, generated]
toc_max_heading_level: 2
---

# Piezas de la planta: fuentes

{/* >>> GENERATED (tools/docs/plant-parts-reference.ts): plant/parts/sources. Do not edit. >>> */}

El nombre de una señal en una planta es el nombre dado a la pieza, un punto y la señal que figura aquí.

## Emisor de piezas

`emitter`

Emite una pieza en cada flanco ascendente de su señal, y por sí solo cada intervalMs cuando es mayor que cero (modo aleatorio, con semilla). Tipos: caja, tarima, tapa, base, pieza; una tapa o base toma su masa del ajuste de masa e ignora la altura; una pieza toma color, material y código (0,5 kg). vary sortea un número con semilla por pieza: color (pieza), peso (caja, 2 o 5 kg) o código (pieza o caja, de 1 a codes); un vary que no aplica al tipo no tiene efecto.

### Ajustes

| Ajuste | Tipo | Rango o valores | Valor por defecto | Unidad |
| --- | --- | --- | --- | --- |
| `kind` | enum | `box`, `pallet`, `lid`, `base`, `workpiece`, `crate` | `box` |   |
| `vary` | enum | `none`, `colour`, `weight`, `code` | `none` |   |
| `codes` | number | 1 a 9 | `3` |   |
| `colour` | enum | `red`, `blue` | `red` |   |
| `material` | enum | `plastic`, `metal` | `plastic` |   |
| `code` | number | 0 a 9 | `0` |   |
| `height` | enum | `0.2`, `0.3`, `0.4` | `0.3` | m |
| `mass` | enum | `2`, `5` | `2` | kg |
| `intervalMs` | number | 0 a 600000 | `0` | ms |
| `maxItems` | number | 1 a 1000 | `10` |   |

### Señales

| Señal | Dirección | Tipo | Unidad | Rango |
| --- | --- | --- | --- | --- |
| `emit` | command | BOOL |   |   |

### Acciones de falla

Ninguna.

## Retirador de piezas

`remover`

Un volumen que retira cada pieza cuyo centro entra en él y las cuenta como entregadas. Cuando accepts no es any (red, blue, metal, plastic, light hasta 3,5 kg, heavy, short hasta 0,25 m, medium hasta 0,35 m, tall, o code con acceptsCode), también las cuenta como clasificadas si coinciden y como mal enrutadas si no; una tarima nunca coincide con una clase.

### Ajustes

| Ajuste | Tipo | Rango o valores | Valor por defecto | Unidad |
| --- | --- | --- | --- | --- |
| `width` | number | 0.2 a 2 | `0.6` | m |
| `depth` | number | 0.2 a 2 | `0.6` | m |
| `height` | number | 0.2 a 2 | `0.6` | m |
| `accepts` | enum | `any`, `red`, `blue`, `metal`, `plastic`, `light`, `heavy`, `short`, `medium`, `tall`, `code` | `any` |   |
| `acceptsCode` | number | 0 a 9 | `0` |   |

### Señales

Ninguna.

### Acciones de falla

Ninguna.

{/* <<< END GENERATED: plant/parts/sources <<< */}

Esta página se genera: para cambiarla, se cambia su fuente y se ejecuta `bun run docs:generate`.
