---
title: "Plant parts: process"
sidebar_label: "Process"
description: "The settings, signals and fault actions of each part of this family: tank."
tags: [reference, generated]
toc_max_heading_level: 2
---

# Plant parts: process

{/* >>> GENERATED (tools/docs/plant-parts-reference.ts): plant/parts/process. Do not edit. >>> */}

A signal name on a plant is the name given to the part, a dot and the signal listed here.

## Tank

`tank`

A tank filled through an inlet valve and drained by gravity through an outlet valve. The digital variant has on/off valves (fill, drain) and two level switches (levelLow, levelHigh); the numeric variant has proportional valves (fill, drain, 0 to 100 %) and meters (level in m, flowIn and flowOut in L/s). Facts: level, volume, spilledL, highs, inBand. Faults: inletStuck, outletStuck, levelStuck, leak. It is a numeric model, not a fluid simulation; the equations are listed below.

### Settings

| Setting | Kind | Range or values | Default | Unit |
| --- | --- | --- | --- | --- |
| `variant` | enum | `digital`, `numeric` | `numeric` |   |
| `widthM` | number | 0.2 to 2 | `0.4` | m |
| `depthM` | number | 0.2 to 2 | `0.25` | m |
| `heightM` | number | 0.3 to 2 | `1` | m |
| `initialFraction` | number | 0 to 1 | `0` |   |
| `inletMaxLps` | number | 1 to 50 | `20` | L/s |
| `outletCoef` | number | 1 to 50 | `12` | L/s per square root of m |
| `valveTauS` | number | 0 to 5 | `0.5` | s |
| `highFraction` | number | 0.5 to 1 | `0.8` |   |
| `lowFraction` | number | 0 to 0.5 | `0.2` |   |
| `bandLow` | number | 0 to 1 | `0` |   |
| `bandHigh` | number | 0 to 1 | `1` |   |
| `leakLps` | number | 0 to 10 | `1` | L/s |

### Signals

| Signal | Direction | Type | Unit | Range |
| --- | --- | --- | --- | --- |
| `fill` | command | REAL | % | 0 to 100 |
| `drain` | command | REAL | % | 0 to 100 |
| `level` | sensor | REAL | m | 0 to 1 |
| `flowIn` | sensor | REAL | L/s | 0 to 20 |
| `flowOut` | sensor | REAL | L/s | 0 to 12 |

### Fault actions

`inletStuck`, `outletStuck`, `levelStuck`, `leak`

### Variants

| Setting | Value | Signals |
| --- | --- | --- |
| `variant` | `digital` | fill BOOL, drain BOOL, levelLow BOOL, levelHigh BOOL |

### Equations

State: level h (m), valve openings uIn and uOut (0 to 1), spilled volume (L). Area A = widthM * depthM (m2); step dt = 0.005 s. Per step, in order: (1) valve target: digital TRUE is 1 and FALSE is 0, numeric is clamp(value, 0, 100) / 100; a stuck valve keeps its opening. (2) First-order valve lag: u = target if valveTauS &lt;= dt, else u = u + (target - u) * dt / valveTauS. (3) Flows in L/s: qIn = inletMaxLps * uIn; gravity discharge (Torricelli) qOut = outletCoef * uOut * sqrt(h); with the leak fault a constant leakLps also leaves. (4) Level: h = h + (qIn - qOut - qLeak) * dt / (1000 * A), never below 0. (5) Overflow: if h > heightM then spilled = spilled + (h - heightM) * 1000 * A and h = heightM. The square root is Newton iteration with + - * / only (40 iterations, seed (1 + h) / 2), so a run is bit for bit repeatable. At full opening a tank empties in finite time 2 * sqrt(h0) * 1000 * A / outletCoef.

{/* <<< END GENERATED: plant/parts/process <<< */}

This page is generated: to change it, change its source and run `bun run docs:generate`.
