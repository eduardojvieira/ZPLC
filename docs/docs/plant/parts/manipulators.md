---
title: "Plant parts: manipulators"
sidebar_label: "Manipulators"
description: "The settings, signals and fault actions of each part of this family: two-axis pick and place and three-axis gantry."
tags: [reference, generated]
toc_max_heading_level: 2
---

# Plant parts: manipulators

{/* >>> GENERATED (tools/docs/plant-parts-reference.ts): plant/parts/manipulators. Do not edit. >>> */}

A signal name on a plant is the name given to the part, a dot and the signal listed here.

## Two-axis pick and place

`pick-place`

A two-axis manipulator with a vacuum or clamp gripper (setting gripper). X runs along the part, Y is up. Its position is the floor point under the pad at axis position 0; the pad bottom is at the part height plus the Y position. Digital variant: hold-to-move commands (xPlus, xMinus, yPlus, yMinus) and limit sensors (xAtMin, xAtMax, yAtMin, yAtMax); both directions together do not move. Numeric variant: setpoints (xSet, ySet) and positions (xPos, yPos) in metres, clamped to the stroke. Both variants have grip (vacuum on or jaws close) and gripped. A grip on a moving item misses, and an item above maxLoadKg is never held. Faults: stuckX, stuckY, gripFail, dropLoad, grippedStuckOn, grippedStuckOff. Facts: picked, placed and drops per part (picked\:Name, placed\:Name, drops\:Name) and the axis positions (axis\:Name\:x, axis\:Name\:y) in metres, rounded to 0.001.

### Settings

| Setting | Kind | Range or values | Default | Unit |
| --- | --- | --- | --- | --- |
| `variant` | enum | `digital`, `numeric` | `digital` |   |
| `gripper` | enum | `vacuum`, `clamp` | `vacuum` |   |
| `strokeXM` | number | 0.4 to 3 | `1.2` | m |
| `strokeYM` | number | 0.2 to 1.2 | `0.5` | m |
| `speedMps` | number | 0.1 to 2 | `0.8` | m/s |
| `accelMps2` | number | 0.5 to 10 | `3` | m/s2 |
| `maxLoadKg` | number | 1 to 25 | `5` | kg |

### Signals

| Signal | Direction | Type | Unit | Range |
| --- | --- | --- | --- | --- |
| `xPlus` | command | BOOL |   |   |
| `xMinus` | command | BOOL |   |   |
| `yPlus` | command | BOOL |   |   |
| `yMinus` | command | BOOL |   |   |
| `xAtMin` | sensor | BOOL |   |   |
| `xAtMax` | sensor | BOOL |   |   |
| `yAtMin` | sensor | BOOL |   |   |
| `yAtMax` | sensor | BOOL |   |   |
| `grip` | command | BOOL |   |   |
| `gripped` | sensor | BOOL |   |   |

### Fault actions

`stuckX`, `stuckY`, `gripFail`, `dropLoad`, `grippedStuckOn`, `grippedStuckOff`

### Variants

| Setting | Value | Signals |
| --- | --- | --- |
| `variant` | `numeric` | xSet REAL, ySet REAL, xPos REAL, yPos REAL, grip BOOL, gripped BOOL |

### Equations

Per axis and plant step dt = 0.005 s: the velocity moves toward the target velocity by at most accel * dt, then p = p + v * dt, clamped to 0..stroke (v = 0 at a stop). Jog: target velocity is the held direction times speed. Setpoint: the axis brakes when the remaining distance is at most v * v / (2 * accel), and snaps to the setpoint within 0.5 mm. A stuck axis does not move.

## Three-axis gantry

`gantry`

A three-axis manipulator with a vacuum or clamp gripper (setting gripper). X runs along the part, Y is up, Z runs across it. Its position is the floor point under the pad at axis position 0; the pad bottom is at the part height plus the Y position. Digital variant: hold-to-move commands (xPlus, xMinus, yPlus, yMinus) and limit sensors (xAtMin, xAtMax, yAtMin, yAtMax); both directions together do not move. Numeric variant: setpoints (xSet, ySet) and positions (xPos, yPos) in metres, clamped to the stroke. Both variants have grip (vacuum on or jaws close) and gripped. A grip on a moving item misses, and an item above maxLoadKg is never held. Faults: stuckX, stuckY, stuckZ, gripFail, dropLoad, grippedStuckOn, grippedStuckOff. Facts: picked, placed and drops per part (picked\:Name, placed\:Name, drops\:Name) and the axis positions (axis\:Name\:x, axis\:Name\:y, axis\:Name\:z) in metres, rounded to 0.001.

### Settings

| Setting | Kind | Range or values | Default | Unit |
| --- | --- | --- | --- | --- |
| `variant` | enum | `digital`, `numeric` | `digital` |   |
| `gripper` | enum | `vacuum`, `clamp` | `vacuum` |   |
| `strokeXM` | number | 0.4 to 3 | `1.2` | m |
| `strokeYM` | number | 0.2 to 1.2 | `0.5` | m |
| `strokeZM` | number | 0.4 to 3 | `1` | m |
| `speedMps` | number | 0.1 to 2 | `0.8` | m/s |
| `accelMps2` | number | 0.5 to 10 | `3` | m/s2 |
| `maxLoadKg` | number | 1 to 25 | `5` | kg |

### Signals

| Signal | Direction | Type | Unit | Range |
| --- | --- | --- | --- | --- |
| `xPlus` | command | BOOL |   |   |
| `xMinus` | command | BOOL |   |   |
| `yPlus` | command | BOOL |   |   |
| `yMinus` | command | BOOL |   |   |
| `zPlus` | command | BOOL |   |   |
| `zMinus` | command | BOOL |   |   |
| `xAtMin` | sensor | BOOL |   |   |
| `xAtMax` | sensor | BOOL |   |   |
| `yAtMin` | sensor | BOOL |   |   |
| `yAtMax` | sensor | BOOL |   |   |
| `zAtMin` | sensor | BOOL |   |   |
| `zAtMax` | sensor | BOOL |   |   |
| `grip` | command | BOOL |   |   |
| `gripped` | sensor | BOOL |   |   |

### Fault actions

`stuckX`, `stuckY`, `stuckZ`, `gripFail`, `dropLoad`, `grippedStuckOn`, `grippedStuckOff`

### Variants

| Setting | Value | Signals |
| --- | --- | --- |
| `variant` | `numeric` | xSet REAL, ySet REAL, zSet REAL, xPos REAL, yPos REAL, zPos REAL, grip BOOL, gripped BOOL |

### Equations

Per axis and plant step dt = 0.005 s: the velocity moves toward the target velocity by at most accel * dt, then p = p + v * dt, clamped to 0..stroke (v = 0 at a stop). Jog: target velocity is the held direction times speed. Setpoint: the axis brakes when the remaining distance is at most v * v / (2 * accel), and snaps to the setpoint within 0.5 mm. A stuck axis does not move.

{/* <<< END GENERATED: plant/parts/manipulators <<< */}

This page is generated: to change it, change its source and run `bun run docs:generate`.
