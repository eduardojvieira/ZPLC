---
title: "Componentes de la planta: piezas"
sidebar_label: "Piezas"
description: "Los ajustes, las señales y las acciones de falla de cada componente de esta familia: caja, pieza, tarima, cajón, tapa y base."
tags: [reference, generated]
toc_max_heading_level: 2
---

# Componentes de la planta: piezas

{/* >>> GENERATED (tools/docs/plant-parts-reference.ts): plant/parts/items. Do not edit. >>> */}

El nombre de una señal en una planta es el nombre dado al componente, un punto y la señal que figura aquí.

## Caja

`box`

Una caja de 0,4 por 0,3 m con altura y masa a elegir, y un código opcional de 1 a 9 (0 significa ninguno). Su posición es el centro de su cara inferior.

### Ajustes

| Ajuste | Tipo | Rango o valores | Valor por defecto | Unidad |
| --- | --- | --- | --- | --- |
| `height` | lista | `0.2`, `0.3`, `0.4` | `0.3` | m |
| `mass` | lista | `2`, `5` | `2` | kg |
| `code` | número | 0 a 9 | `0` |   |

### Señales

Ninguna.

### Acciones de falla

Ninguna.

## Pieza

`workpiece`

Un bloque de 0,2 por 0,2 m y 0,1 m de alto, rojo o azul, de plástico o metal, con un código opcional de 1 a 9 (0 significa ninguno) y una masa a elegir. Los sensores y los retiradores leen su color, su material y su código. Su posición es el centro de su cara inferior.

### Ajustes

| Ajuste | Tipo | Rango o valores | Valor por defecto | Unidad |
| --- | --- | --- | --- | --- |
| `colour` | lista | `red`, `blue` | `red` |   |
| `material` | lista | `plastic`, `metal` | `plastic` |   |
| `code` | número | 0 a 9 | `0` |   |
| `mass` | número | 0.1 a 5 | `0.5` | kg |

### Señales

Ninguna.

### Acciones de falla

Ninguna.

## Tarima

`pallet`

Una tarima de 1,2 por 0,8 m, de 0,144 m de alto y 25 kg. Su posición es el centro de su cara inferior.

### Ajustes

Ninguna.

### Señales

Ninguna.

### Acciones de falla

Ninguna.

## Cajón

`crate`

Un cajón abierto y apilable de 0,8 por 0,6 m y 0,25 m de alto, de 4 kg: un piso y cuatro paredes de 0,02 m en un solo cuerpo rígido. Los objetos que caen dentro se quedan, y un segundo cajón se apoya en sus bordes. Un emisor de cajones ignora su opción vary. Su posición es el centro de su cara inferior.

### Ajustes

Ninguna.

### Señales

Ninguna.

### Acciones de falla

Ninguna.

## Tapa

`lid`

Una tapa de 0,4 por 0,3 m, de 0,04 m de alto y con masa a elegir. Se apoya sobre una base. Su posición es el centro de su cara inferior.

### Ajustes

| Ajuste | Tipo | Rango o valores | Valor por defecto | Unidad |
| --- | --- | --- | --- | --- |
| `mass` | número | 0.1 a 50 | `1` | kg |

### Señales

Ninguna.

### Acciones de falla

Ninguna.

## Base

`base`

Una base de 0,4 por 0,3 m, de 0,15 m de alto y con masa a elegir. Una tapa se apoya sobre ella. Su posición es el centro de su cara inferior.

### Ajustes

| Ajuste | Tipo | Rango o valores | Valor por defecto | Unidad |
| --- | --- | --- | --- | --- |
| `mass` | número | 0.1 a 50 | `1` | kg |

### Señales

Ninguna.

### Acciones de falla

Ninguna.

{/* <<< END GENERATED: plant/parts/items <<< */}

Esta página se genera: para cambiarla, se cambia su fuente y se ejecuta `bun run docs:generate`.
