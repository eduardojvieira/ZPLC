---
title: "Plant parts: items"
sidebar_label: "Items"
description: "The settings, signals and fault actions of each part of this family: box, workpiece, pallet, crate, lid, and base."
tags: [reference, generated]
toc_max_heading_level: 2
---

# Plant parts: items

{/* >>> GENERATED (tools/docs/plant-parts-reference.ts): plant/parts/items. Do not edit. >>> */}

A signal name on a plant is the name given to the part, a dot and the signal listed here.

## Box

`box`

A 0.4 by 0.3 m box with a chosen height and mass, and an optional code 1 to 9 (0 means none). Its position is the centre of its bottom face.

### Settings

| Setting | Kind | Range or values | Default | Unit |
| --- | --- | --- | --- | --- |
| `height` | enum | `0.2`, `0.3`, `0.4` | `0.3` | m |
| `mass` | enum | `2`, `5` | `2` | kg |
| `code` | number | 0 to 9 | `0` |   |

### Signals

None.

### Fault actions

None.

## Workpiece

`workpiece`

A 0.2 by 0.2 m block, 0.1 m high, in red or blue, plastic or metal, with an optional code 1 to 9 (0 means none) and a chosen mass. Sensors and removers read its colour, material and code. Its position is the centre of its bottom face.

### Settings

| Setting | Kind | Range or values | Default | Unit |
| --- | --- | --- | --- | --- |
| `colour` | enum | `red`, `blue` | `red` |   |
| `material` | enum | `plastic`, `metal` | `plastic` |   |
| `code` | number | 0 to 9 | `0` |   |
| `mass` | number | 0.1 to 5 | `0.5` | kg |

### Signals

None.

### Fault actions

None.

## Pallet

`pallet`

A 1.2 by 0.8 m pallet, 0.144 m high, 25 kg. Its position is the centre of its bottom face.

### Settings

None.

### Signals

None.

### Fault actions

None.

## Crate

`crate`

A stackable open crate, 0.8 by 0.6 m and 0.25 m high, 4 kg: a floor and four 0.02 m walls in one rigid body. Items dropped into it stay inside, and a second crate rests on its rims. An emitter of crates ignores its vary option. Its position is the centre of its bottom face.

### Settings

None.

### Signals

None.

### Fault actions

None.

## Lid

`lid`

A 0.4 by 0.3 m lid, 0.04 m high, with a chosen mass. It rests on a base. Its position is the centre of its bottom face.

### Settings

| Setting | Kind | Range or values | Default | Unit |
| --- | --- | --- | --- | --- |
| `mass` | number | 0.1 to 50 | `1` | kg |

### Signals

None.

### Fault actions

None.

## Base

`base`

A 0.4 by 0.3 m base, 0.15 m high, with a chosen mass. A lid rests on it. Its position is the centre of its bottom face.

### Settings

| Setting | Kind | Range or values | Default | Unit |
| --- | --- | --- | --- | --- |
| `mass` | number | 0.1 to 50 | `1` | kg |

### Signals

None.

### Fault actions

None.

{/* <<< END GENERATED: plant/parts/items <<< */}

This page is generated: to change it, change its source and run `bun run docs:generate`.
