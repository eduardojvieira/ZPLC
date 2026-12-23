---
title: "Plant parts: stations"
sidebar_label: "Stations"
description: "The settings, signals and fault actions of each part of this family: layer palletizer, stacker crane, and machining centre."
tags: [reference, generated]
toc_max_heading_level: 2
---

# Plant parts: stations

{/* >>> GENERATED (tools/docs/plant-parts-reference.ts): plant/parts/stations. Do not edit. >>> */}

A signal name on a plant is the name given to the part, a dot and the signal listed here.

## Layer palletizer

`layer-palletizer`

A station that squares boxes into a layer, lifts the whole layer with a clamp head and sets it on a pallet. Axes follow the world: X is the transfer along the part (local +x), Y is up. The part position is the floor point under the head at home, which is the centre of the forming zone; the pad bottom is at the part height plus the Y position. The forming zone is columns x 0.4 m by rows x 0.3 m; fixed plates close it at +x and -z, and the squaring pusher closes +z (it takes 0.4 s); boxes arrive from a belt at -x (snap point infeed). The pad is as large as the zone. Place the pallet centre at strokeXM along the part. The clamp closes in 0.3 s and takes up to columns x rows boxes at rest within 0.25 m under the pad; the layer is taken only if its total mass is at most maxLoadKg. layerReady is TRUE when exactly columns x rows boxes lie at rest in the zone. Variant digital: xPlus, xMinus, yPlus, yMinus (hold to move) and the limit sensors xAtMin, xAtMax, yAtMin, yAtMax; variant numeric: xSet, ySet and xPos, yPos in metres. Both: square, squared, layerReady, grip, gripped. Facts: picked, placed and drops count boxes; axis:&lt;Name>\:x and axis:&lt;Name>\:y are positions in metres. Faults: stuckX, stuckY, squareStuck, gripFail, dropLoad, grippedStuckOn, grippedStuckOff, layerReadyStuckOff. The axes start at 0, with the head at its lowest: raise it first.

### Settings

| Setting | Kind | Range or values | Default | Unit |
| --- | --- | --- | --- | --- |
| `variant` | enum | `digital`, `numeric` | `digital` |   |
| `strokeXM` | number | 0.8 to 3 | `1.6` | m |
| `strokeYM` | number | 0.3 to 1.5 | `0.8` | m |
| `speedMps` | number | 0.1 to 2 | `0.8` | m/s |
| `accelMps2` | number | 0.5 to 10 | `3` | m/s2 |
| `columns` | number | 1 to 3 | `2` |   |
| `rows` | number | 1 to 3 | `2` |   |
| `maxLoadKg` | number | 5 to 60 | `40` | kg |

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
| `square` | command | BOOL |   |   |
| `squared` | sensor | BOOL |   |   |
| `layerReady` | sensor | BOOL |   |   |
| `grip` | command | BOOL |   |   |
| `gripped` | sensor | BOOL |   |   |

### Fault actions

`stuckX`, `stuckY`, `squareStuck`, `gripFail`, `dropLoad`, `grippedStuckOn`, `grippedStuckOff`, `layerReadyStuckOff`

### Variants

| Setting | Value | Signals |
| --- | --- | --- |
| `variant` | `numeric` | xSet REAL, ySet REAL, xPos REAL, yPos REAL, square BOOL, squared BOOL, layerReady BOOL, grip BOOL, gripped BOOL |

### Equations

Axis law per 5 ms step with a = accelMps2, v_max = speedMps: v moves toward the target velocity by at most a * dt; p = p + v * dt, clamped to 0..stroke. A set value brakes when \|d - v * dt\| &lt;= v * v / (2 * a), d = target - p. Pusher: travel t moves 0..400 ms at 1 ms per ms; squared when t = 400 ms.

## Stacker crane

`stacker-crane`

A crane that stores boxes in a rack and takes them out again. Axes follow the world: X runs along the aisle (local +x), Y is the mast, the fork moves across (local z) and a small raise axis lifts it by 0.06 m. The part position is the floor point under the crane at bay 0. The INT setpoint bay (0 to columns) sends X to bay x bayPitchM and the INT setpoint level (0 to levels) sends Y to level x levelPitchM; inPosition is TRUE when both are within 5 mm and at rest. Level 0 is the dock: levels start at 1 for the rack shelves. The fork top is 0.03 m under the shelf top of the addressed level, and 0.03 m over it while raise is TRUE (raised). Place the dock belts with their top 0.13 m over the part position, ending at the fork tip (snap points dockIn at -z and dockOut at +z). forkLeft extends the fork towards -z and forkRight towards +z (hold to extend, release to centre, both hold); forkCentre, forkAtLeft and forkAtRight report its place. The fork surface is a belt: beltRight runs it towards +z, beltLeft towards -z (both do nothing). The rack is on the +z side: column c (1 to columns) and level l (1 to levels) is a pair of rails, 0.24 m apart, whose tops are l x levelPitchM + 0.1 m over the part position; a box 0.3 m wide (x) and 0.4 m long (z) rests on both rails and the 0.16 m wide fork passes between them. Store: raise the fork loaded, extend it to the right, lower it, retract it. Retrieve: extend it lowered, raise it, retract it. X and Y stop while the fork is out (or the load is above maxLoadKg), and blocked counts each refused request once. The fork passes through the rails: extend it only at inPosition. loaded is TRUE while a box rests on the centre of the fork. Facts: stored:&lt;Name> counts the cells with a box at rest, cell:&lt;Name>:&lt;c>:&lt;l> is TRUE for each occupied cell, blocked:&lt;Name> counts refused requests and axis:&lt;Name>\:x, \:y and \:z are positions in metres (z is signed, 0 at the centre). Faults: stuckX, stuckY, forkStuck, loadedStuckOff, beltStall. Known limits: one rack, on one side, one box deep; the crane starts at bay 0, level 0, fork down.

### Settings

| Setting | Kind | Range or values | Default | Unit |
| --- | --- | --- | --- | --- |
| `columns` | number | 1 to 8 | `4` |   |
| `levels` | number | 1 to 4 | `3` |   |
| `bayPitchM` | number | 0.7 to 1.5 | `1` | m |
| `levelPitchM` | number | 0.4 to 1 | `0.6` | m |
| `forkStrokeM` | number | 0.6 to 1 | `0.8` | m |
| `speedXMps` | number | 0.2 to 1.5 | `1` | m/s |
| `speedYMps` | number | 0.2 to 1 | `0.5` | m/s |
| `forkSpeedMps` | number | 0.1 to 0.8 | `0.4` | m/s |
| `beltSpeedMps` | number | 0.1 to 0.8 | `0.4` | m/s |
| `accelMps2` | number | 0.5 to 3 | `1.5` | m/s2 |
| `maxLoadKg` | number | 5 to 30 | `10` | kg |

### Signals

| Signal | Direction | Type | Unit | Range |
| --- | --- | --- | --- | --- |
| `bay` | command | INT | bay | 0 to 4 |
| `level` | command | INT | level | 0 to 3 |
| `inPosition` | sensor | BOOL |   |   |
| `raise` | command | BOOL |   |   |
| `raised` | sensor | BOOL |   |   |
| `forkLeft` | command | BOOL |   |   |
| `forkRight` | command | BOOL |   |   |
| `forkCentre` | sensor | BOOL |   |   |
| `forkAtLeft` | sensor | BOOL |   |   |
| `forkAtRight` | sensor | BOOL |   |   |
| `beltLeft` | command | BOOL |   |   |
| `beltRight` | command | BOOL |   |   |
| `loaded` | sensor | BOOL |   |   |

### Fault actions

`stuckX`, `stuckY`, `forkStuck`, `loadedStuckOff`, `beltStall`

## Machining centre

`machining-centre`

A station that turns a workpiece into a lid or a base. Its position is the centre of the top surface of its integrated belt, which runs along +x while feed is TRUE; the chamber is lengthM by widthM, with a door at each end that rises in 0.4 s. A blank is a workpiece (an item with a colour and no tag; boxes, lids and bases are not blanks). ready is TRUE when exactly one blank lies at rest in the chamber and nothing else does, so stop the belt first. A rising edge of start while ready closes the doors and starts a cycle of cycleMs: the belt holds and busy is TRUE. At the end of the cycle the blank is removed and one product (a lid or a base, as product says, 1 kg) appears in its place at the chamber centre in the same step, the doors lower and done is TRUE until the product leaves the chamber or the next start. This swap is a model event, not physics: it changes what the item is, not where it is, as the level of a tank is a model; everything else is carried, blocked and pushed by the physics. A start while not ready only adds one to misfires. Limits: one blank at a time. Signals: feed, start, ready, busy, done, doorClosed. Facts: produced counts finished cycles; misfires counts refused start edges. Faults: doorStuck, cycleSlow, readyStuckOff, stall.

### Settings

| Setting | Kind | Range or values | Default | Unit |
| --- | --- | --- | --- | --- |
| `product` | enum | `lid`, `base` | `lid` |   |
| `cycleMs` | number | 1000 to 30000 | `4000` | ms |
| `lengthM` | number | 0.8 to 1.4 | `1` | m |
| `widthM` | number | 0.5 to 0.8 | `0.6` | m |
| `speedMps` | number | 0.2 to 1 | `0.5` | m/s |

### Signals

| Signal | Direction | Type | Unit | Range |
| --- | --- | --- | --- | --- |
| `feed` | command | BOOL |   |   |
| `start` | command | BOOL |   |   |
| `ready` | sensor | BOOL |   |   |
| `busy` | sensor | BOOL |   |   |
| `done` | sensor | BOOL |   |   |
| `doorClosed` | sensor | BOOL |   |   |

### Fault actions

`doorStuck`, `cycleSlow`, `readyStuckOff`, `stall`

{/* <<< END GENERATED: plant/parts/stations <<< */}

This page is generated: to change it, change its source and run `bun run docs:generate`.
