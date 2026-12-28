---
title: 'Plant I/O mode'
sidebar_label: 'Plant I/O mode'
description: 'Feeding a board from the plant: what the mode does, who may start it, what the board outputs do, how it ends, the wire, the latency rule and what evidence exists at each level. No board has been measured yet.'
tags: [plant, hardware, evidence]
---

# Plant I/O mode

Plant I/O mode lets a board run your program against the simulated plant. The inputs that the plant map binds take their values from the plant over the device link instead of from the pins of the board, and the output image of the board is published to the plant. Your program does not change. It is how a scene lesson reaches a board without a real machine.

This page says what the mode does and what has been shown about it. Where nothing has been shown, it says so.

**No board has hardware evidence for plant I/O mode yet.** Every result below comes from the host, the native simulator, QEMU, emulation or a build.

## What has been shown

| Claim                                                                                                                                     | Level                                         | Evidence                                                                                                                                                                                                                                                                   |
| ----------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The firmware validates every frame, applies inputs at the scan, keeps the pins safe and leaves the mode on a rule                         | Host (C unit tests)                           | `firmware/lib/zplc_core/tests/test_plant.c`, `test_plant_sched.c` and `test_plant_attack.c`                                                                                                                                                                                |
| The device link engine serves the five messages, needs a session, ends the mode with the session, and asks a network link to authenticate | Host (C unit tests)                           | `firmware/lib/zplc_core/tests/test_proto_plant.c`                                                                                                                                                                                                                          |
| The firmware module runs on the Zephyr scheduler and answers frames                                                                       | Native simulator                              | `firmware/tests/plant_io`, `firmware/tests/app_plant_link/test_app_plant_link.py` and the rehearsal record below                                                                                                                                                           |
| The same suite runs on a 32-bit Cortex-M instruction set, without the cases that watch a pin                                              | QEMU                                          | `firmware/tests/plant_io` on `qemu_cortex_m3`                                                                                                                                                                                                                              |
| A held output pin stays at its safe level, and follows the image when mirroring is on                                                     | Emulation (the GPIO emulator of `native_sim`) | `test_hold_on_gpio_emul` in `firmware/tests/plant_io`                                                                                                                                                                                                                      |
| ZPLC feeds a board from the plant, in a loop, and measures the response time and the shortest pulse the link can carry                    | Host (test double)                            | the tests of `packages/zplc-ide/src/plant/board`, which use a fake board                                                                                                                                                                                                   |
| The action, its confirmation, mirroring, stop and every way the mode ends (refused entry, timeout, link lost, disconnect) work in ZPLC    | Host (test double)                            | `plantIoAdapter.test.ts`, `PlantIoMode.test.tsx` and `OperationalStatusBar.dom.test.tsx` in `packages/zplc-ide`, with the fake board                                                                                                                                       |
| The firmware application builds, with the mode on and with it off, for the seven boards of the CI matrix                                  | Target build                                  | the size build of commit `d7d03cc6` for those 7 boards; `CONFIG_ZPLC_PLANT_IO` is `default y` and no board file turns it off. The hosted CI builds the same 7 boards with the mode on (`ci.yml`, run 99, commit `77a381522`) and does not check the capability of each one |
| The mode runs on a physical board, over USB serial or over TCP                                                                            | HIL                                           | **None. No physical board run exists yet.**                                                                                                                                                                                                                                |

The one measurement that exists is a rehearsal in the native simulator, recorded in `specs/012-zplc-2-1-plant-simulation/evidence/plant-io-native-sim-rehearsal.json`. A Linux host sent 500 frames, one every 20 ms, to the simulator through a pseudo-terminal. The round trip of a frame was 19.02 ms at the median (p50), 19.49 ms at the 95th percentile (p95) and 20.27 ms at most, and the run had no late scan, no rejected frame and no timeout. This is a host talking to a simulator. It is not a board, it is not a real link and it says nothing about the timing on a board.

Frame rate and link latency on a board are not yet measured. This documentation gives no figure for them and no list of boards that work. The runs that will measure them, on the ESP32-S3-DevKitC-1 and the Raspberry Pi Pico, are written down in `tools/hil/BENCH-2.1.md` and made with `tools/hil/plant_io_bench.py`; none has been made yet.

## Who starts it

Entering the mode is a physical operation: the outputs of a board are decided by something other than its own pins. Because of that:

- **A person starts it, every session.** The action is the command **Feed the board from the plant**. ZPLC asks before it starts. The question says that the inputs that the plant map binds take their values from the simulated plant and not from their terminals, and it names the inputs that are not bound: those keep reading their terminals. It also says that the pins of the outputs stay at their safe level until you turn mirroring on, that the program goes on over the network when the project uses Modbus or MQTT, that minimizing the window ends the mode and another tab does not, and that the board stops its program or leaves it paused when the mode ends.
- **AI and MCP never start it.** The MCP server has no tool that enters, feeds or mirrors a plant, and a test checks that. An agent may run a scene scenario headless against a simulated runtime, which touches no board.
- **The command only asks.** **Feed the board from the plant** (the Online menu and a button of the plant document) is available only in board mode, with a connected board whose firmware offers the `PLANT` capability and a plant loaded that no simulation is driving. It is offered only when ZPLC knows that the board holds the open build; otherwise the action is disabled with the reason: the board holds another program, ZPLC does not yet know which program it holds, or the firmware does not say. It opens the confirmation and starts nothing. Cancel is the default choice of the dialog, and nothing is built or sent to the board until you confirm. **Stop feeding the board** is honoured at any time, also while the mode is still starting: the board exits as soon as it answers the entry. When you disconnect the board, ZPLC closes the connection before it can send the exit, so the board ends the mode itself by its timeout (`TIMEOUT`) and leaves its program stopped with the outputs safe. When you close the ZPLC window, it asks first ([what ends it in ZPLC](#what-ends-it-in-zplc-and-what-does-not)), and the window closes when the board has left the mode. If the window goes without the question, as in a crash, the same timeout ends the mode. A connected board whose firmware cannot be fed, or a project with no compiled program, shows the action disabled with the reason beside it.
- **The status bar shows it.** While the mode starts or runs, the status bar shows a third state of its own, different from Simulation and from Board: **Plant I/O mode starting**, then **Plant I/O mode**, with **Mirroring on** while mirroring is on. Its details show **Plant response time**, the last and the worst round trip, or **Not measured yet**. If the mode does not start, or the board ends it while it stays connected, the bar goes back to Board and the plant document says why. Beside the state, **Show the plant** and **Stop feeding the board** stay on screen as long as the mode runs, also when another tab, a maximised document, the Learn home or a reading page covers the plant.
- **The plant moves under the board.** While the mode runs, the plant follows the wall clock and reads the output image of the board, so the plant document moves under the program on the board as it does under a simulation.

The firmware enters the mode only inside an open session of the device link, and only while the program is running.

## Firmware without the capability

The mode is a capability that the firmware offers on the control link: the `PLANT` bit of the hello. A build with `CONFIG_ZPLC_PLANT_IO` off does not offer it and answers the five messages as unsupported. With such firmware ZPLC says so, and a lesson shows its hardware track as unsupported, with the reason:

- a firmware that speaks the text shell only: "This firmware speaks the text shell only, so it cannot be fed from the plant. Update the firmware to a version with plant I/O and connect again, or run the scene in simulation."
- a framed firmware without the bit: "This firmware does not offer plant I/O. Update the firmware to a version that does, or run the scene in simulation."

## What the outputs of the board do

- **They stay safe while the mode is on.** The pins of the board hold their documented safe level while the board is fed from the plant. The output image still carries what your program writes, and the plant reads it. The safe level is the one configured for each output, so it is not always off.
- **Only the pins are held.** Modbus and MQTT do not know the mode. The program runs, so what it writes over the network still goes out: a program that commands a drive by Modbus can move it while the pins are held. Before you start, disconnect or make safe the equipment that the program commands over the network.
- **Mirroring is a second decision.** A person may turn mirroring on for the session, and only then do the pins follow the output image. It is off every time the mode starts. While the mode runs, the plant document shows the checkbox **Mirror the outputs on the board**, which turns it on and off and says that the real outputs of the board move while it is on, and the button **Stop feeding the board**.
- **The exchange does not delay the scan.** The scan takes the plant values without waiting for the link, and the board counts a scan that finds no new frame as late (see [what you can see while it runs](#what-you-can-see-while-it-runs)).

## How the mode ends

The mode ends when you close it, when the board gets no frame in time, when the session ends, when the link is lost, when the program is stopped, paused or reset, when the board reports a fault or when frames break the protocol: the board gives up after eight rejected frames in a row, and ZPLC ends the mode at the first one. These are the reasons; [what you can see while it runs](#what-you-can-see-while-it-runs) says when the plant document shows them:

| Reason        | What ended the mode                                       |
| ------------- | --------------------------------------------------------- |
| `CLOSED`      | a person closed it                                        |
| `TIMEOUT`     | no valid frame arrived within the timeout of the entry    |
| `SESSION_END` | the session ended: closed, idle, taken over or re-keyed   |
| `LINK_LOST`   | the board saw its link drop                               |
| `RUN_CONTROL` | the program was stopped, reset, loaded, paused or resumed |
| `FAULT`       | the board reported a fault                                |
| `PROTOCOL`    | a frame broke the protocol and was rejected               |

Every reason ends the same way: **the program stops and the outputs go to their safe level**, as a STOP command leaves them (output image reset, forces released). One case differs: when a pause or a breakpoint ends the mode, the program stays paused, with the pins at their safe level and with its output image and its forces kept. The board does not go on with stale plant values and does not go back to its pins by itself. To go on, a person runs the program again, and it starts reading its pins.

### What ends it in ZPLC, and what does not

The mode belongs to your decision, to the board and to the project, not to the layout of the window.

- **It goes on** when you resize, split or maximise, move the plant to the other group, show another tab, another activity, the Learn home or the reading page of a lesson, go to another application, change the theme, the language or the density, see the schematic instead of the 3D view, or when a file is read or saved again with the same content.
- **It asks first** when the plant would go away: when you close its tab, close the project, open another project or a lesson, or close the window. The question is **Stop feeding the board?** One answer is **Stop feeding the board**. The other is the default and names what stays: **Keep the tab open**, **Keep the project open** or **Keep the window open**. It is the last question: the one about unsaved work, the forced values and the choice of a folder come before it. Nothing is sent to the board before you answer. If the mode ends by itself while the question is open, the question goes away and nothing is closed.
- **It ends and says why** when the content of the scene or of the plant map changes, when another program is loaded, when you choose another plant, when the board disconnects, when you minimize or hide the window, when an error closes the toolbar or the plant document, and when the timer that paces the frames fails in ZPLC (the next start makes a new one). The program that counts is the one that was loaded: an edit that is not loaded does not end the mode, and neither does a scene file while it is half typed.

**Minimizing the window ends the mode.** Neither the plant nor the mark of the mode is in view then. Another application over the window does not end it. This was tested on Linux; on Windows and on macOS it was not tested.

Every message also says what happens to the board: it stops its program and puts its outputs at the safe level, or it stays paused with its outputs at the safe level. The message after **Stop feeding the board** says the same. It is in the plant document or, when another tab covers it, a notification.

**How old a plant value can be.** The timeout is asked when the mode starts, and the firmware grants a value from 50 ms to 2000 ms. When no valid frame arrives within it, the mode ends with `TIMEOUT`. A plant value the program reads is therefore at most the timeout plus one scan old. A rejected frame does not count as a frame: it changes no input and does not restart the timeout.

On a board whose USB port reports no line state, as the ESP32-S3 USB-Serial/JTAG port, the timeout is what notices a pulled cable. These rules are shown in the firmware tests at the host, native-simulator and emulation levels. They are not shown on a board yet.

## The wire

The mode uses five request and response messages of the [framed device link](../reference/runtime-api.md) and one event. Over USB serial, the frames travel as `zplc link <hex>` lines of the shell, as every other framed message does. Each message needs an open session.

| Message          | Id     | Request                                                                                 | Response, after the status byte                                                                           |
| ---------------- | ------ | --------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| `PLANT_ENTER`    | `0x70` | the timeout, the number of inputs and outputs, then one 3-byte descriptor for each slot | the entry id, the input and output byte counts, the slots per direction, the granted timeout              |
| `PLANT_FRAME`    | `0x71` | the entry id, a sequence number, then the input values                                  | the last sequence a scan applied, the scans, the mirror flag, late and rejected counts, the output values |
| `PLANT_EXIT`     | `0x72` | nothing                                                                                 | the reason (`CLOSED`), the frames, late and rejected counts                                               |
| `PLANT_MIRROR`   | `0x73` | 0 or 1                                                                                  | the mirror state                                                                                          |
| `PLANT_STATUS`   | `0x74` | nothing                                                                                 | active, the entry id, mirror, the frames, late and rejected counts, the age of the last frame             |
| `EVT_PLANT_EXIT` | `136`  | (an event the board pushes)                                                             | the reason and the frames                                                                                 |

A descriptor names a byte offset of the input or output image and a type: BOOL with its bit, INT or REAL. Values travel the same way in both directions: one bitmap with the BOOL values, then each INT as 2 bytes and each REAL as 4 bytes (IEEE 754), little endian. An entry binds at most 32 slots per direction (`CONFIG_ZPLC_PLANT_MAX_SLOTS`, from 8 to 64). The firmware checks every frame before it changes an input: the frame CRC, the session, the entry id, the exact length, the padding bits, that each REAL is a finite number and that the sequence is newer than the last one.

TCP is not available for this mode. The Zephyr firmware has no TCP transport for the device link; only the host tests show that the engine asks a network link to authenticate before it serves the mode.

## The latency and the pulse warning

On every exchange ZPLC measures two times, over the last 200 exchanges:

- the **round trip**, from sending a frame to reading its response (the last value, the median, the 95th percentile and the worst);
- the **gap**, between two responses in a row (the last value and the worst).

The board also reports its late and rejected counts with every response.

A sensor pulse shorter than the gap between two frames can fall between them, and one scan of margin covers the latch. A pulse can be missed when the worst gap plus one scan is longer than the shortest pulse of the scene. ZPLC makes this comparison on every exchange, with the worst gap it measured and the interval of the task that reads the plant, as the board reports it, or as the project gives it when the board has not reported it. While a pulse can be missed, the plant document shows a note under the button **Stop feeding the board**. Its title is **The program can miss a short pulse**, and it gives four times: the shortest sensor pulse of the scene, what a pulse has to last on this connection, the longest time between two answers of the board, and one scan of the program.

The note is a warning, not a failure: the mode goes on and nothing changes on the board. A screen reader says it once each time the mode runs. It stays for a few seconds after the condition ends, so that it does not come and go while the gap moves around the limit, and it goes when the mode ends.

What you can do:

- Run the scene in simulation. The plant and the program take turns there, scan by scan, so no pulse falls into a gap of the link. This is the way to check a program that has to react to every pulse.
- Look at the scan. When the time in the note is mostly the scan, a shorter interval of the task lowers what a pulse needs. ZPLC sends a frame every 20 ms, so with a task of 10 ms a pulse needs at least 30 ms on any connection: a scene with a shorter pulse, as _Layer palletizer_ (20 ms), always shows the warning.
- In a scene of your own, `shortestPulseMs` of the [scene file](./scene-format.md) is the pulse that ZPLC compares. With no value there, ZPLC does not warn.

**A short output pulse is lost in the same way, and ZPLC does not warn about it.** Each answer of the board carries the outputs as they are at that moment, and the board keeps no memory of what happened between two answers. An output that is TRUE for one scan of 10 ms can turn on and off between two answers, so the plant never sees it. _Counted queue_ is an example: its program asks for the second and the third box with one scan of `Emit`. When that pulse is lost the box does not come, and the program waits for it with the belt running. In simulation this does not happen. What you can do in your program:

- Hold the output until a sensor of the plant confirms what you asked for. This is the only way that does not depend on the link.
- Or hold it, for example with a `TP`, for longer than the longest time between two answers of the board. The note above gives that time while it is on the screen. It is what was measured so far, and not a limit: a slower moment of the link can still lose the pulse.
- Or give the task an interval longer than that time, so that one scan lasts longer than it. The pulse that the sensors need grows with the interval.

The same rule decides which scenes may offer the hardware track: the shortest pulse must be at least the worst gap plus one scan on both learner boards over USB serial, and only a run recorded on a board at the bench counts. Every shipped scene declares its pulse. The four plants of 2.0 declare none, so ZPLC uses the shortest sensor pulse of the graded scenarios of their lessons, without changing any scenario, hash or grade: 20 ms for the motor, 10 ms for the conveyor, 20 ms for the tank and 60 ms for the pedestrian crossing. The table `specs/012-zplc-2-1-plant-simulation/evidence/plant-io-qualification.json` is provisional: it is made from the fake board of the tests, not from a board, and it offers no scene and no plant.

### What you can see while it runs

| What                                                     | Where in ZPLC 2.1                                                                                                                                                                                                                                        |
| -------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The plant moving under the program on the board          | The plant document                                                                                                                                                                                                                                       |
| The last and the worst round trip                        | The details of the status bar, **Plant response time**                                                                                                                                                                                                   |
| Why the mode ended, and that the board stops its program | The plant document, or a notification when another tab covers it, the board disconnected, or the plant, its files, the program or the project changed                                                                                                    |
| The late count and the rejected count of the board       | Not shown. The bench tool `tools/hil/plant_io_bench.py` writes both in its record ([at the bench](../development/hardware-in-the-loop.md#plant-io-mode-at-the-bench))                                                                                    |
| A pulse that can be missed, with the worst gap           | The plant document, as a note while it holds, and the details of the status bar, **Short pulse can be missed**, with the pulse of the scene and the one the link needs. The shortest pulse of a shipped scene is on the page of the [scene](./scenes.md) |

- **The late count** is the number of scans that found no new frame. ZPLC sends a frame every 20 ms, so a task of 10 ms finds a new frame in about one scan of two and the count grows by the other. This is normal: it is information, not an error.
- **The rejected count** is the number of frames that the board refused. You do not need it to know that something is wrong: ZPLC ends the mode at the first refused frame, and the plant document says "Plant I/O mode ended: the board rejected a frame that did not follow the protocol."

Evidence level: host, with the fake board of the tests. None of this has been seen on a physical board.

## What to connect

For a scene, the board needs only the connection to ZPLC: a USB serial cable to the computer. The inputs that the plant map binds need nothing on their terminals, because the plant supplies them. An input that the map does not bind keeps reading its terminal, so what is wired to it still reaches the program. The outputs stay safe, so a lamp or a relay wired to an output does not follow the plant unless you turn mirroring on.

No lesson offers the hardware track through plant I/O mode today. Every scene lesson is simulation only and says why. A scene can still feed a board outside a lesson: open a project that has a `scene.json` and a `plant-map.json`, for example the folder of a scene lesson, which is an ordinary project, choose the board in **Project settings**, **Target**, build it for the board and send it with **Deploy**. ZPLC warns while the link can miss the shortest pulse of the scene (see [the latency and the pulse warning](#the-latency-and-the-pulse-warning)). No scene is qualified for a board yet. When a lesson offers it, its page says what to connect for that lesson, and a check on the board is labelled as a hardware result, as in the [hardware track](../learn/hardware-track.md).

## What is not claimed

No board has run this mode in a recorded test. The proof on a board is pending the owner's bench record (`tools/hil/BENCH-2.1.md`, which includes the steps of the ZPLC action). This page gives no timing, no frame rate and no list of boards for it. On Windows and macOS the mode is not measured: nobody has run it there. When a hardware run is recorded, this page will cite its file and the worst gap it measured.

## See also

- [The scene editor](./scene-editor.md)
- [The shipped scenes](./scenes.md)
- [The plant clock](./clock.md)
- [Hardware track](../learn/hardware-track.md)
- [Firmware testing](../development/firmware-testing.md#plant-io-mode)
