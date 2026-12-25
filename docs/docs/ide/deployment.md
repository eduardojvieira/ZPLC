# Deployment and Runtime Sessions

Use this page to put a program on a device safely, and to read what the ZPLC application tells you about the device it is attached to. Building the firmware, flashing it, deploying a program and running or debugging are four separate operations. A person starts each one. No assistant or MCP tool initiates any of them.

## The short path

1. Compile, test and simulate the program you mean to deploy.
2. Pick the exact board profile and connect the runtime that matches it.
3. Open the deploy dialog and read the comparison: board, firmware, ABI, program hash, size and task count.
4. Confirm the deploy yourself. The board stays stopped afterwards, so check its state before you press Run.

## The four operations

| Operation              | What it does                                               | Who starts it                                  |
| ---------------------- | ---------------------------------------------------------- | ---------------------------------------------- |
| Build runtime firmware | Produces the Zephyr firmware images.                       | A person.                                      |
| Flash runtime firmware | Writes the firmware and boot chain to a device.            | A person, with the procedure of the profile.   |
| Deploy PLC program     | Sends a verified `.zplc` artifact to a compatible runtime. | A person, who confirms with the artifact data. |
| Run / debug            | Observes the device or changes its operating state.        | A person, with the site procedure.             |

## What ZPLC is attached to

The status line under the command bar always says what ZPLC is attached to, with words, an icon and a colour. The colour is never the only signal.

| Indicator                      | Icon and colour       | Meaning                                                                                                                                           |
| ------------------------------ | --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| Not connected                  | Unplugged, grey       | Nothing is running.                                                                                                                               |
| Simulation                     | Monitor, blue         | The program runs in the native simulator on this computer.                                                                                        |
| Simulation · degraded          | Globe, blue           | The program runs in the software runtime (WebAssembly), which is degraded. The bar lists what it lacks.                                           |
| Connecting to the board        | Spinner, amber        | ZPLC is opening the link to a board.                                                                                                              |
| Board connected · board · link | Chip, amber           | ZPLC is connected to a real board. The name is the one the board reported, and the link is the framed link or the text shell link, the older one. |
| Board fault · board            | Warning triangle, red | The connected board reports a fault.                                                                                                              |

In a simulation the indicator never says **Not connected**, because the session is implicit; only a board is connected and disconnected, with **Connect** and **Disconnect** in the command bar. The status line holds one line: the indicator, the program state, the scan interval, and the overruns when there are any. **Details** opens the runtime, the cycles, the tasks, the firmware and the protocol.

The count of active forces, with an amber mark, has a place of its own at the end of the status line, beside **Details**, where neither a long state nor a notice pushes it out. A red alert under the line replaces it when a force cannot be confirmed: reconnect and verify before you operate.

## The deploy dialog

Every deploy goes through one dialog, whether you start it from the toolbar, the menu, the command palette or the keyboard. Nothing sends a program to a board without it.

The dialog compares the project with the board, row by row:

| Row                     | What is compared                                                                                                                                                                |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Board and board profile | The board the project builds for and the board the board reports.                                                                                                               |
| Firmware version        | The firmware the board reports. The project does not pin one.                                                                                                                   |
| ABI version             | The bytecode version and the contract draft of the program and of the board.                                                                                                    |
| Program                 | The name and the SHA-256 of the program, and the size and the CRC-32 of the one that the board holds. A firmware older than 2.1.0 does not say it: "Not reported by the board". |
| Size                    | The program size and the largest program the board accepts, when it says so.                                                                                                    |
| Tasks                   | The number of tasks of the program and the number the board supports.                                                                                                           |

Each row has a verdict in words and an icon: Matches, Does not match, Will be replaced (the board holds another program), Not reported or Not compared. A row that does not match is highlighted, and a sentence under the table says what is wrong and what to do. A board that does not match cannot be confirmed. The dialog is then called "Deploy blocked", nothing is sent, and its only button is Close. Its first sentence says why ZPLC did not send the program, and what to do: the project has no board, it is for another board, the program is too large, or the firmware is of another version. The board did not refuse anything: ZPLC compares before it sends.

A deploy that can go ahead also states what the outputs do. The firmware keeps every output at its safe value while the old program stops, the new one is written and the board stays stopped. The safe value is off, unless the project declares another value for that output, which the dialog then lists. Host and simulator tests check this. ZPLC does not measure the pins of a board, and only a hardware-in-the-loop record does.

The dialog says what happens to the [retained variables](../guides/retained-variables.md). They keep their values only if the board already had this same program; a changed program starts from its declared values. A board with the firmware of 2.0.0 or 2.0.1 can also keep them in a changed program, so check them after the deploy.

A deploy carries the program and not the communication settings of the project (Modbus, MQTT, Wi-Fi, cloud): type them in the console of the board, as [Connectivity](../runtime/connectivity.md) explains.

The action button is named by its effect: **Stop program and deploy** when the board is running or paused, and **Deploy** when it is stopped. Focus starts on Cancel, so Enter or Space does not confirm by accident, and Escape cancels. Run is a separate action after the deploy.

After a new connection you do not need to deploy again if the board already holds the current build: ZPLC compares the size and the checksum of the two files, and Run starts the program. If the board holds another program, holds none, or does not say which one it holds, Run starts nothing. A notice says which of these it is and offers **Deploy**.

A program that ZPLC 2.0.0 or 2.0.1 built counts as another program, even if the project did not change since: deploy it once more. A board with a firmware older than 2.1.0 never says which program it holds, so there you deploy after each new connection before Run starts anything.

## Alert dialogs

Every destructive or physical action is confirmed in an alert dialog. Its action button names the action, Cancel has the initial focus, Escape cancels, and neither a click outside the dialog nor a stray key dismisses it. The dialog appears for:

- deleting a file or a folder, discarding unsaved changes, and closing a project or a window with unsaved changes;
- on a real board only: Stop, Reset, forcing a variable, changing a forced value, releasing a force and releasing all forces;
- on a real board whose program is running or paused, or with a force active: **Disconnect**, in the command bar or in the Terminal, and a change of target. The dialog says that the program goes on running with its outputs on, that it pauses with safe outputs if it reaches a breakpoint left on the board, and that the forces are released. Closing the window does not ask about the board.

A simulation is not asked, because nothing physical is at stake.

Run, pause and step are not confirmed, because they are your own explicit action. ZPLC never flashes a board, so there is no flash dialog.

## Evidence boundary

The native POSIX adapter is a host simulation. A serial connection and a cross-build board profile do not turn it into hardware-in-the-loop evidence. The catalogued profiles have zero HIL evidence references today. Use the exact Zephyr procedure of the board, and record an HIL run before you claim behaviour on the target. See [Hardware support](../reference/capabilities-evidence.md) and [Safety and limitations](../safety-and-limitations.md).

ZPLC offers the firmware build on Linux and macOS, and not on Windows. No firmware build from ZPLC on macOS or Windows is recorded yet.

## When a connection or a deploy fails

A failed connection says what was wrong with the answer:

- **Nothing answered on this port.** The port is not the one of the board, the board has no ZPLC firmware, or another program uses the port.
- **Something answered on this port, but not as the ZPLC firmware.** Another device or another firmware is on that port.
- **Its status has a field that is missing or wrong.** The message names the field. The firmware and ZPLC may be of different versions: update the older one.
- **The board was disconnected before it answered.** Check the cable.

Do not retry blindly. Inspect the selected board profile and the runtime ABI again, then follow [Recovery boundaries](../operations/recovery.md). A program deploy is not firmware recovery and does not replace the runner procedure of the board.
