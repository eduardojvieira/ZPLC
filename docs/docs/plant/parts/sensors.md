---
title: "Plant parts: sensors"
sidebar_label: "Sensors"
description: "The settings, signals and fault actions of each part of this family: diffuse optical sensor, retro-reflective optical sensor, inductive sensor, capacitive sensor, colour sensor, light array, scale, vision sensor, and limit switch."
tags: [reference, generated]
toc_max_heading_level: 2
---

# Plant parts: sensors

{/* >>> GENERATED (tools/docs/plant-parts-reference.ts): plant/parts/sensors. Do not edit. >>> */}

A signal name on a plant is the name given to the part, a dot and the signal listed here.

## Diffuse optical sensor

`sensor-diffuse`

Detects any item that enters its beam. The beam starts at the part position, runs along +x for rangeM and sits heightM above it. Signal: detect. Faults: stuckOn, stuckOff.

### Settings

| Setting | Kind | Range or values | Default | Unit |
| --- | --- | --- | --- | --- |
| `rangeM` | number | 0.05 to 2 | `0.5` | m |
| `heightM` | number | 0 to 2 | `0.1` | m |

### Signals

| Signal | Direction | Type | Unit | Range |
| --- | --- | --- | --- | --- |
| `detect` | sensor | BOOL |   |   |

### Fault actions

`stuckOn`, `stuckOff`

## Retro-reflective optical sensor

`sensor-retro`

A beam to a reflector rangeM away; detects an item that breaks the beam. Signal: detect. Faults: stuckOn, stuckOff.

### Settings

| Setting | Kind | Range or values | Default | Unit |
| --- | --- | --- | --- | --- |
| `rangeM` | number | 0.05 to 2 | `1.5` | m |
| `heightM` | number | 0 to 2 | `0.1` | m |

### Signals

| Signal | Direction | Type | Unit | Range |
| --- | --- | --- | --- | --- |
| `detect` | sensor | BOOL |   |   |

### Fault actions

`stuckOn`, `stuckOff`

## Inductive sensor

`sensor-inductive`

Detects metal items only; plastic items, boxes and pallets pass unseen; the floor and belts never count. The sensing range starts heightM above the part position and runs along +x for rangeM; the 3D view draws it as a line. Signal: detect. Faults: stuckOn, stuckOff.

### Settings

| Setting | Kind | Range or values | Default | Unit |
| --- | --- | --- | --- | --- |
| `rangeM` | number | 0.02 to 0.3 | `0.1` | m |
| `heightM` | number | 0 to 2 | `0.1` | m |

### Signals

| Signal | Direction | Type | Unit | Range |
| --- | --- | --- | --- | --- |
| `detect` | sensor | BOOL |   |   |

### Fault actions

`stuckOn`, `stuckOff`

## Capacitive sensor

`sensor-capacitive`

Detects any item or pallet, metal or not; the floor and belts never count. The sensing range starts heightM above the part position and runs along +x for rangeM; the 3D view draws it as a line. Signal: detect. Faults: stuckOn, stuckOff.

### Settings

| Setting | Kind | Range or values | Default | Unit |
| --- | --- | --- | --- | --- |
| `rangeM` | number | 0.02 to 0.5 | `0.15` | m |
| `heightM` | number | 0 to 2 | `0.1` | m |

### Signals

| Signal | Direction | Type | Unit | Range |
| --- | --- | --- | --- | --- |
| `detect` | sensor | BOOL |   |   |

### Fault actions

`stuckOn`, `stuckOff`

## Colour sensor

`sensor-colour`

Teach-in colour sensor: detect is TRUE for any item in its beam, match is TRUE when that item has the colour set in target (red or blue); an item without a colour never matches. The beam runs along +x for rangeM at heightM. Signals: detect, match. Faults: stuckOn, stuckOff, wrongColour (inverts match).

### Settings

| Setting | Kind | Range or values | Default | Unit |
| --- | --- | --- | --- | --- |
| `rangeM` | number | 0.05 to 1 | `0.3` | m |
| `heightM` | number | 0 to 2 | `0.1` | m |
| `target` | enum | `red`, `blue` | `red` |   |

### Signals

| Signal | Direction | Type | Unit | Range |
| --- | --- | --- | --- | --- |
| `detect` | sensor | BOOL |   |   |
| `match` | sensor | BOOL |   |   |

### Fault actions

`stuckOn`, `stuckOff`, `wrongColour`

## Light array

`light-array`

A row of beams across the line, one every pitchM, the first at half a pitch above the part. Signals: height (REAL, m, 0 to beams * pitchM) is the top edge of the highest tracked item that breaks a beam, in steps of pitchM (0.20, 0.30 and 0.40 for the three boxes at the default 0.05 m; a lid on a base reads the top of the lid), 0 when no beam is broken; detect (BOOL) is TRUE while any beam is broken. Fact: count (rising edges of detect). Faults: readingStuck holds the reading, readingOffset adds one pitch.

### Settings

| Setting | Kind | Range or values | Default | Unit |
| --- | --- | --- | --- | --- |
| `beams` | number | 4 to 32 | `12` |   |
| `pitchM` | number | 0.025 to 0.1 | `0.05` | m |
| `spanM` | number | 0.4 to 1.2 | `0.8` | m |

### Signals

| Signal | Direction | Type | Unit | Range |
| --- | --- | --- | --- | --- |
| `height` | sensor | REAL | m | 0 to 0.6 |
| `detect` | sensor | BOOL |   |   |

### Fault actions

`readingStuck`, `readingOffset`

## Scale

`scale`

A static scale: it adds the masses of the items and pallets whose centre is inside its weighing volume (lengthM along the part, widthM across, heightM up from the part). Signals: weight (REAL, kg, 0 to rangeKg) is that sum, rounded to 0.01 kg, only while stable, else 0 (a heavier load reads rangeKg); stable (BOOL) is TRUE once at least one item has been at rest (at most 0.05 m/s) for settleMs. It does not read contact force. Faults: readingStuck holds the weight, readingOffset adds 2 kg.

### Settings

| Setting | Kind | Range or values | Default | Unit |
| --- | --- | --- | --- | --- |
| `rangeKg` | number | 5 to 200 | `20` | kg |
| `lengthM` | number | 0.3 to 1.5 | `0.6` | m |
| `widthM` | number | 0.3 to 1.2 | `0.6` | m |
| `heightM` | number | 0.2 to 1 | `0.5` | m |
| `settleMs` | number | 0 to 2000 | `300` | ms |

### Signals

| Signal | Direction | Type | Unit | Range |
| --- | --- | --- | --- | --- |
| `weight` | sensor | REAL | kg | 0 to 20 |
| `stable` | sensor | BOOL |   |   |

### Fault actions

`readingStuck`, `readingOffset`

## Vision sensor

`vision-sensor`

Reads the identity of the item in view as a code, not an image. The field is a square fieldM by fieldM centred on the part, from its position up heightM. Signals: code (INT, 0 to 9) is the code of the item whose centre is nearest to the field centre, 0 when the field is empty or the item is unlabelled; detect (BOOL) is TRUE while any item is in the field. Faults: blind reads 0, misread reads another code.

### Settings

| Setting | Kind | Range or values | Default | Unit |
| --- | --- | --- | --- | --- |
| `fieldM` | number | 0.2 to 1 | `0.5` | m |
| `heightM` | number | 0.2 to 1 | `0.5` | m |

### Signals

| Signal | Direction | Type | Unit | Range |
| --- | --- | --- | --- | --- |
| `code` | sensor | INT | code | 0 to 9 |
| `detect` | sensor | BOOL |   |   |

### Fault actions

`blind`, `misread`

## Limit switch

`limit-switch`

A mechanical lever in front of the part. The lever is a box reachM long along +x, 0.1 m across and heightM tall, starting at the part position. contact is TRUE while the centre of an item or pallet is inside it, and the fact count\:Name counts each time it turns TRUE. The lever does not block the item. Signal: contact. Faults: stuckOn, stuckOff.

### Settings

| Setting | Kind | Range or values | Default | Unit |
| --- | --- | --- | --- | --- |
| `reachM` | number | 0.02 to 0.2 | `0.05` | m |
| `heightM` | number | 0 to 2 | `0.1` | m |

### Signals

| Signal | Direction | Type | Unit | Range |
| --- | --- | --- | --- | --- |
| `contact` | sensor | BOOL |   |   |

### Fault actions

`stuckOn`, `stuckOff`

{/* <<< END GENERATED: plant/parts/sensors <<< */}

This page is generated: to change it, change its source and run `bun run docs:generate`.
