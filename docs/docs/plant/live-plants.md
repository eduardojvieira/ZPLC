---
id: live-plants
title: 'Live plants'
sidebar_label: 'Live plants'
description: 'The motor, the conveyor, the tank and the crossing of the lessons, running in closed loop with your program.'
tags: [plant, lessons]
---

# Live plants

This page is about the four plants that lessons of the course use, drawn as schematics; [Lesson plants](../learn/plants.md) says which lesson uses each one, and the machines with a 3D view are the [scenes](./scenes.md).

The plant document shows the **Live plant**: the motor, the conveyor, the tank or the pedestrian crossing of a lesson, running in closed loop with the simulated program. Each of the four is drawn as a two-dimensional schematic. It reads the outputs of the program and drives the sensors the program reads as inputs, once per scan: the plant is stepped by the scan counter and never by a clock, so it follows the program and not the refresh rate of the window.

A plant is bound to the program by an explicit mapping, a data file `plant-map.json` that every lesson naming a plant ships next to its starter. No signal is found by guessing a variable name. The faceplate, the panel that lists the inputs and outputs of the program ([Live I/O](../ide/run-and-watch.md#live-io)), sits under the plant, so you operate an input and see the plant react.

A mapping in schema 2 types every signal: `{"schemaVersion": 2, "target": {"plant": "motor-v1"}, "signals": {"command": {"direction": "command", "type": "BOOL", "point": "Motor.Cmd"}}}`. The `target` names a 2.0 plant or a scene (`{"scene": "<id>"}`). A signal has a `direction` (`command`: program to plant; `sensor`: plant to program), a `type` (`BOOL`, `INT` for the 16-bit integer, or `REAL`) and the program `point` (`Program.Name`). An `INT` or `REAL` signal also has a `range` with its scaling, in the same shape as the analog channels of a board description: `raw_min`, `raw_max` (the program variable), `eng_min`, `eng_max` and `unit` (the plant value). A `BOOL` signal has no range. Binding checks every signal against the I/O map of the program: a point the program does not declare, or a `BOOL` signal on a numeric variable (or the reverse), is reported as a located message. Mappings in schema 1 (`reads` and `drives`) keep loading unchanged and are read as `BOOL` signals. A map that targets a scene (`{"scene": "<name>"}`) is checked against the signals that scene declares while the plant map is open in the editor: a signal the scene does not have, a signal bound to no program point, a type mismatch or a missing scaling is listed in the **Problems** tab under **Plant**, and activating it opens the row of its signal.

The plant has no run controls of its own: **Run** and **Pause** of the command bar drive the program and the plant together. **Reset plant** and the fault actions are buttons, so the keyboard reaches all of them. The fault actions are: stall the motor; jam the belt and make the next part metal; fail the pump; a pedestrian presses the button and block the crossing. Every lamp of the drawing is a glyph and a word, never a colour alone, and nothing glows or pulses. The text equivalent of the state is the accessible name of the drawing and is announced when the situation changes, not on every scan.

The plant is deterministic: it uses integer arithmetic in permille with a fixed step, and no clock, random number or floating point, so the same program and input script give the same trace on every platform. The live plant is the same model the scenario grader runs (a motor is at speed from 1000 permille, a tank starts at 200, a belt jams by itself once a part reaches the transfer, and every part at the classifier reads as metal), so a program that behaves in the live panel passes its check; the fault actions are the only addition, and they change nothing until you press one. The recorded run of a scenario is still under **Replay of a recorded run**, which says it is a replay of a recorded native POSIX host run.

Evidence level: host, native POSIX simulation, not hardware. `packages/zplc-ide/src/plants/plantEngine.test.ts` covers each plant and the golden traces, and journey 51 of `bun run test:journeys` runs the motor lesson in the real application with the keyboard alone. The golden traces are the same on Linux, macOS (arm64) and Windows (x64) (IDE tests of the nightly run 51067437015 of 2026-12-22, commit `28f2cc76d`).
