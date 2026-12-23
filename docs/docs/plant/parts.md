---
title: "Plant parts reference"
sidebar_label: "Every part"
description: "Every part of the plant catalogue, by family, with a link to its settings, signals and fault actions."
tags: [reference, generated]
---

import Link from '@docusaurus/Link';

export const Section = (props) => <Link {...props} style={{ scrollMarginTop: '6rem' }} />;

# Plant parts reference

{/* >>> GENERATED (tools/docs/plant-parts-reference.ts): plant/parts. Do not edit. >>> */}

Every part of the plant catalogue, by family. Choose a part to read its settings, signals and fault actions on the page of its family.

## Items

| Part | Identifier | In short |
| --- | --- | --- |
| <Section id="box" to="/docs/plant/parts/items#box">Box</Section> | `box` | A 0.4 by 0.3 m box with a chosen height and mass, and an optional code 1 to 9 (0 means none). |
| <Section id="workpiece" to="/docs/plant/parts/items#workpiece">Workpiece</Section> | `workpiece` | A 0.2 by 0.2 m block, 0.1 m high, in red or blue, plastic or metal, with an optional code 1 to 9 (0 means none) and a chosen mass. |
| <Section id="pallet" to="/docs/plant/parts/items#pallet">Pallet</Section> | `pallet` | A 1.2 by 0.8 m pallet, 0.144 m high, 25 kg. |
| <Section id="crate" to="/docs/plant/parts/items#crate">Crate</Section> | `crate` | A stackable open crate, 0.8 by 0.6 m and 0.25 m high, 4 kg: a floor and four 0.02 m walls in one rigid body. |
| <Section id="lid" to="/docs/plant/parts/items#lid">Lid</Section> | `lid` | A 0.4 by 0.3 m lid, 0.04 m high, with a chosen mass. |
| <Section id="base" to="/docs/plant/parts/items#base">Base</Section> | `base` | A 0.4 by 0.3 m base, 0.15 m high, with a chosen mass. |

## Sources

| Part | Identifier | In short |
| --- | --- | --- |
| <Section id="item-emitter" to="/docs/plant/parts/sources#item-emitter">Item emitter</Section> | `emitter` | Emits one item on each rising edge of its signal, and by itself every intervalMs when that is above zero (random mode, seeded). |
| <Section id="item-remover" to="/docs/plant/parts/sources#item-remover">Item remover</Section> | `remover` | A volume that removes every item whose centre enters it and counts them as delivered. |

## Conveyors

| Part | Identifier | In short |
| --- | --- | --- |
| <Section id="belt-conveyor" to="/docs/plant/parts/conveyors#belt-conveyor">Belt conveyor</Section> | `belt` | Carries items along a straight line. |
| <Section id="roller-conveyor" to="/docs/plant/parts/conveyors#roller-conveyor">Roller conveyor</Section> | `roller` | Carries items along a straight line, as a belt does; the rollers are only drawn. |
| <Section id="curved-conveyor" to="/docs/plant/parts/conveyors#curved-conveyor">Curved conveyor</Section> | `curved` | A quarter-turn conveyor with the given centreline radius. |
| <Section id="chain-transfer" to="/docs/plant/parts/conveyors#chain-transfer">Chain transfer</Section> | `chain-transfer` | Carries items along a belt line and, raised, moves them to either side. |
| <Section id="turntable" to="/docs/plant/parts/conveyors#turntable">Turntable</Section> | `turntable` | Turns an item to the left, the centre or the right and sends it on. |
| <Section id="lift" to="/docs/plant/parts/conveyors#lift">Lift</Section> | `lift` | A platform with a belt surface that travels vertically between levels. |

## Flow

| Part | Identifier | In short |
| --- | --- | --- |
| <Section id="pusher" to="/docs/plant/parts/flow#pusher">Pusher</Section> | `pusher` | A plate that pushes items sideways. |
| <Section id="diverter-arm" to="/docs/plant/parts/flow#diverter-arm">Diverter arm</Section> | `diverter-arm` | A hinged plate that turns the boxes of a belt to the right. |
| <Section id="stop-blade" to="/docs/plant/parts/flow#stop-blade">Stop blade</Section> | `stop-blade` | Rises across a belt to hold the items that arrive. |
| <Section id="aligner" to="/docs/plant/parts/flow#aligner">Aligner</Section> | `aligner` | Two guides at the sides of a belt, at the part position (the centre of the belt surface), lengthM long. |
| <Section id="chute" to="/docs/plant/parts/flow#chute">Chute</Section> | `chute` | A fixed plate lengthM by widthM, tilted tiltDeg (5 to 35) so that items slide along +x, down from the in landing at the high end to the out landing at the low end. |

## Sensors

| Part | Identifier | In short |
| --- | --- | --- |
| <Section id="diffuse-optical-sensor" to="/docs/plant/parts/sensors#diffuse-optical-sensor">Diffuse optical sensor</Section> | `sensor-diffuse` | Detects any item that enters its beam. |
| <Section id="retro-reflective-optical-sensor" to="/docs/plant/parts/sensors#retro-reflective-optical-sensor">Retro-reflective optical sensor</Section> | `sensor-retro` | A beam to a reflector rangeM away; detects an item that breaks the beam. |
| <Section id="inductive-sensor" to="/docs/plant/parts/sensors#inductive-sensor">Inductive sensor</Section> | `sensor-inductive` | Detects metal items only; plastic items, boxes and pallets pass unseen. |
| <Section id="capacitive-sensor" to="/docs/plant/parts/sensors#capacitive-sensor">Capacitive sensor</Section> | `sensor-capacitive` | Detects any item or pallet, metal or not. |
| <Section id="colour-sensor" to="/docs/plant/parts/sensors#colour-sensor">Colour sensor</Section> | `sensor-colour` | Teach-in colour sensor: detect is TRUE for any item in its beam, match is TRUE when that item has the colour set in target (red or blue); an item without a colour never matches. |
| <Section id="light-array" to="/docs/plant/parts/sensors#light-array">Light array</Section> | `light-array` | Measures the height of the items that cross its row of beams. |
| <Section id="scale" to="/docs/plant/parts/sensors#scale">Scale</Section> | `scale` | A static scale: it adds the masses of the items and pallets whose centre is inside its weighing volume (lengthM along the part, widthM across, heightM up from the part). |
| <Section id="vision-sensor" to="/docs/plant/parts/sensors#vision-sensor">Vision sensor</Section> | `vision-sensor` | Reads the identity of the item in view as a code, not an image. |
| <Section id="limit-switch" to="/docs/plant/parts/sensors#limit-switch">Limit switch</Section> | `limit-switch` | Tells that an item is at its lever, without stopping it. |

## Panel

| Part | Identifier | In short |
| --- | --- | --- |
| <Section id="push-button" to="/docs/plant/parts/panel#push-button">Push button</Section> | `push-button` | A button a person presses in the 3D view or by script. |
| <Section id="indicator-light" to="/docs/plant/parts/panel#indicator-light">Indicator light</Section> | `indicator-light` | A light the program switches on. |
| <Section id="selector-switch" to="/docs/plant/parts/panel#selector-switch">Selector switch</Section> | `selector-switch` | A rotary selector with 2 to 4 positions. |
| <Section id="emergency-stop" to="/docs/plant/parts/panel#emergency-stop">Emergency stop</Section> | `emergency-stop` | A latching mushroom button. |
| <Section id="potentiometer" to="/docs/plant/parts/panel#potentiometer">Potentiometer</Section> | `potentiometer` | A knob a person turns between min and max. |
| <Section id="stack-light" to="/docs/plant/parts/panel#stack-light">Stack light</Section> | `stack-light` | A three-lamp tower the program lights. |
| <Section id="numeric-display" to="/docs/plant/parts/panel#numeric-display">Numeric display</Section> | `numeric-display` | A display that shows a number the program sends, clamped to its range, with its decimals and unit. |

## Process

| Part | Identifier | In short |
| --- | --- | --- |
| <Section id="tank" to="/docs/plant/parts/process#tank">Tank</Section> | `tank` | A tank filled through an inlet valve and drained by gravity through an outlet valve. |

## Manipulators

| Part | Identifier | In short |
| --- | --- | --- |
| <Section id="two-axis-pick-and-place" to="/docs/plant/parts/manipulators#two-axis-pick-and-place">Two-axis pick and place</Section> | `pick-place` | A two-axis manipulator with a vacuum or clamp gripper (setting gripper). |
| <Section id="three-axis-gantry" to="/docs/plant/parts/manipulators#three-axis-gantry">Three-axis gantry</Section> | `gantry` | A three-axis manipulator with a vacuum or clamp gripper (setting gripper). |

## Stations

| Part | Identifier | In short |
| --- | --- | --- |
| <Section id="layer-palletizer" to="/docs/plant/parts/stations#layer-palletizer">Layer palletizer</Section> | `layer-palletizer` | A station that squares boxes into a layer, lifts the whole layer with a clamp head and sets it on a pallet. |
| <Section id="stacker-crane" to="/docs/plant/parts/stations#stacker-crane">Stacker crane</Section> | `stacker-crane` | A crane that stores boxes in a rack and takes them out again. |
| <Section id="machining-centre" to="/docs/plant/parts/stations#machining-centre">Machining centre</Section> | `machining-centre` | A station that turns a workpiece into a lid or a base. |

{/* <<< END GENERATED: plant/parts <<< */}

This page is generated: to change it, change its source and run `bun run docs:generate`.
