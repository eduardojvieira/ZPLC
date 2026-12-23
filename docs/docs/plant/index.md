---
title: 'The plant'
sidebar_label: 'The plant'
description: 'What the plant is and what it is not: a model of a machine that the program runs against, with one clock shared with the program.'
tags: [plant, simulation]
---

# The plant

A plant is a model of a small machine: belts, boxes, sensors, buttons and lights. Your program reads the sensors and buttons as inputs and writes the belts and lights as outputs. A plant lets you check a program against a machine before there is one.

## What the plant is

- **A document of the editor area, and an activity of the rail.** **Show the plant** opens the plant document beside the program, so you can see both at once, and the **Plant** activity of the rail lists its scene and its signals. The interface calls it "Plant". Where each control is: [The plant in the workbench](./workspace.md).
- **A model with one truth.** The plant core is a headless model. The live run, the graded run and the scenario tests all use that same core and the same signal map. Nothing is graded from pixels.
- **A model with a shared clock.** The plant and the program advance together. See [The plant clock](./clock.md).
- **Made of parts.** A scene lists parts from a fixed catalogue. See the [parts reference](./parts.md), the [scene file format](./scene-format.md) and the [shipped scenes](./scenes.md).

## What the plant is not

- **The 3D view is a view.** It draws what the plant core computed. It decides nothing, and a lesson can be completed and graded without it.
- **Not a controller.** The plant has no Run, Pause, Step or Reset of its own. The command bar is the only transport, and it drives the plant and the program together.
- **Not hardware evidence.** The plant is a model. A result in the plant does not say how a real machine, board or link behaves.

## The 3D view and its camera

The view opens with the whole scene in the panel, at any panel size. It keeps the viewing direction of the first camera of the scene, and chooses the target and the distance from the size of the scene and the shape of the panel. While you have not moved the camera, resizing the panel fits the scene again. Dragging, the arrow keys, plus and minus, and W, A, S and D move the camera yourself, and from then on a resize leaves it where it is. The **Camera** list chooses another saved camera, and that one keeps the framing its author gave it. **Fit scene** (also in the command palette, as "Fit scene") shows the whole scene again from the direction you are looking from. It only moves the camera: it does not touch the plant or the program. With no 3D view on screen, the command fits nothing and says why in **Output**.

## What the 3D view draws

- **States, with a cue other than colour.** A photoelectric sensor draws its beam: a fine dashed line while nothing is in it, a fine solid line with its output lamp lit while it detects. A running belt shows arrow marks that travel with the band, and a stopped belt shows none; with reduced motion the marks stay still. The head of a pressed push button sinks into its collar.
- **Names.** Point at a part to see its name and the names of its signals, with a box around it. Moving the keyboard focus to the control of a part under the view (a push button, a fault list) does the same.
- **Colours.** An item the lesson calls red is red and one it calls blue is blue, in the light and the dark modes. An item with no colour is cardboard. A base and a lid have colours of their own, and each part keeps its own colour. High contrast draws flat colours with outlines.
- **Quality.** **Low** draws plain colours, with no texture, no environment light and no shadow, for a machine that needs it. **Medium** and **High** draw textured materials (base colour, normal, roughness and metalness maps), light from an environment the application generates, soft shadows and a filmic tone curve; High raises the detail of the shadows and the textures. Every texture ships inside the application: nothing is downloaded. **Automatic** (Preferences, **Quality of the 3D plant**) measures how fast your machine draws each scene the first time you open it, picks the highest level it draws smoothly, and keeps the result; if the view later stays slow for some seconds, it goes down one level until you close the application. A computer with no graphics processor draws at **Low**. A level you choose yourself is never changed. To measure a scene again, open it in the 3D view, choose another level and then **Automatic**.

Every part of the catalogue is modelled in the 3D view: items (box, workpiece, pallet, crate, lid and base), sources (item emitter and item remover), conveyors (belt, roller and curved conveyors, chain transfer, turntable and lift), flow parts (pusher, diverter arm, stop blade, aligner and chute), sensors (diffuse and retro-reflective optical, inductive, capacitive, colour, light array, scale, vision sensor and limit switch), panel parts (push button, indicator light, selector switch, emergency stop, potentiometer, stack light and numeric display), the process tank, manipulators (two-axis pick and place and three-axis gantry) and stations (layer palletizer, stacker crane and machining centre). See the [parts reference](./parts.md) for each part's settings and signals. At **Medium** and **High** the floor is a satin floor that ends at a horizon.

## What is measured

Frame rate, link latency and supported boards are claims that need recorded evidence. They are not yet measured on the reference machines, so this documentation gives no figure for them.

## Pages in this section

- [The plant in the workbench](./workspace.md): the Plant activity, Add a plant, the plant map editor, the Inspector for a part and the Edit menu.
- [The plant clock](./clock.md): one clock, and what a breakpoint does to the plant.
- [Live plants](./live-plants.md): the motor, the conveyor, the tank and the crossing of the lessons, and the map that binds them to your program.
- [Scene file format](./scene-format.md): the fields, the limits and `schemaVersion`.
- [The shipped scenes](./scenes.md): what each scene teaches and what its scenario checks.
- [The scene editor](./scene-editor.md): build or change a scene, bind its signals to your program and save it.
- [Plant parts reference](./parts.md): every part, its settings and its signals.
- [Numeric signals](./numeric-signals.md): how an INT or REAL value travels between a part and the program.
- [Manipulators and gripping](./manipulators.md): the axes, the grip rules and the layer palletizer.
- [Sorting and diverting](./sorting.md): item properties, the sorting sensors, the diverting parts and how a remover grades.
- [Stations](./stations.md): the crate, the lift, the stacker crane with its rack, the machining centre and the completion parts.
- [Plant I/O mode](./io-mode.md): feeding a board from the plant, who may start it and what evidence exists.
