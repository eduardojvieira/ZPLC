---
slug: /guides/force-values
id: force-values
title: Force a value
sidebar_label: Force values
description: 'Hold an input or a variable at a value while a program runs, see what a force does and what clears it.'
tags: [how-to, debugging, force, simulation]
---

# Force a value

A force holds a variable at a value you choose, whatever the program assigns to it. Use it in the simulator to test a branch of the logic without writing a scenario, and to see how the program reacts to an input that is hard to produce.

:::danger Forcing is a human action
In the simulator a force is harmless. On a controller that is connected to a plant, a force can start a motor. It needs a person with the authority to do it and a site procedure for it.

AI assistants and the MCP server never force a value, change RUN/STOP, flash, deploy or open a serial port on a device or on a session a person runs (AGENTS.md rule 8). An agent may set inputs and step a simulator that is private to it, one the MCP server starts for that agent alone; that is not a force, and it never reaches your simulator or your controller. A force always starts from a person's click or a person's command at the console. See [AI, privacy and human review](../ide/ai-privacy.md).
:::

## In the simulator

1. Check that the target selector of the command bar says **Simulation**, then press **Run** (F5). Run builds the project when the build is out of date, and a simulation needs no **Connect**.
2. Open the **Watch** tab. In the table below **Live I/O**, press **+** (**Add to watch**), type the variable name and press **Add**.
3. Tick **Force** in the variable's row. The status line says **1 active force**, and the value in the table is marked **(forced)**.
4. Double-click the **Value** cell, type the value and press Enter. The program reads the forced value from the next cycle on.
5. Untick **Force** to give the variable back to the program.

![The Watch table with one forced variable and the 1 active force status](/img/screens/guide-force.png)

The **Live I/O** panel at the top of the Watch tab lists every input the running program declares. A `BOOL` has a switch (**Set TRUE** and **Set FALSE**) and a **Hold** push button; a number has a slider, or a box with **Set**. **Force** there holds the input at its present value, and **Set** then changes the forced value. In the simulator, an input you release goes back to the value it had before the force. There is one exception: while a plant scene runs, an input that has no sensor in the scene, but whose byte is between those that the scene writes, keeps the forced value until you set it again.

### Inputs that share a byte

`%I0.0` to `%I0.7` are eight bits of one byte, and the runtime holds whole bytes. A force on `%I0.1` changes only that bit, but it also holds the other seven at the value they have at that moment: until you release it, neither the program nor a real input changes them. The same goes for the bits of an output byte.

- ZPLC names the declared variables that it also holds. On a board, the question before the force names them. While the force lasts, in the simulator too, they stand beside the count of forces of the Watch table: **Also held**.
- While the force lasts, those variables are marked **Held** in the Watch table and in **Live I/O**, and you cannot set them there. You can force them.
- When you release one of two forces in the same byte, its variable keeps its value and is marked **Held** until you release the other one.
- After you connect to a board that already holds such a byte, ZPLC cannot know which bit was forced. It counts one force for the byte (`%IB0`) and marks its variables **Held**. **Release all forces** releases it.

:::warning Keep a real stop out of a byte that you force
If a start and a stop button are wired to the same input byte, a force on the start input also holds the stop input. A press of the real stop button does not reach the program until you release the force.
:::

## What a force does

| Event                                               | Forces                                                                  |
| --------------------------------------------------- | ----------------------------------------------------------------------- |
| The program assigns the variable                    | The forced value wins                                                   |
| A Modbus, MQTT or cloud message writes the variable | The forced value stays                                                  |
| A retained variable is stored while it is forced    | The value of the program is stored, not the forced one                  |
| Pause, step and resume                              | Kept                                                                    |
| Stop                                                | Cleared, and the output image is zeroed                                 |
| A fault of the runtime                              | Cleared, as with Stop                                                   |
| Load of a new program                               | Cleared: a load is a cold start                                         |
| Disconnect from a board, or a change of target      | Released: ZPLC says so and asks first                                   |
| A scenario test                                     | Kept, and the test does not see them: it runs in a simulator of its own |

A force carries the types of up to 32 bits. [Pause, resume, step and stop](../runtime/scheduler.md#pause-resume-step-and-stop) has the full table and its tests, including what a forced output does at the first commit after a resume.

## On a controller

On a connected board, a person forces from the Watch table, and ZPLC asks first: **Force variable** confirms a force, and releasing or changing one asks too. **Disconnect** and a change of target release every force, so an output can change at once, while the program on the board goes on running with its outputs on. ZPLC says both before you confirm. To stop the program, press **Stop** before you disconnect. A person at the device console has the same operations in the shell:

```bash
zplc dbg force list
zplc dbg force set <addr> <hexbytes>
zplc dbg force clear <addr>
zplc dbg force clear_all
```

`zplc dbg force set` holds an address at the bytes you give, in hexadecimal, and overrides the program's own assignments. `zplc stop` clears the force table. Never leave a force on a controller that nobody is watching.

ZPLC offers a force by name and a value edit in **Watch** only when it knows that the board holds the build of the open map. When it does not, the Force box and the Value cell are disabled, and the hint of the Force box says which case it is: the board holds another program (deploy this build); ZPLC does not yet know which program the board holds (build again or close the Terminal so that ZPLC asks again, and do not deploy to find out); or the firmware does not say which program it holds (only deploying this build in this connection lets you force its variables by name). A force that the table already shows can still be released. ZPLC also reads no **Watch** or editor value from the board through the map of the open build in that case. When the board itself releases a force, one notice adds up the names of the forces released so far, says that the board released them and that from then on the program drove them, and stays until you close it or another board is connected. A force from before a new connection that this board does not hold is told as such, and a name leaves the notice when you force the variable again.

A force always belongs to a session. A force typed at the console opens the session of the console's link, or joins the one the ZPLC application holds on it, and it ends with that session:

- when the session is closed or taken over;
- after the idle time (`CONFIG_ZPLC_PROTO_SESSION_IDLE_S`, 30 s by default; another force command counts as activity);
- at once when the link is lost and the driver reports it (on USB CDC ACM, when DTR falls).

On a USB CDC ACM console (the Raspberry Pi Pico) the device sees the link go when DTR falls, which happens when the computer closes the port. Disconnecting the cable also closes the port normally, but with a second supply on the board the Pico USB driver reports the disconnection as a suspend and keeps DTR present: the device does not see the line lost, and the force ends only by the idle time (30 s by default). A console that reports no line (the ESP32-S3 USB-Serial/JTAG port, a plain UART) is released by the idle time. While another link holds the session, the force is refused.

The board lets go of the forces of a session after 30 s without activity (`CONFIG_ZPLC_PROTO_SESSION_IDLE_S`, 30 s by default). While ZPLC is connected to firmware that speaks the device link, ZPLC keeps the session alive, so a force stays until you release it or the session ends. Pulling a cable is never a way to release a force: the board may still hold it until the idle time or until the link ends in a way that the board sees. With that firmware, if ZPLC connects again and the board still holds forces from before, ZPLC does not open a new session over them: a force, a write or the release of one force is refused, and the message says to release all forces and try again. **Stop**, **Reset**, **Deploy** and **Release all forces** still go through.

## What a release gives back

A released force gives each bit the value the program last gave it, or the value it had before the force if the program never wrote it, so the outputs follow the program. A program that writes one output of a byte changes only that output: the others in the same byte do not keep the forced value.

A program that writes a whole output byte from its own value can keep the forced bits after the release: with `b` at `%QB0`, `b := b AND 16#FE;` gives them back, but `b := (b AND 16#FE) OR 16#01;` does not. Write the bits one by one, as in `b.0 := TRUE;`, or look at the output after you release the force.

A program that computes with the forced value keeps its own result: with `Motor := (Start OR Motor) AND NOT Stop;`, forcing `Motor` to TRUE makes the program latch it, and it stays on after the release until `Stop`. Look at the output after you release a force.

:::warning A board with the firmware of 2.0.0 or 2.0.1 can leave an output on
That firmware can keep a forced output on after the release, when the program never writes that output but writes another one of the same byte: `%Q0.1` stays on because the program writes `%Q0.0`. The list of forces is empty and the program does not turn it off.

Until you flash a later firmware ([Flash the firmware](./flash-firmware.md)), look at the output after you release a force on it. If it stays on, stop the program: **Stop** turns every output off, or gives it the safe value that the project declares. Then start the program again.

That firmware also stores the forced value of a retained variable. If the power fails while you force one, the variable has the forced value when the board starts again: check it before you start the program.

The simulation of ZPLC 2.0.0 and 2.0.1 does the same in both cases.
:::

## What is verified, and what is not

| Part                                                                                                                | Verified                                                                                                                    | Level                       |
| ------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- | --------------------------- |
| A force holds a value against the program and against an outside write                                              | C and Zephyr tests, and a journey in the real application                                                                   | Host and `native_sim`       |
| Forces are kept by pause and step, and cleared by stop and by a fault                                               | Tests of the scheduler                                                                                                      | Host, `native_sim` and QEMU |
| A console force ends with its session: close, takeover, idle time, a falling line; the output follows the program   | Engine and core tests; the device-link test of the real image (DTR cannot be lowered there)                                 | Host and `native_sim`       |
| After a release, no bit keeps the forced value unless the program computed with it                                  | Core tests with random programs and forces, and every way to write a bit in the five languages, with the bytes of 2.0.1 too | Host                        |
| A falling DTR on the Pico USB port ends the session; a suspend with a second supply keeps DTR up and waits for idle | Not run on a board                                                                                                          | None                        |
| An input of a program can be set or forced by its own name                                                          | Journey 37 in the real application                                                                                          | Host                        |
| The effect of a force on a physical pin                                                                             | Not tested                                                                                                                  | None                        |

## See also

- [Run and watch a program](../ide/run-and-watch.md#live-io): the live I/O faceplate and the debugging boundary.
- [The ZPLC shell](../operations/shell.md): every debugging command.
- [Safety and limitations](../safety-and-limitations.md).
