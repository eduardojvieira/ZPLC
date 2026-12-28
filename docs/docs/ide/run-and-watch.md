---
slug: /ide/run-and-watch
id: run-and-watch
title: 'Run and watch a program'
sidebar_label: 'Run and watch'
description: 'Run, pause, step and stop a program from the workbench, and read and change its values while it runs.'
tags: [ide, user-guide]
---

# Run and watch a program

How to run, pause, step and stop a program from the workbench, and how to read and change its values while it runs. Breakpoints and the trace are on [Simulate and debug](../guides/simulate-and-debug.md).

## Simulation and hardware

The native simulation is the way to run a program on your computer. It needs the desktop application, which includes the native runtime. Where the native runtime cannot start, the simulation runs on the WebAssembly runtime; the status line says so and lists what it does not have (no communication blocks, no serial, no pins, the timing of the application window). See [Software runtime](../runtime/browser-runtime.md).

Run is one action. In simulation, **Run** (F5) saves the project, builds it when the build is out of date and starts the program, and there is no **Connect**: the session of the simulation is implicit. The target selector of the command bar, labelled "Where the run goes", chooses between the simulation and the board of the project, and it asks before it stops a program that is running. **Connect**, **Disconnect** and **Deploy** appear for a board only. Whether Run saves first or asks is the preference **Before running and building**, and **Save all** (command palette) saves every modified document at once.

Hardware actions are separate: build the runtime firmware, flash it, deploy a compiled program, then run and debug. A person starts each of them. See [Deploy a program](./deployment.md).

## Pause, resume, step and Stop

Pause, resume and step keep the program where it is. **Stop** ends the scan in progress and puts the outputs to zero, but the variables keep their values, and the next **Run** goes on from them. **Reset** makes the program start again from its declared values. The table holds for the native simulation and for the Zephyr scheduler of a connected board.

If the simulator does not answer **Stop** within 5 seconds, ZPLC ends it. When the simulator ends without you asking for it, a notice says so: your project does not change, and **Run** starts a new simulation.

| Action                 | Output image                     | Forces  | The scan                                                                                                                       |
| ---------------------- | -------------------------------- | ------- | ------------------------------------------------------------------------------------------------------------------------------ |
| Pause (`F6`)           | Kept                             | Kept    | Pauses between scans.                                                                                                          |
| Step one cycle (`F10`) | Kept, and shows the stepped scan | Kept    | Runs one whole scan, or finishes the scan stopped at a breakpoint.                                                             |
| Resume (`F5`)          | Kept                             | Kept    | A scan stopped at a breakpoint continues from there.                                                                           |
| Stop (`Shift+F5`)      | Zeroed                           | Cleared | Every task is back at its entry point, and a scan that a breakpoint interrupted is discarded. The variables keep their values. |
| Reset (`F8`)           | Zeroed                           | Cleared | The program waits for **Run**. Its first scan after that sets the declared values.                                             |

**Reset** treats the [retained variables](../guides/retained-variables.md) differently in each place:

- **In the simulation it erases them.** You cannot get the old values back. **Stop** keeps them.
- **On a board it keeps them.** The board stores them, loads its stored program again and restores them. After a fault, it restores the last ones stored before the fault.

A fault clears the image and the forces as Stop does. On a board, Pause, Step, Stop and Reset also drive the physical outputs to their safe state: off, unless the project declares another safe value. [Pause, resume, step and stop](../runtime/scheduler.md#pause-resume-step-and-stop) shows the physical outputs for each of those operations and names the Zephyr tests behind them, run on `native_sim` and QEMU with no board measured. No test covers Reset on a board: that row was read in the code of the firmware. For the native simulation the checks are in `firmware/lib/zplc_core/tests/test_native_runtime_session.c`, where Stop also zeroes the input image.

## When a program stops with a fault

A division by zero, an index out of its array and a loop that does not end are faults: the runtime ends the scan, turns the outputs off, clears the forces and runs no more scans. ZPLC says it in four places:

- The status line says **Fault**, with the cause and the place, such as **Fault: division by zero (Motor, line 12)**. A diagram gives the name of its program, with no line.
- A notice and **Output** give the cause, the place and what to do.
- The editor marks the line, as it does for a pause.
- The **Watch** tab keeps the values the program had when it stopped, and says that they are its last ones.

**In the simulation**, correct the program and press **Run**. It is not necessary to press **Reset**: **Run** does it, so the program starts again from its declared values, and the retained variables too.

**On a board**, press **Reset** and then **Run**. The board refuses **Run** before that.

Evidence level: host. `packages/zplc-ide/src/runtime/programFault.test.ts` runs the three faults on the native runtime and on the browser runtime, and journey 7b does it in the application, with and without a plant. No board was used.

## The Watch table

Add a variable to the Watch table by typing its name; the field offers the variables and members of the loaded program as you type. To edit a value, focus it and press Enter or `F2`, or double-click it. **Enter** writes the value, **Shift+Enter** prepares it, and **Write prepared values** writes everything prepared at once (**Discard prepared** drops it). A prepared value is never written by itself. The **Display format** list shows values by type, in decimal, hexadecimal, binary, as real or as a time, and a value typed as `16#FF`, `2#101` or `T#1s500ms` is read in that notation. A column header sorts the rows, and a third press restores the order the variables were added in. **Release all forces** is offered while forces are held.

On a board that does not hold the build of the debug map, **Force** and value edits are disabled, and the hint of the Force box says why, in three cases: the board holds another program, ZPLC does not yet know which program it holds, or the firmware does not say which program it holds; a release stays possible. A notice of a force the board released adds up the names and stays until you close it or another board is connected. With firmware that speaks the device link, if the link was lost while the board held forces, ZPLC does not open a new session over them: a force, a write or the release of one force is refused and says to release all forces and try again, while **Stop**, **Reset**, **Deploy** and **Release all forces** go through. With firmware that speaks the device link, ZPLC keeps its session alive while it is connected; the board lets go of a force after 30 s without ZPLC, and a cable is never a way to release a force. See [Force a value](../guides/force-values.md).

Evidence level: host. `packages/zplc-ide/src/components/watchTable.test.ts` covers the formats, the typed values, the sorting and the completion.

## Live I/O

The **Watch** tab (**Show watched variables** in the View menu and the command palette) begins with **Live I/O**, the faceplate of the running program: every input and output of its I/O map, each by its own name. Open the tab yourself: running a program does not change the tab you are on. The inputs are each variable mapped to the input image (`AT %IX0.3`, `AT %IW2`) and each `VAR_INPUT` of a program; the outputs are each variable mapped to the output image (`AT %QX0.5`). Each row has its type, its address and its live value, in the same vocabulary as the Watch table: TRUE, FALSE and a value that has not been read are each a glyph and a word, and a forced value says it is forced.

An input is operated with the control that fits its type:

- A `BOOL` has a switch (**Set TRUE** and **Set FALSE**) that changes only its own bit, and a push button (**Hold**) that keeps it TRUE while you press it, by mouse or with Space or Enter.
- A whole number of up to 16 bits has a slider over the range of its type.
- Every other numeric type has a number box with **Set**.
- A value that does not fit the type is refused with a message before anything is written.

A change reaches the program at a scan boundary, never inside a scan: the runtime queues the write and applies it when the next scan starts. The row says **Pending until next scan** from the moment you act until the runtime holds the value, then **Applied** for a moment. When the runtime cannot apply a change (the simulation is stopped, paused or faulted, or the simulator does not report the capability) the controls are disabled and the panel says why. A paused program is edited from the Watch table, whose write is taken at once. **Force** holds an input at its present value, and **Set** then changes the forced value, for types up to 32 bits; releasing the force hands the input back. While a [scene](../plant/scenes.md) runs with the program, an input that the scene sets says **From the plant** and stays locked until you force it. The inputs of a [live plant](../plant/live-plants.md) are neither marked nor locked ([The plant in the workbench](../plant/workspace.md#inputs-that-the-plant-sets)).

Neither the agent nor the MCP server can operate the faceplate. On hardware, inputs are forced from the Watch table.

Evidence level: host, native POSIX simulation, not hardware. `packages/zplc-ide/src/runtime/declaredInputs.test.ts` and `packages/zplc-ide/src/components/Faceplate.test.tsx` cover the lists, the encoding of every numeric type and what the faceplate says, `test_native_runtime_session.c` proves that a write waits for the start of the next scan, and journey 50 of `bun run test:journeys` operates a switch, a push button and a slider in the real application.

## Debugging boundary

Watches, traces, breakpoints and forces show only what the connected adapter can report. A host trace is not hardware evidence, and a force or a run and stop on a physical system needs explicit human authority and a site safety procedure. AI and MCP tools cannot force values or change run and stop on a device or on a session a person runs; see [AI and privacy](./ai-privacy.md).
