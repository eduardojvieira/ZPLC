---
title: "Plant parts: panel"
sidebar_label: "Panel"
description: "The settings, signals and fault actions of each part of this family: push button, indicator light, selector switch, emergency stop, potentiometer, stack light, and numeric display."
tags: [reference, generated]
toc_max_heading_level: 2
---

# Plant parts: panel

{/* >>> GENERATED (tools/docs/plant-parts-reference.ts): plant/parts/panel. Do not edit. >>> */}

A signal name on a plant is the name given to the part, a dot and the signal listed here.

## Push button

`push-button`

A button a person presses in the 3D view or by script. Signal: pressed.

### Settings

None.

### Signals

| Signal | Direction | Type | Unit | Range |
| --- | --- | --- | --- | --- |
| `pressed` | sensor | BOOL |   |   |

### Fault actions

None.

## Indicator light

`indicator-light`

A light the program switches on. Signal: lit.

### Settings

None.

### Signals

| Signal | Direction | Type | Unit | Range |
| --- | --- | --- | --- | --- |
| `lit` | command | BOOL |   |   |

### Fault actions

None.

## Selector switch

`selector-switch`

A rotary selector with 2 to 4 positions. Output "contacts": one BOOL contact per position (pos0, pos1, ...), only the selected one is TRUE. Output "integer": one INT signal, position, from 0 to positions - 1. Fault action: stuck (operation is ignored).

### Settings

| Setting | Kind | Range or values | Default | Unit |
| --- | --- | --- | --- | --- |
| `positions` | number | 2 to 4 | `3` |   |
| `output` | enum | `contacts`, `integer` | `contacts` |   |

### Signals

| Signal | Direction | Type | Unit | Range |
| --- | --- | --- | --- | --- |
| `pos0` | sensor | BOOL |   |   |
| `pos1` | sensor | BOOL |   |   |
| `pos2` | sensor | BOOL |   |   |

### Fault actions

`stuck`

### Variants

| Setting | Value | Signals |
| --- | --- | --- |
| `output` | `integer` | position INT |

## Emergency stop

`emergency-stop`

A latching mushroom button. Signals: pressed (TRUE once pushed, until it is twisted to release) and ok (the normally closed contact: TRUE while released). Fault action: wireBreak (ok reads FALSE as if the wire were cut).

### Settings

None.

### Signals

| Signal | Direction | Type | Unit | Range |
| --- | --- | --- | --- | --- |
| `pressed` | sensor | BOOL |   |   |
| `ok` | sensor | BOOL |   |   |

### Fault actions

`wireBreak`

## Potentiometer

`potentiometer`

A knob a person turns between min and max. Signal: value, a REAL in the configured unit, starting at initial. Fault action: stuck (operation is ignored).

### Settings

| Setting | Kind | Range or values | Default | Unit |
| --- | --- | --- | --- | --- |
| `min` | number | -1000 to 1000 | `0` |   |
| `max` | number | -1000 to 1000 | `100` |   |
| `initial` | number | -1000 to 1000 | `0` |   |
| `unit` | enum | `%`, `m`, `L/s`, `bar`, `V`, `C` | `%` |   |

### Signals

| Signal | Direction | Type | Unit | Range |
| --- | --- | --- | --- | --- |
| `value` | sensor | REAL | % | 0 to 100 |

### Fault actions

`stuck`

## Stack light

`stack-light`

A three-lamp tower the program lights. Signals: red, amber, green, each on its own.

### Settings

None.

### Signals

| Signal | Direction | Type | Unit | Range |
| --- | --- | --- | --- | --- |
| `red` | command | BOOL |   |   |
| `amber` | command | BOOL |   |   |
| `green` | command | BOOL |   |   |

### Fault actions

None.

## Numeric display

`numeric-display`

A display that shows a number the program sends, clamped to its range, with its decimals and unit. Signal: value (REAL or INT).

### Settings

| Setting | Kind | Range or values | Default | Unit |
| --- | --- | --- | --- | --- |
| `type` | enum | `REAL`, `INT` | `REAL` |   |
| `min` | number | -1000 to 1000 | `0` |   |
| `max` | number | -1000 to 1000 | `100` |   |
| `unit` | enum | `%`, `m`, `L/s`, `bar`, `V`, `C` | `%` |   |
| `decimals` | number | 0 to 3 | `1` |   |

### Signals

| Signal | Direction | Type | Unit | Range |
| --- | --- | --- | --- | --- |
| `value` | command | REAL | % | 0 to 100 |

### Fault actions

None.

### Variants

| Setting | Value | Signals |
| --- | --- | --- |
| `type` | `INT` | value INT |

{/* <<< END GENERATED: plant/parts/panel <<< */}

This page is generated: to change it, change its source and run `bun run docs:generate`.
