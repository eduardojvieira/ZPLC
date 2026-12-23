---
title: "Plant parts: flow"
sidebar_label: "Flow"
description: "The settings, signals and fault actions of each part of this family: pusher, diverter arm, stop blade, aligner, and chute."
tags: [reference, generated]
toc_max_heading_level: 2
---

# Plant parts: flow

{/* >>> GENERATED (tools/docs/plant-parts-reference.ts): plant/parts/flow. Do not edit. >>> */}

A signal name on a plant is the name given to the part, a dot and the signal listed here.

## Pusher

`pusher`

A plate that pushes items sideways. Its position is the retracted centre of the plate, just above the surface; it moves along its own +z (right) by strokeM at speedMps, with accelMps2, while extend is TRUE and back otherwise. Settings: strokeM, widthM, heightM, speedMps, accelMps2. Signals: extend, extended, retracted (within 1 mm of an end). Fault: stuck freezes the plate.

### Settings

| Setting | Kind | Range or values | Default | Unit |
| --- | --- | --- | --- | --- |
| `strokeM` | number | 0.2 to 1 | `0.6` | m |
| `widthM` | number | 0.2 to 0.8 | `0.4` | m |
| `heightM` | number | 0.1 to 0.4 | `0.25` | m |
| `speedMps` | number | 0.2 to 1.5 | `0.8` | m/s |
| `accelMps2` | number | 1 to 10 | `4` | m/s2 |

### Signals

| Signal | Direction | Type | Unit | Range |
| --- | --- | --- | --- | --- |
| `extend` | command | BOOL |   |   |
| `extended` | sensor | BOOL |   |   |
| `retracted` | sensor | BOOL |   |   |

### Fault actions

`stuck`

## Diverter arm

`diverter-arm`

A plate hinged at the part position that lies along its own +x at rest (home). While divert is TRUE it swings towards its own +z (right) by angleDeg at degPerS, with a short ramp, and back otherwise; a box that travels along +x is deflected to the right. Settings: lengthM, heightM, angleDeg (15 to 35: a steeper arm stops boxes against it), degPerS. The default length 0.8 m at 35 degrees reaches only 0.46 m across, so a scene that needs a side belt sets a longer arm. Signals: divert, diverted, home (within 0.5 degrees of an end). Fault: stuck freezes the arm.

### Settings

| Setting | Kind | Range or values | Default | Unit |
| --- | --- | --- | --- | --- |
| `lengthM` | number | 0.4 to 1.2 | `0.8` | m |
| `heightM` | number | 0.1 to 0.4 | `0.25` | m |
| `angleDeg` | number | 15 to 35 | `35` | deg |
| `degPerS` | number | 30 to 180 | `90` | deg/s |

### Signals

| Signal | Direction | Type | Unit | Range |
| --- | --- | --- | --- | --- |
| `divert` | command | BOOL |   |   |
| `diverted` | sensor | BOOL |   |   |
| `home` | sensor | BOOL |   |   |

### Fault actions

`stuck`

## Stop blade

`stop-blade`

A plate across a belt at the part position (the centre of the belt surface). It takes 0.4 s to travel; extended and retracted report the limits. Signals: extend, extended, retracted. Fault: stuck.

### Settings

| Setting | Kind | Range or values | Default | Unit |
| --- | --- | --- | --- | --- |
| `widthM` | number | 0.2 to 1 | `0.6` | m |
| `heightM` | number | 0.1 to 0.6 | `0.3` | m |

### Signals

| Signal | Direction | Type | Unit | Range |
| --- | --- | --- | --- | --- |
| `extend` | command | BOOL |   |   |
| `extended` | sensor | BOOL |   |   |
| `retracted` | sensor | BOOL |   |   |

### Fault actions

`stuck`

## Aligner

`aligner`

Two guides at the sides of a belt, at the part position (the centre of the belt surface), lengthM long. Open, they sit at widthM apart; align TRUE closes them to gapM in 0.4 s and releasing it opens them again. A skewed box between the guides is squared to the belt axis when gapM is close to its width. gapM wider than widthM closes to widthM. aligned and open report the two limits. Signals: align, aligned, open. Fault: stuck (the guides hold where they are).

### Settings

| Setting | Kind | Range or values | Default | Unit |
| --- | --- | --- | --- | --- |
| `widthM` | number | 0.4 to 1 | `0.7` | m |
| `gapM` | number | 0.2 to 0.6 | `0.35` | m |
| `lengthM` | number | 0.2 to 0.8 | `0.4` | m |

### Signals

| Signal | Direction | Type | Unit | Range |
| --- | --- | --- | --- | --- |
| `align` | command | BOOL |   |   |
| `aligned` | sensor | BOOL |   |   |
| `open` | sensor | BOOL |   |   |

### Fault actions

`stuck`

## Chute

`chute`

A fixed plate lengthM by widthM, tilted tiltDeg (5 to 35) so that items slide along +x, down from the in landing at the high end to the out landing at the low end. Its position is the centre of the top surface. Friction is low (0.2), so an item accelerates under gravity; the plate has no sides, and nothing slows the item. It has no signals and no faults.

### Settings

| Setting | Kind | Range or values | Default | Unit |
| --- | --- | --- | --- | --- |
| `lengthM` | number | 0.4 to 2 | `1` | m |
| `widthM` | number | 0.4 to 1 | `0.6` | m |
| `tiltDeg` | number | 5 to 35 | `20` | deg |

### Signals

None.

### Fault actions

None.

{/* <<< END GENERATED: plant/parts/flow <<< */}

This page is generated: to change it, change its source and run `bun run docs:generate`.
