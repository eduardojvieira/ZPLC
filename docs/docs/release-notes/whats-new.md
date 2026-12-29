---
id: whats-new
title: What is new in 2.1
sidebar_label: What is new in 2.1
description: 'What ZPLC 2.1 adds: the simulated plant, the course, the workbench, AI and agents, the state of the boards, the steps to move from 2.0 and the known limits.'
tags: [releases, changelog]
---

# What is new in 2.1

This page describes ZPLC 2.1. It says what 2.1 adds to 2.0, the steps to move from 2.0 and the limits that are known. The
full record of each change is in `CHANGELOG.md` in the repository, and the [release notes](./index.md) carry the notes of
each release.

## The plant

A plant is a model of a small machine that your program runs against: belts, items, sensors, buttons, lamps, pushers,
lifts, a tank, manipulators and stations. Your program reads the sensors and buttons as inputs and drives the rest as
outputs, and the plant and the program advance on one clock. The plant opens as a document beside the program, in a 3D
view that draws what the plant model computed; a lesson is graded from the model, never from the picture.

ZPLC 2.1 ships 21 scenes, from one belt and one sensor to a balanced production line and a warehouse with a stacker crane.
A scene is a file you can edit: you add parts from the catalogue, wire their signals to your variables in the plant map,
and **Undo** and **Redo** of the Edit menu act on the scene while you edit it. An edited scene that is not saved counts as
unsaved work, as a program does.

![The colour separation scene, each part labelled with its name, its kind and the signals wired to the program](/img/whats-new/plant-colour-separation-en.png)

{/* capture-pending: whats-new/plant-3d-en.png (PUB-003) */}

import PlantMotion from '@site/src/components/PlantMotion';

<PlantMotion />

Read more in [The plant](../plant/index.md), the [shipped scenes](../plant/scenes.md) and the [parts reference](../plant/parts.md).

## The course

Learn now holds 113 lessons in 20 modules, in English and Spanish, 14 of them in two languages (Structured Text or
Ladder), and four paths:

- _Ladder diagram from zero_, for someone who has never programmed a PLC.
- _Structured Text from zero_, new in 2.1, through 33 of its lessons, every one in Structured Text: from what a PLC is to a small
  machine written from its description, through user functions, loops, structures, global variables and strings.
- _Structured Text on simulated plants_ and _Ladder diagram on simulated plants_, where each
  program drives a scene of the plant and the lesson is checked against it.

A lesson of a plant has a machine page: a picture of its scene with every part named and every signal wired, like the one
above. **Check** runs your saved program against the scenario of the lesson and publishes the run to the **Test results**
tab without leaving the lesson. The [course outline](../learn/course-outline.md) lists every lesson.

## The workbench

- **The Guide.** An open lesson is the **Lesson** view of the right sidebar, beside the editor, with its stages, its hints
  and **Check**. The Reflect stage opens once the lesson passes or you choose to see the solution. The Guide saves the
  last stage you had open in a small private file, so the assistant and `zplc://lesson/current` can read it.
- **The course outline.** With no lesson open, the Learn activity shows the **Course outline**
  and filters its lessons by title or id.
- **The reading frame.** A lesson with a reading page opens it first, over the workbench. **Practice** closes the page
  and lays out the lesson beside the editor; **Lesson layout** arranges the workbench again at any time.
- **The Plant activity.** The activity rail has a **Plant** entry that lists the signals of the open plant, and the parts
  of a scene while you edit it. The problems of a scene are in the **Problems** tab under Plant, and selecting one selects
  its part.
- **The Inspector.** The right sidebar holds the Inspector, with the form of the selected part of a scene.
- **The gear.** The gear of the command bar opens **Preferences**. The settings of the project open from **Project settings**,
  in the Project activity or at the top of Preferences.
- **The Edit menu.** **Edit the plant** and **Finish editing the plant** are in the Edit menu and the command palette.
  The Undo and Redo buttons of the plant document are gone: **Undo** and **Redo** of the Edit menu act on the scene.
- **The diagram editors.** In Ladder, Function Block Diagram and Sequential Function Chart, a pane above the diagram,
  opened by **Variables**, lists the variables of the program and declares a new one while you draw. In SFC the same
  pane edits the actions of a step and the priority of a transition.

{/* capture-pending: whats-new/guide-en.png (PUB-003) */}

{/* capture-pending: whats-new/outline-en.png (PUB-003) */}

{/* capture-pending: whats-new/plant-activity-en.png (PUB-003) */}

In Function Block Diagram and Ladder, every function of the compiler is a block, the 240 type conversions included, so a
`REAL` is converted with a block such as `REAL_TO_INT`. See [FBD](../languages/fbd.md) and [Ladder](../languages/ld.md).

## AI and agents

- **`zplc-mcp` in the installer.** The installer of each system now carries the MCP server, and the MCP panel writes its
  full path into the configuration of your client. The separate download remains. It finds the simulator installed
  beside it, so an agent runs scenarios and debugging sessions without setting `ZPLC_NATIVE_SIM_BIN`.
- **Writing files through MCP.** An agent writes programs in the five languages, `zplc.json`, scenarios and plant files
  only after they pass the same check `workspace_check_write` runs; a refused file is left as it was, and no tool deletes or
  renames a file.
- **Debugging in a private simulation.** Six `debug_*` tools start a session of the agent's own, stop it at a breakpoint in
  any language, step it, set its inputs and read variables, function block members, SFC steps and plant facts by name.
- **Long traces in pieces.** `trace_get` answers the changes, a window of samples or a summary per signal.
- **The Assistant.** While an AI provider is configured, the Assistant is a view of the right sidebar.

An assistant and the MCP server never flash, deploy, force, start or stop a program, open a raw serial port or run a
shell. See [Use an AI assistant and MCP safely](../guides/ai-and-mcp.md) and [MCP tools and resources](../reference/mcp.md).

{/* capture-pending: whats-new/assistant-mcp-en.png (PUB-003) */}

## Boards

**Feed the board from the plant** connects a plant to a connected board whose firmware offers plant I/O, and only when
ZPLC knows that the board holds the open build. The board runs the program, the plant supplies the inputs its plant map
binds and takes the board's output image, and only the pins are
held, so the program can still command other devices over Modbus or MQTT. The mode survives a layout, theme, language or
density change; closing the plant, the project or the window asks first, and minimizing the window ends it, with the
program stopped and the outputs safe. It is tested with a fake board, the native simulator
and the board builds. The proof on a physical board is pending its bench record, and on Windows and macOS it is not
measured. Every board of the manifest is at the `cross-build` level: it builds, and no board has a passing hardware record
yet. See [Plant I/O mode](../plant/io-mode.md) and [Hardware support](../reference/capabilities-evidence.md).

{/* capture-pending: whats-new/board-en.png (PUB-003) */}

## Moving from 2.0

1. Build the project. A string form that 2.0 built into a program that did something else (such as `CONCAT` with a number,
   or `<` between two strings) now stops the build at its own line, and the message says what to write instead. Some
   diagrams stop building too: a Ladder element that no wire reaches in a branch inside another branch, an FBD local
   variable with an address, and an FBD wire to an input that the block does not read. The `DATE` arithmetic, the shifts of
   a `REAL` or a `BOOL` and a quoted initial value in Instruction List stop building as well. See
   [Moving from 2.0](./index.md#moving-from-20) in the release notes.
2. If an MCP client calls `trace_get` with only `scenarioId`, or reads `zplc://runtime/trace/{scenarioId}`, and needs the
   whole trace, call `trace_get` with `mode: "full"`.
3. Check a program that stores `LEN`, `FIND`, `STRCMP`, `UPTIME` or `CYCLE_TIME` in a `REAL` or an `LREAL`: the value
   changes and the build gives no error. They now convert as an `INT` (`LEN`, `FIND`, `STRCMP`) or a `DINT` (`UPTIME`,
   `CYCLE_TIME`) variable does; in 2.0, `r := LEN(s)` gave a value near zero.
4. Write down the retained values you need before you flash the firmware or deploy. The first deploy of a program built
   with 2.1 discards them once, even with no change in the program, and so does the new firmware. To lose them only once,
   flash the firmware and deploy the new build before you start the program.

The full list of breaking changes is in `CHANGELOG.md`.

## Known limits

These are the limits that change what you write. The [release notes](./index.md#known-limits) have the whole list, each with
the evidence it holds.

- In FBD and Ladder the build refuses `SEL` and `MUX` with `STRING` inputs; in Structured Text they select strings. See
  [Structured Text](../languages/st.md) and the [function reference](../reference/functions.md).
- An untyped integer literal is 32 bits wide, so `ROL(16#8000, 1)` into a `WORD` gives 0. Write `ROL(WORD#16#8000, 1)`.
  See [Structured Text](../languages/st.md).
- On Windows the simulator has no Modbus or MQTT blocks, no loopback and no device link, as in 2.0.1. See the
  [release notes](./index.md).
