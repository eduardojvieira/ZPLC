---
title: "Plant parts: conveyors"
sidebar_label: "Conveyors"
description: "The settings, signals and fault actions of each part of this family: belt conveyor, roller conveyor, curved conveyor, chain transfer, turntable, and lift."
tags: [reference, generated]
toc_max_heading_level: 2
---

# Plant parts: conveyors

{/* >>> GENERATED (tools/docs/plant-parts-reference.ts): plant/parts/conveyors. Do not edit. >>> */}

A signal name on a plant is the name given to the part, a dot and the signal listed here.

## Belt conveyor

`belt`

A belt conveyor. Its position is the centre of the top surface; it runs along +x. Signals: run, runReverse.

### Settings

| Setting | Kind | Range or values | Default | Unit |
| --- | --- | --- | --- | --- |
| `length` | number | 0.5 to 8 | `2` | m |
| `width` | number | 0.4 to 0.8 | `0.6` | m |
| `speedMps` | number | 0.1 to 1 | `0.5` | m/s |
| `accelMps2` | number | 0.1 to 5 | `1` | m/s2 |
| `allowReverse` | boolean |   | `false` |   |

### Signals

| Signal | Direction | Type | Unit | Range |
| --- | --- | --- | --- | --- |
| `run` | command | BOOL |   |   |

### Fault actions

`stall`, `jam`

## Roller conveyor

`roller`

A roller conveyor. It moves items like a belt; the rollers are decoration. Signals: run, runReverse.

### Settings

| Setting | Kind | Range or values | Default | Unit |
| --- | --- | --- | --- | --- |
| `length` | number | 0.5 to 8 | `2` | m |
| `width` | number | 0.4 to 0.8 | `0.6` | m |
| `speedMps` | number | 0.1 to 1 | `0.5` | m/s |
| `accelMps2` | number | 0.1 to 5 | `1` | m/s2 |
| `allowReverse` | boolean |   | `false` |   |

### Signals

| Signal | Direction | Type | Unit | Range |
| --- | --- | --- | --- | --- |
| `run` | command | BOOL |   |   |

### Fault actions

`stall`, `jam`

## Curved conveyor

`curved`

A quarter-turn conveyor with the given centreline radius. Items travel at the catalogue speed along the centreline.

### Settings

| Setting | Kind | Range or values | Default | Unit |
| --- | --- | --- | --- | --- |
| `radius` | number | 0.5 to 3 | `1` | m |
| `hand` | enum | `right`, `left` | `right` |   |
| `width` | number | 0.4 to 0.8 | `0.6` | m |
| `speedMps` | number | 0.1 to 1 | `0.5` | m/s |
| `accelMps2` | number | 0.1 to 5 | `1` | m/s2 |
| `allowReverse` | boolean |   | `false` |   |

### Signals

| Signal | Direction | Type | Unit | Range |
| --- | --- | --- | --- | --- |
| `run` | command | BOOL |   |   |

### Fault actions

`stall`, `jam`

## Chain transfer

`chain-transfer`

A module in a belt line. Its position is the centre of the top surface when lowered. Lowered, it moves items along +x like a belt (run, runReverse when reverse is allowed). With lift TRUE it rises liftM over liftTravelMs (0.4 s by default); raised, it moves items sideways: moveRight along +z, moveLeft along -z. The surface stops before it changes direction, and commands in conflict (run with lift, moveLeft with moveRight) do nothing. Signals: lift, run, runReverse, moveRight, moveLeft, raised, lowered. Faults: liftStuck, stall, jam.

### Settings

| Setting | Kind | Range or values | Default | Unit |
| --- | --- | --- | --- | --- |
| `lengthM` | number | 0.4 to 2 | `0.8` | m |
| `widthM` | number | 0.4 to 0.8 | `0.6` | m |
| `liftM` | number | 0.02 to 0.2 | `0.05` | m |
| `liftTravelMs` | number | 100 to 2000 | `400` | ms |
| `speedMps` | number | 0.1 to 1 | `0.5` | m/s |
| `accelMps2` | number | 0.1 to 5 | `1` | m/s2 |
| `allowReverse` | boolean |   | `false` |   |

### Signals

| Signal | Direction | Type | Unit | Range |
| --- | --- | --- | --- | --- |
| `lift` | command | BOOL |   |   |
| `run` | command | BOOL |   |   |
| `moveRight` | command | BOOL |   |   |
| `moveLeft` | command | BOOL |   |   |
| `raised` | sensor | BOOL |   |   |
| `lowered` | sensor | BOOL |   |   |

### Fault actions

`liftStuck`, `stall`, `jam`

## Turntable

`turntable`

A square platform whose position is the centre of its top surface. It turns about its vertical axis to three positions: centre, left (towards -z) and right (towards +z, the side of a belt's right edge), and its surface carries items along its own +x. toLeft or toRight chooses the position, neither returns to the centre, both hold the angle. The surface stops before the platform turns and starts again once it has arrived, so run can stay TRUE. Contradictory commands do nothing. Angles use a table in steps of 0.25 degrees. Signals: run, runReverse, toLeft, toRight, atCentre, atLeft, atRight (within 0.5 degrees). Faults: stall, turnStuck, jam.

### Settings

| Setting | Kind | Range or values | Default | Unit |
| --- | --- | --- | --- | --- |
| `sizeM` | number | 0.6 to 1.2 | `0.9` | m |
| `speedMps` | number | 0.1 to 1 | `0.5` | m/s |
| `accelMps2` | number | 0.1 to 5 | `1` | m/s2 |
| `angleDeg` | number | 30 to 90 | `90` | deg |
| `degPerS` | number | 30 to 120 | `90` | deg/s |
| `allowReverse` | boolean |   | `false` |   |

### Signals

| Signal | Direction | Type | Unit | Range |
| --- | --- | --- | --- | --- |
| `run` | command | BOOL |   |   |
| `toLeft` | command | BOOL |   |   |
| `toRight` | command | BOOL |   |   |
| `atCentre` | sensor | BOOL |   |   |
| `atLeft` | sensor | BOOL |   |   |
| `atRight` | sensor | BOOL |   |   |

### Fault actions

`stall`, `turnStuck`, `jam`

## Lift

`lift`

A platform with a belt surface that travels vertically between levels. Its position is the centre of the top surface at level 1, the lowest; level K is (K - 1) times levelPitchM above it, for levels 2 to 4. up TRUE moves it up and down TRUE moves it down at travelSpeedMps with accelMps2; both or neither hold it, and it stops at the ends. The surface carries items along its own +x (right is +z): run, and runReverse when reverse is allowed, at speedMps. atLevelK is TRUE within 0.01 m of level K once the platform moves at 0.02 m/s or less. It has in and out landings at every level (in1 to inN, out1 to outN). The setting lengthM and widthM size the platform. Do not confuse it with the chain transfer, whose lift signal raises a short module; here the commands are up and down. The plant inhibits nothing: a platform that travels while its surface runs may lose its load. Facts: axis\:Name\:y, the height above level 1 in metres. Faults: stuck, stall, levelStuckOff.

### Settings

| Setting | Kind | Range or values | Default | Unit |
| --- | --- | --- | --- | --- |
| `levels` | number | 2 to 4 | `2` |   |
| `levelPitchM` | number | 0.3 to 1.5 | `0.6` | m |
| `lengthM` | number | 0.8 to 1.6 | `1` | m |
| `widthM` | number | 0.5 to 1 | `0.7` | m |
| `speedMps` | number | 0.1 to 1 | `0.5` | m/s |
| `travelSpeedMps` | number | 0.1 to 1 | `0.4` | m/s |
| `accelMps2` | number | 0.1 to 3 | `0.8` | m/s2 |
| `allowReverse` | boolean |   | `false` |   |

### Signals

| Signal | Direction | Type | Unit | Range |
| --- | --- | --- | --- | --- |
| `up` | command | BOOL |   |   |
| `down` | command | BOOL |   |   |
| `run` | command | BOOL |   |   |
| `atLevel1` | sensor | BOOL |   |   |
| `atLevel2` | sensor | BOOL |   |   |

### Fault actions

`stuck`, `stall`, `levelStuckOff`

{/* <<< END GENERATED: plant/parts/conveyors <<< */}

This page is generated: to change it, change its source and run `bun run docs:generate`.
