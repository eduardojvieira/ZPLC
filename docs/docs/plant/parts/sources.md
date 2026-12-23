---
title: "Plant parts: sources"
sidebar_label: "Sources"
description: "The settings, signals and fault actions of each part of this family: item emitter and item remover."
tags: [reference, generated]
toc_max_heading_level: 2
---

# Plant parts: sources

{/* >>> GENERATED (tools/docs/plant-parts-reference.ts): plant/parts/sources. Do not edit. >>> */}

A signal name on a plant is the name given to the part, a dot and the signal listed here.

## Item emitter

`emitter`

Emits one item on each rising edge of its signal, and by itself every intervalMs when that is above zero (random mode, seeded). Kinds: box, pallet, lid, base, workpiece; a lid or base takes its mass from the mass setting and ignores height; a workpiece takes colour, material and code (0.5 kg). vary draws one seeded number per item: colour (workpiece), weight (box, 2 or 5 kg) or code (workpiece or box, 1 to codes); a vary that does not apply to the kind has no effect.

### Settings

| Setting | Kind | Range or values | Default | Unit |
| --- | --- | --- | --- | --- |
| `kind` | enum | `box`, `pallet`, `lid`, `base`, `workpiece`, `crate` | `box` |   |
| `vary` | enum | `none`, `colour`, `weight`, `code` | `none` |   |
| `codes` | number | 1 to 9 | `3` |   |
| `colour` | enum | `red`, `blue` | `red` |   |
| `material` | enum | `plastic`, `metal` | `plastic` |   |
| `code` | number | 0 to 9 | `0` |   |
| `height` | enum | `0.2`, `0.3`, `0.4` | `0.3` | m |
| `mass` | enum | `2`, `5` | `2` | kg |
| `intervalMs` | number | 0 to 600000 | `0` | ms |
| `maxItems` | number | 1 to 1000 | `10` |   |

### Signals

| Signal | Direction | Type | Unit | Range |
| --- | --- | --- | --- | --- |
| `emit` | command | BOOL |   |   |

### Fault actions

None.

## Item remover

`remover`

A volume that removes every item whose centre enters it and counts them as delivered. When accepts is not any (red, blue, metal, plastic, light up to 3.5 kg, heavy, short up to 0.25 m, medium up to 0.35 m, tall, or code with acceptsCode), it also counts them as sorted when they match and misrouted when they do not; a pallet never matches a class.

### Settings

| Setting | Kind | Range or values | Default | Unit |
| --- | --- | --- | --- | --- |
| `width` | number | 0.2 to 2 | `0.6` | m |
| `depth` | number | 0.2 to 2 | `0.6` | m |
| `height` | number | 0.2 to 2 | `0.6` | m |
| `accepts` | enum | `any`, `red`, `blue`, `metal`, `plastic`, `light`, `heavy`, `short`, `medium`, `tall`, `code` | `any` |   |
| `acceptsCode` | number | 0 to 9 | `0` |   |

### Signals

None.

### Fault actions

None.

{/* <<< END GENERATED: plant/parts/sources <<< */}

This page is generated: to change it, change its source and run `bun run docs:generate`.
