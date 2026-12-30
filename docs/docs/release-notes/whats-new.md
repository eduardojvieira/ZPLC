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

## Safety with a board

These are the reasons to flash the 2.1.0 firmware on a board you use:

- **A force that could stay on.** The firmware of 2.0.0 and 2.0.1 could keep a forced output on after you released it,
  when the program wrote another bit of the same byte, and it stored the forced value of a retained variable. In 2.1 a
  release that meets a busy scan is tried again and counts only when it has gone, a force after eight earlier ones and a
  Stop keeps its owner, bits that share a byte are forced and released together, a release the board makes is reported,
  and a force cannot land on another program. A cable does not release a force: the board lets go of a session's forces
  after 30 s without activity, and ZPLC keeps the session alive while it is connected.
- **A Stop that could be missed.** On the serial link, Stop goes out at once, does not wait behind another command, and is
  sent again until the board confirms it, for up to 30 s; after 2 s without a confirmation ZPLC says that the program may
  still be running. Stop interrupts a deploy and says whether the board kept its program or that it does not know. While
  Stop is not finished, Run, a force and a write are refused and do not run later. With the framed device link, Stop also
  stops the board while another computer has it open. A Stop replaced by another no longer shows an error, and a console
  whose output is not read no longer holds the scan or the board's release of forces.
- **A program that ran after a failed deploy.** An upload counts as good only when the board says that it has every byte;
  in 2.0.1 an upload that lost bytes could still end as done. On a board whose firmware reports it, the deploy dialog
  shows the size and CRC-32 of the program the board holds. **Output** keeps the reason of a failed deploy. After a new
  connection, **Run** starts the program the board already holds when it is the current build, with no new deploy; with
  firmware older than 2.1.0, deploy once after each connection.
- **A line that arrives whole.** On the text shell, a force, a release, a write, a breakpoint or a Modbus address reaches
  the board only after the board shows the whole line as it was typed; a damaged line is typed again. When ZPLC connects
  or begins an upload, it clears a line another program left typed on the shell first.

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
tab without leaving the lesson. It refuses more wrong programs, and names the number it saw when one is wrong; some checks
are stricter, so an old program that passed may fail if you press **Check** again, while a lesson you passed stays passed.
The [course outline](../learn/course-outline.md) lists every lesson.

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

- **Run in a simulation is one action.** It saves the project (or asks first, as **Before running and building** says),
  builds it when out of date and starts the program, with no **Connect**; the target selector chooses the simulation or
  the board. Opening another project or a lesson stops the program the old one left running.
- **A Ladder block keeps its rung power.** Saving a parameter such as a timer preset no longer disconnects the block's
  power input so that it builds and never starts; `SR` and `RS` take rung power too. **Element properties** edits every
  pin, a contact can read any `BOOL` output such as `C1.QU`, and a running rung shows its power as one continuous line.
- **The Trace tab and Watch.** Trace shows up to eight inputs and outputs of your program, with the time from the start
  of the run. The editor and **Watch** read a value by its type, and **Watch** names a member to watch. **Find all
  references** and **Go to definition** work across the five languages, the I/O mapping and the Watch table.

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
- **The Assistant.** While an AI provider is configured, the Assistant is a view of the right sidebar. It opens with
  context from a problem, a failed test, a lesson or a selection, remembers the last three exchanges, turns the places its
  answer names into links, and has a **Test connection** button. When the provider refuses a request, ZPLC says why, and a
  provider on your own computer needs no key. In a lesson it gives a hint first and a solution only when you ask plainly,
  never while the classroom setting hides solutions.
- **MCP for more clients.** The server answers clients of the 2025 revisions of the protocol, reports `audit` with every
  `execution`, and answers a wrong scenario, signal or mode with the valid values. It has 26 tools and 26 resources.

An assistant and the MCP server never flash, deploy, force, start or stop a program, open a raw serial port or run a
shell. See [Use an AI assistant and MCP safely](../guides/ai-and-mcp.md) and [MCP tools and resources](../reference/mcp.md).

{/* capture-pending: whats-new/assistant-mcp-en.png (PUB-003) */}

## Boards

The 2.1.0 firmware is built with Zephyr 4.5.1, where 2.0 used 4.4.2; the corrections it brings over the USB port of the
Arduino Opta and the GIGA, and a safe store after a restart on the Nucleo-H743ZI, are corrections of Zephyr and not
measured on a board. On the RP2040 boards and the ESP32-S3 a thread that overruns its stack now puts the outputs safe and
restarts the board in STOP. The ESP32-S3 has memory for a TLS session and reads certificates signed with SHA-384.
A verified TLS connection checks the certificate dates and an Azure credential needs the time, so turn the time server on
with `zplc ntp enable` (or `zplc ntp server <name>` on a plant with no way to the internet); `zplc ntp sync` is refused
while a program runs. After `zplc config reset` and a restart the board no longer uses or shows the Wi-Fi network and its password; the old
data can still be readable in the memory ([what to do before you hand a board over](../operations/shell.md#before-you-hand-the-board-to-someone-else)). A power cut while the
Nucleo-H743ZI saves no longer ends its saves (shown on a simulated flash, not on a board). The STM32F746G Discovery uses
its hardware random number generator, so it can hold a key and offer authenticated sessions; its Modbus RTU port (D0, D1
and D9) is in the board reference.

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
   a `REAL` or a `BOOL` and a quoted initial value in Instruction List stop building as well. If the project has a
   `src/globals.gvl` file from a new project of 2.0.1, Build warns that it does not read it: move its `VAR_GLOBAL` block
   into a Structured Text file of `src`, such as `src/globals.st` ([Projects](../ide/projects.md)); ZPLC does not change
   the `.gvl` file. See [Moving from 2.0](./index.md#moving-from-20) in the release notes.
2. Write down the retained values you need before you flash the firmware or deploy. The first start with the new firmware
   and the first deploy of a program built with 2.1 each discard them once, even with no change in the program. To lose
   them only once, flash the firmware and deploy the new build before you start the program.
3. Flash the board firmware of 2.1.0, from its release image or a build of this tree
   ([Flash the firmware](../guides/flash-firmware.md)). The settings and the certificates of a board that ran 2.0.1
   stay. Then deploy the new build before you start the program, as step 2 says.
4. If the board uses verified TLS (MQTT, AWS or Azure), enable the time server after you flash: `zplc ntp enable`,
   `zplc ntp server <name>` too on a plant with no way to the internet, and then `zplc config save`, so that the board
   keeps it after a restart. A verified TLS connection checks the dates of the
   certificate and a board makes no Azure credential without the time; `zplc ntp sync` is refused while a program runs.
   TLS is off on the Nucleo-H743ZI and the Arduino Opta until their random generator has a board record.
5. If an MCP client calls `trace_get` with only `scenarioId`, or reads `zplc://runtime/trace/{scenarioId}`, and needs the
   whole trace, call `trace_get` with `mode: "full"`.
6. Check a program that stores `LEN`, `FIND`, `STRCMP`, `UPTIME` or `CYCLE_TIME` in a `REAL` or an `LREAL`: the value
   changes and the build gives no error. They now convert as an `INT` (`LEN`, `FIND`, `STRCMP`) or a `DINT` (`UPTIME`,
   `CYCLE_TIME`) variable does; in 2.0, `r := LEN(s)` gave a value near zero.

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
