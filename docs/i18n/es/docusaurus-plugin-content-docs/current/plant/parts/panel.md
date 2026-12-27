---
title: "Componentes de la planta: panel"
sidebar_label: "Panel"
description: "Los ajustes, las señales y las acciones de falla de cada componente de esta familia: pulsador, piloto luminoso, selector, paro de emergencia, potenciómetro, torre de luces e indicador numérico."
tags: [reference, generated]
toc_max_heading_level: 2
---

# Componentes de la planta: panel

{/* >>> GENERATED (tools/docs/plant-parts-reference.ts): plant/parts/panel. Do not edit. >>> */}

El nombre de una señal en una planta es el nombre dado al componente, un punto y la señal que figura aquí.

## Pulsador

`push-button`

Un pulsador que una persona pulsa en la vista 3D o por guion. Señal: pressed.

### Ajustes

Ninguna.

### Señales

| Señal | Dirección | Tipo | Unidad | Rango |
| --- | --- | --- | --- | --- |
| `pressed` | sensor | BOOL |   |   |

### Acciones de falla

Ninguna.

## Piloto luminoso

`indicator-light`

Una luz que el programa enciende. Señal: lit.

### Ajustes

Ninguna.

### Señales

| Señal | Dirección | Tipo | Unidad | Rango |
| --- | --- | --- | --- | --- |
| `lit` | orden | BOOL |   |   |

### Acciones de falla

Ninguna.

## Selector

`selector-switch`

Un selector rotativo de 2 a 4 posiciones. Salida "contacts": un contacto BOOL por posición (pos0, pos1, ...), solo el seleccionado es TRUE. Salida "integer": una señal INT, position, de 0 a positions - 1. Acción de falla: stuck (se ignora la operación).

### Ajustes

| Ajuste | Tipo | Rango o valores | Valor por defecto | Unidad |
| --- | --- | --- | --- | --- |
| `positions` | número | 2 a 4 | `3` |   |
| `output` | lista | `contacts`, `integer` | `contacts` |   |

### Señales

| Señal | Dirección | Tipo | Unidad | Rango |
| --- | --- | --- | --- | --- |
| `pos0` | sensor | BOOL |   |   |
| `pos1` | sensor | BOOL |   |   |
| `pos2` | sensor | BOOL |   |   |

### Acciones de falla

`stuck`

### Variantes

| Ajuste | Valor | Señales |
| --- | --- | --- |
| `output` | `integer` | position INT |

## Paro de emergencia

`emergency-stop`

Un botón de seta con enclavamiento. Señales: pressed (TRUE al pulsarlo, hasta que se gira para liberarlo) y ok (el contacto normalmente cerrado: TRUE mientras está liberado). Acción de falla: wireBreak (ok lee FALSE como si el cable estuviera cortado).

### Ajustes

Ninguna.

### Señales

| Señal | Dirección | Tipo | Unidad | Rango |
| --- | --- | --- | --- | --- |
| `pressed` | sensor | BOOL |   |   |
| `ok` | sensor | BOOL |   |   |

### Acciones de falla

`wireBreak`

## Potenciómetro

`potentiometer`

Una perilla que una persona gira entre min y max. Señal: value, un REAL en la unidad configurada, que parte en initial. Acción de falla: stuck (se ignora la operación).

### Ajustes

| Ajuste | Tipo | Rango o valores | Valor por defecto | Unidad |
| --- | --- | --- | --- | --- |
| `min` | número | -1000 a 1000 | `0` |   |
| `max` | número | -1000 a 1000 | `100` |   |
| `initial` | número | -1000 a 1000 | `0` |   |
| `unit` | lista | `%`, `m`, `L/s`, `bar`, `V`, `C` | `%` |   |

### Señales

| Señal | Dirección | Tipo | Unidad | Rango |
| --- | --- | --- | --- | --- |
| `value` | sensor | REAL | % | 0 a 100 |

### Acciones de falla

`stuck`

## Torre de luces

`stack-light`

Una torre de tres luces que el programa enciende. Señales: red, amber, green, cada una por separado.

### Ajustes

Ninguna.

### Señales

| Señal | Dirección | Tipo | Unidad | Rango |
| --- | --- | --- | --- | --- |
| `red` | orden | BOOL |   |   |
| `amber` | orden | BOOL |   |   |
| `green` | orden | BOOL |   |   |

### Acciones de falla

Ninguna.

## Indicador numérico

`numeric-display`

Un indicador que muestra un número que envía el programa, limitado a su rango, con sus decimales y su unidad. Señal: value (REAL o INT).

### Ajustes

| Ajuste | Tipo | Rango o valores | Valor por defecto | Unidad |
| --- | --- | --- | --- | --- |
| `type` | lista | `REAL`, `INT` | `REAL` |   |
| `min` | número | -1000 a 1000 | `0` |   |
| `max` | número | -1000 a 1000 | `100` |   |
| `unit` | lista | `%`, `m`, `L/s`, `bar`, `V`, `C` | `%` |   |
| `decimals` | número | 0 a 3 | `1` |   |

### Señales

| Señal | Dirección | Tipo | Unidad | Rango |
| --- | --- | --- | --- | --- |
| `value` | orden | REAL | % | 0 a 100 |

### Acciones de falla

Ninguna.

### Variantes

| Ajuste | Valor | Señales |
| --- | --- | --- |
| `type` | `INT` | value INT |

{/* <<< END GENERATED: plant/parts/panel <<< */}

Esta página se genera: para cambiarla, se cambia su fuente y se ejecuta `bun run docs:generate`.
