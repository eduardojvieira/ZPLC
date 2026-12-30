---
slug: /release-notes
id: index
title: Release Notes
sidebar_label: Release Notes
description: What is new in ZPLC 2.1.0 and 2.0.0, what changes when you move from the release before, how to move, and the known limits.
tags: [releases, changelog]
---

# ZPLC 2.1.0 release notes

This part describes ZPLC 2.1.0, the release after 2.0.1. It says what you can now do, what changed, the steps to move
from 2.0 and the known limits. [What is new in 2.1](/docs/release-notes/whats-new) walks through the same release part
by part, with the counts of the course and of the scenes. The full record of each change is in `CHANGELOG.md` in the
repository.

## What you can now do

- **Run your program against a plant.** A plant is a model of a small machine (belts, sensors, buttons, lamps, pushers,
  a tank, manipulators) that opens as a document beside the program, in a 3D view. Your program reads its sensors and
  drives its outputs, and both advance on one clock. You can edit a scene: add parts from the catalogue, place them and
  set them in the Inspector, wire their signals to your variables in the plant map, and undo and redo those edits from
  the Edit menu. A scenario can run on a plant scene, press its panel and check its facts: true or false, an exact count,
  or a range.
- **Learn on more lessons and paths.** Learn has new lessons in Structured Text and in Ladder, a new path,
  _Structured Text from zero_, through 33 of its lessons, and paths whose lessons drive a scene of the plant and are checked against
  it.
- **Write a diagram from zero.** In the Ladder, Function Block Diagram and Sequential Function Chart editors, a pane
  above the diagram, opened by **Variables**, lists the variables of the program and declares a new one while you draw;
  in a chart it also edits the actions of a step and the priority of a transition.
- **Work with the Guide and the Plant activity.** An open lesson is the **Lesson** view of the right sidebar, with its
  stages, hints and **Check**. The Plant activity of the rail lists the signals of the open plant and the parts of a scene
  while you edit it, **Show the plant** opens the plant beside the program, and the problems of a scene are in the
  **Problems** tab under Plant.
- **Let an AI agent work through MCP.** The installer now carries `zplc-mcp`. An agent can write project files that pass a
  check first, debug in a simulation private to it with breakpoints in any of the five languages, and read a long trace in
  pieces; it also reads the scene, the plant map, the scenarios, the goal of the open lesson and the file formats. An
  assistant and the MCP server still never flash, deploy, force, start or stop a program, open a raw serial port or run a
  shell.
- **Feed the board from the plant.** The **Online** menu and a button of the plant document work with a connected board
  whose firmware offers plant I/O, and only when ZPLC knows that the board holds the open build. The command asks first,
  names the inputs that keep reading their terminals, and says
  that only the pins are held, not Modbus or MQTT; the board runs the program, the plant supplies the inputs its plant
  map binds and takes the board's output image. The status bar shows the mode with its mirroring mark and response time,
  and beside it the way back to the plant and **Stop**. The layout, theme, language and density do not end the mode;
  closing the plant tab, the project or the window, and opening another project or a lesson, ask first; a change of the
  scene, the plant map or the loaded program, another plant, a disconnection and a minimized window end it. Every end
  leaves the program stopped, or paused after a pause, with the outputs safe, and a message says so. While the link can
  miss the shortest sensor pulse of a scene, the plant document and the details of the status bar say so, and the mode
  goes on. See the known limits for the evidence it holds.

## What changed

### Ladder and Function Block Diagram

- A function block on a Ladder rung keeps its rung power when you save its parameters. In 2.0.1, saving a parameter such
  as a timer preset left the block disconnected, so it built and never started. `SR` and `RS` now take rung power too.
- **Element properties** edits every input and output pin of a function block, and a contact can read any `BOOL` output
  of a block instance, such as `C1.QU`.
- Every function of the compiler is a block, the 240 type conversions included, so a `REAL` is converted with a block
  such as `REAL_TO_INT`. `MUX` takes up to eight inputs.
- A running Ladder rung shows its power as one continuous green and heavier line, from the left rail to the element that
  cuts it, each path of a branch with its own. After Stop, and on a rung that you edit while the program runs, the wires
  are neutral. In 2.0.1 the wires between elements stayed gray, and an open contact with power on its left was drawn as
  if it conducted.
- A `BYTE`, `WORD`, `DWORD` or `LWORD` variable of a Ladder file takes an initial value, checked against its type; 2.0
  refused it.
- Ladder, FBD and SFC have a table of the variables of the program, and a variable can also be declared while you draw.
  The actions of an SFC step and the priority of a transition are edited in a panel.
- FBD draws every pin and wire of a block. An SFC condition is shown whole, or cut with "…" and whole when you point at
  it. In SFC the lines between steps and transitions are continuous, and when a panel opens over an SFC or FBD diagram
  the selected element is shown whole if any part of it was in view.
- Ladder shows the name of a contact or a coil whole, on two lines when it is long, and the properties of a function
  block say "Rung power" instead of `CONNECTED`; files do not change.
- The Ladder editor and the Ladder figures of Learn draw the variable names and every text of a function box at the
  11 px text floor. A name or a value that a box, a contact or a coil cuts ends in an ellipsis and is whole in its
  tooltip, which opens with the pointer or when you move the keyboard focus to it (Tab or the arrow keys); in a function
  box a long name keeps its start and its end (`Valve…ut1A`). A function box draws every operand, and in debug a block
  draws each output's name and value side by side, with its instance and type (`C1:CTUD`) on top. A live number is written
  whole or in E notation (`1.2E7`).
- In the SFC and FBD editors, a key typed right after inserting a step (S) or moving the cursor is no longer lost: S then
  F2 names the new step at once.
- Some diagrams that built in 2.0.1 stop building: a Ladder element that no wire reaches in a branch inside another branch,
  an FBD local variable with an address, and an FBD wire to an input that the block does not read. The message names the
  element, the variable or the wire, and [Moving from 2.0](#moving-from-20) says what to do.

### Structured Text

- String forms that 2.0.1 built into a program that did something else now stop the build at their line with a message
  that names them: `CONCAT` of a number, a string function with the wrong number of arguments, `<` or `>` between two
  strings, among others. This fixes a fault that 2.0.1 had; see [Moving from 2.0](#moving-from-20).
- A call of a function that does not exist is reported as a function that does not exist, with at most three of the
  nearest valid names, the standard ones and your own. 2.0 reported it as "it is not a string".
- `SEL` and `MUX` of two strings, and the `STRING` result of a method, can be stored in a `STRING`.
- `NOT` of an untyped integer literal takes the width of its context, as `AND`, `OR` and `XOR` do: `NOT(1)` into a
  `DWORD` gives `16#FFFFFFFE`, where 2.0 gave 0.
- A 64-bit typed literal (`LWORD#`, `ULINT#`, `LINT#`) builds as the input of `SHL`, `SHR`, `ROL`, `ROR`, `ABS`, `NEG` and
  the 64-bit conversions.
- The build refuses `+` and `-` with a `DATE`, and a `DATE` compared or combined with a `TIME`, a `TOD` or a `DT`. Before,
  most of these gave a wrong value: one day was 86400 ms. A few were right, and [Moving from 2.0](#moving-from-20) gives
  what to write in their place.
- With the application in Spanish, Problems and the editor show the messages of the compiler and of the diagrams in
  Spanish, with the names of the program or of the diagram; the command line and the Tool API keep their messages in
  English.
- The build refuses `SHL`, `SHR`, `ROL` and `ROR` of a `REAL`, an `LREAL` or a `BOOL`, and a count that is not an integer.
  Before, the result was wrong.
- A 64-bit count shifts and rotates a value of 32 bits or less correctly.

### Instruction List and boards

- Instruction List accepts `a: INT;` with no space before the colon, a text as an initial value, and negative numbers.
- The Arduino Opta shows the Ethernet settings, not the Wi-Fi ones: its firmware has no Wi-Fi.
- Two different programs of the same size no longer give files with the same CRC-32. A board or a simulator with 2.0.0 or
  2.0.1 notices a changed program that was built with 2.1, and does not restore the retained values of the earlier one.

### Running and debugging

- In a simulation, **Run** is one action: it saves the project (or asks first, as the preference **Before running and
  building** in Preferences says), builds it when the build is out of date and starts the program, with no **Connect**;
  the target selector of the command bar chooses between the simulation and the board. In 2.0 you built, connected and
  then ran.
- With a plant, Run after Stop starts a new run with the values the variables of the program had, `RETAIN` and the others
  alike, as on a board, while the plant goes on from where it stood. ZPLC shows a notice with **Reset plant** when the scene
  is not in its initial state. Run after a fault starts with a Reset, so the `RETAIN` variables return to their declared
  values. Step on a stopped or faulted plant prepares a new run the same way and runs its first scan.
- A simulation belongs to the project that started it: opening another project or a lesson stops the program the old
  project left running, as Stop does.
- On Windows, the simulation loads a program again after the first time; in 2.0.1 a later load could fail with
  "The native runtime could not load or store the program (PROGRAM_LOAD_FAILED)."
- **The Trace tab shows your program.** Each scan has the outputs and inputs of the program, up to eight of them, and
  the time counts from the start of the run. In 2.0.1 the tab had no signal of the program, the time was the clock of the
  computer, and a healthy program showed "9 halted" as its error.
- The editor and **Watch** read a value by its type. In 2.0.1 a timer or a structure could show its first bytes as a
  number, such as `Clock=131072001`, and a `SINT` or `USINT` could take in the byte next to it. The editor now shows the
  outputs of a timer or another block, and **Watch** names a member to watch.
- **Find all references** and **Go to definition** work across the five languages, the I/O mapping and the Watch table, and
  Search reads the diagrams too.
- Releasing a forced variable no longer leaves a stale force in the Watch table, and the Live I/O panel shows the same
  forces as the Watch table. Editing in the Watch table a value forced from the Live I/O panel added a second record that
  stayed after the release; on a board, two names of one address could do the same, and releasing the stale row marked
  every force unconfirmed. Bits that share a byte are now forced and released together, as the runtime does. With a
  value forced, the **Watch** list can be scrolled to its row, and the message of a value that could not be written stays
  on screen. In Spanish the **Watch** list says "(forzado)" after a forced value, and the hints of its **Forzar** boxes
  and its force errors read in Spanish.
- **A force cannot land on another program on a board.** In 2.0.1, forcing a variable on a connected board used the
  address from the build open in ZPLC even when the board ran another program, and **Watch** could show values read by
  that build's map. ZPLC now refuses a force by name unless it knows the board holds the build of the debug map, and
  says why: the board holds another program, ZPLC does not yet know which one it holds, or the firmware does not say.
  The Force box and the Value cell are disabled, and the hint of the
  Force box gives the reason and what to do; a shown force can still be released.
- **A force the board releases is reported.** In 2.0.1 a force the board released could stay in the table without a
  notice. The notice now adds up the names, says that from then on the program drove them, and stays until you
  close it or connect another board.
- **A force after eight earlier ones and a Stop is still released.** In 2.0.1, after eight forces and a Stop, the
  next force had no owner on the board and was never released.
- **Forces belong to a session with the board.** With firmware that speaks the device link, if the link is lost while
  the board holds forces, ZPLC does not open
  a new session over them: a force, a write or the release of one force is refused and says to release all forces and
  try again, while **Stop**, **Reset**, **Deploy** and **Release all forces** go through.
- **The board keeps the 30 s idle time.** With firmware that speaks the device link, ZPLC keeps its session alive
  while it is connected, also with the Terminal open or the window hidden. The board lets go of a session's forces after 30 s without
  activity; pulling a cable is never a way to release a force, and on a Raspberry Pi Pico with a second supply the
  board can wait for that 30 s. In 2.0.1 ZPLC opened a new session over forces the board still held, and a session
  could end under a force when the Terminal stayed open.
- **Stop goes first.** On a board connected by the serial port, Stop does not wait behind another command: it goes out at
  once, and ZPLC sends it again until the board confirms it, for up to 30 s. After 2 s without a confirmation, ZPLC says
  that the program may still be running. In 2.0.1 a damaged Stop was sent once and waited behind the other commands.
  Stop interrupts a deploy, and ZPLC says whether the board keeps the program it had or that it does not know. While a
  Stop is not finished, Run, a force or a write is refused with a message and does not run later. With the framed link,
  Stop also stops the board while another computer has it open; before, ZPLC refused it as in use.
- A Stop replaced by another no longer shows an error, a Stop that the board confirms clears an earlier Stop failure,
  and the notice that ZPLC waits for Stop or Reset ends when the link ends. After each line in the Terminal, ZPLC reads
  the board status once without showing it in the Terminal, so the toolbar and Stop follow what the line changed.
- On the text shell link, a force, a release, a write, a breakpoint or a Modbus address reaches the board only after the
  board shows the whole line as it was typed. In 2.0.1 one damaged character of the cable could act on another address or
  with another value, and ZPLC said OK. A line that did not arrive whole is typed again; if it still does not, ZPLC says
  that nothing changed and asks you to check the cable and try again. When ZPLC connects or begins an upload, it clears a
  line another program left typed on the shell before typing its own; in 2.0.1 it sent bare newlines that could run that line.
- On a board, a force release or leaving Plant I/O mode that meets a busy scan is retried until it goes, and a force
  counts as released only when it has gone; a console whose output is not read no longer holds the scan or blocks the
  board from releasing its forces after 30 s. The ESP32-S3 shell can receive a whole device-link line.
- An upload counts as good only when the board says that it has every byte; in 2.0.1 an upload that lost bytes could
  still end as done. On a board whose firmware reports it, the deploy dialog shows the size and CRC-32 of the program the
  board holds, and whether that is the build you are deploying or a program that will be replaced; a firmware older than
  2.1.0 says that it does not report it.
- After a new connection, **Run** starts the program that the board already holds when it is the current build, with no
  new deploy. If it is not, ZPLC says why and offers Deploy. With firmware older than 2.1.0, deploy once after each
  connection. ZPLC tries the exchange with firmware that offers the device link three times before it falls back to the
  text shell.
- The state of a board no longer stays on **Running** for some seconds after it pauses at a breakpoint.
- **`zplc-hil` stops the board or says it could not.** It repeats Stop and force release until the board confirms
  them, warns in capitals when the program may still be running, and stops the board on SIGINT (Ctrl+C), SIGTERM and
  SIGHUP (not on Windows). It handles the first Ctrl+C at a terminal, clears a line left typed before its first
  command, keeps a scenario's input forces during long runs, voids a run whose inputs changed, and refuses firmware
  built for another board, a dirty image or another commit. On a board it refuses a scenario with ticks of 100 ms or
  less and more than 12 s. On Linux and macOS it opens the port with Node, which has to be installed, because Bun
  crashes there. In 2.0.1 it crashed on Linux when it opened a port, sent Stop once, could lose forced inputs after 30
  s, accepted a record for another board, and did not handle the first Ctrl+C.
- **The HIL bench tools are safer.** They compile each program for its board's memory, confirm a stop only on a known
  stopped state, lock the serial port and limit its writes, bind plant evidence to the board and a clean firmware
  commit, check the output folder before a run, count only accepted store answers and say when a run proves nothing,
  stop a compared program when the terminal closes or is killed, wait for link loss on the board's clock, and describe
  the echo LEDs as lighting and blinking. In 2.0.1 they could compile a program for another memory size, take a paused
  or unknown state for stopped, and share the port without a write limit; the plant I/O bench tool is new in 2.1.

### Board firmware and network

- The board firmware is built with Zephyr 4.5.1, where 2.0 used 4.4.2. It corrects lost characters in long answers over
  the USB port of the Arduino Opta and the GIGA, and a store that could be written at a wrong place after a restart on
  the Nucleo-H743ZI. These are corrections of Zephyr, not measured on a board by this project.
- On the Raspberry Pi Pico, the RP2040-Zero and the ESP32-S3, the firmware notices a thread that overran its stack: the
  outputs go safe and the board starts again in STOP. The STM32 boards stop such a thread before it writes past the end,
  as in 2.0.1. The boards with a network have room for the answer to a host name that is an alias with no address, and
  the ESP32-S3 also for the first TCP connection that comes in and for the Azure and AWS provisioning at the start.
- The ESP32-S3 has memory for a TLS session; in 2.0.1 none could open there, and MQTT with TLS ended with an error at
  the first step. Whole handshakes were made on an emulated core; no connection was made from a board.
- A board makes no Azure credential before it knows the time, and asks for the time again; in 2.0.1 it made one that did
  not expire. A verified TLS connection checks the dates of the certificate, so it needs the time too: enable the time
  server with `zplc ntp enable` (or `zplc ntp server <name>` on a plant with no way to the internet). The ESP32-S3 also
  reads certificates signed with SHA-384.
- `zplc ntp sync` is refused while a program runs, because Stop would wait for the time server, and says when the server
  is off. In 2.0.1 it answered that the time was -1.
- After `zplc config reset` and a restart the board no longer uses or shows the Wi-Fi network and its password. In 2.0.1 the ESP32-S3 kept
  using them. The old data can still be readable in the memory: see the known limits.
- MQTT that you switch off, with `zplc config set mqtt_enabled 0` or `zplc config reset`, ends the session that is open. In 2.0.1 the
  board went on publishing, and took commands, until it restarted or lost the network. If the last will is on, the
  broker then publishes it, so a Sparkplug host shows the board as offline.
- The start of the services runs below the scan: while a cloud connection opens, a program that starts keeps its cycle
  and Stop answers. The memory of the crypto library has a lock, which two connections at once need. A board that loses
  its network lease no longer reports the address it had.
- The STM32F746G Discovery uses its hardware random number generator, so it can hold a key and offer authenticated
  sessions. Its Modbus RTU port (D0, D1 and D9) is in the board reference; it was built and not named.
- On the Nucleo-H743ZI, a power cut while the board saves no longer ends its saves. In 2.0.1 a cut in the middle of a
  record left what was stored readable and refused every later deploy, setting and RETAIN save until a programmer
  erased the flash. Shown on a simulated flash with the same blocks and sectors, not on a board.

### The plant

- A scene you edited and did not save counts as unsaved work: closing the project or the window offers to save it, the
  lesson **Check** asks first, and the project archive export refuses until it is saved.
- The quality of the 3D view is a preference: **Automatic** measures your computer and chooses, and **Low** serves one with
  little graphics power.
- **Undo** and **Redo** of the Edit menu act on the scene you are editing, a binding of the plant map included.
- In a narrow plant panel, the **Live I/O** rows stack one cell per line, each led by its column name, so **Set**,
  **State** and **Force** are in view without scrolling sideways. The lab replay splits into columns by its panel width,
  the replay of a run shows the whole name of its scenario, and the port types and the hint of a function-block monitor
  read with enough contrast.
- A screen reader names each control of the Live I/O faceplate by the full path of its input, such as `Mixer.Big`, so
  inputs with the same name in two programs can be told apart.

### Learn

- The checks of some lessons are stricter: they now refuse the mistake that the lesson is about, and a program that starts a
  machine by itself when a stop is released or a guard closes. **Check** also refuses more wrong programs: a division by
  4096 or a missing limit in the analog scaling lesson, and a read block started by the wrong signal in the Modbus lesson.
  When a number is wrong, it says which number it saw. A lesson that you passed stays passed; if you run **Check** on
  it again, your old program may fail. **Continue** stays in your learning path.
- The task of a lesson is in the Guide only, and no longer in the comments of its starter project. The simulation has one
  name in the whole interface.
- The course has 113 lessons in 20 modules, where 2.0 had 68 in 12, and four paths; 14 lessons are in Structured Text and
  in Ladder. Modules 12 to 19 teach with simulated plants. The Ladder path has 26 lessons instead
  of 21; it gains the TP pulse timer and the CTUD counter and closes modules 4, 5 and 7 with three programs written from
  their declarations. Learn also has new Structured Text lessons for IF, ELSIF and ELSE, the TP pulse timer, the CTUD
  counter, REAL, the bits of a WORD, a user FUNCTION, ARRAY and FOR, WHILE and REPEAT, STRUCT, global variables and
  RETAIN, and STRING. The lessons of a module follow an order in which each explanation comes before the lesson that uses
  it.
- The Learn activity shows a **Course outline** that filters the lessons by title or id. **Practice** and the **Lesson
  layout** command place the program, the plant and the Guide side by side.
- An open lesson is no longer in the left sidebar: the Guide has it at the right, and the left sidebar is hidden while the
  lesson is open there, comes back when you leave the lesson unless you changed it yourself, and its hide is not saved as
  your choice.
- The [Learn page](../learn/index.md#from-the-install-to-the-first-plant-lesson) gives the way from the install to the first
  plant lesson, with a time target of about 2 hours 15 minutes.
- **Check** publishes its run to the **Test results** tab, with the recorded signals and assertions, without leaving the
  Guide. When a check fails, the Guide names the **Test results** tab and its evidence section and offers a button to
  open **Test results**.
- **A failed Check says what your program did not do.** The Guide brings the result into view and names, in words, what
  was expected and when. In 2.0.1 it could write "expected FirstBlink.Lamp = false; observed FirstBlink.Lamp = false",
  with the address of a trace sample after it. If you close the Guide before the check ends, a notice gives the result,
  and the Guide shows it when you open it again.
- Pressing **Check** while the tests or a build run, or the tests while a check runs, no longer fails: the second one waits,
  says so and can be cancelled. In 2.0.1 it ended with "The check did not finish; try again." or without a result. When
  there is no result, ZPLC says why and what to do, and a check may now take 60 seconds on a slow computer, where 2.0.1
  stopped it at 30.
- The Reflect stage opens once the lesson passes or you choose to see the solution.
- With the classroom setting that hides solutions on, the last hint, which goes closest to the answer, is hidden in the Guide too.
- The step-bits lesson has a worked example that follows one car wash scan by scan.
- The Ladder rungs of a reading page and of its try-it lab fit their column: empty cells narrow, so the coil is in view
  without scrolling sideways.
- Long quiz answers wrap inside their box, and the hint of an on/off switch sits under its label.
- The lesson guide saves the last stage you had open in a small private file (the lesson id and stage key only), so the
  assistant and `zplc://lesson/current` can read it; it stays while the lesson is open, also after you close ZPLC, and
  is removed when the lesson closes or another project opens. Hidden solutions are unchanged.

### The workbench

- The tabs under the editor are fewer: Output, Problems, **Test results**, Trace and Watch stay. The interlocks are in
  the **Tests** activity, which lists the tests and runs them; the review of a change and the plant are documents of the
  editor area; the Agent tab is the **Assistant**, in the right sidebar; and Terminal shows for a board, or once you
  open it.
- **Output** keeps errors, warnings, successes and steps when the detailed lines are many. Before, after a failed deploy
  the reason could be gone.
- **Go back** and **Go forward** return to the places you visited (`Alt+Left` and `Alt+Right`; `Ctrl+-` and
  `Ctrl+Shift+-` on macOS), the editor area can be split in two groups or a document maximised, and the navigator creates
  programs, function blocks, functions, data types, global variables and tasks by name, and renames, moves, duplicates
  and deletes them there; 2.0 did this only for files, in the Files mode. **Reset the layout** puts the regions back as
  at the first start and drops a sidebar width saved a moment before the reset.
- Renaming or moving a file with unsaved changes, or a folder that holds one, no longer closes it and loses them. In 2.0 that
  could happen when the Explorer was reading the project at the same moment.
- Opening a declaration, a problem or a search result just after a file of the project was written goes to its place. Before,
  the file could open with the cursor on line 1.
- **Preferences** is a document of its own, open with or without a project.
- A change made outside ZPLC to `zplc.json`, a scenario or a plant file is picked up without a restart, and the notice of
  a changed file offers **What changed**, **Restore** and, with unsaved changes, **Compare**.
- The command palette keeps what you type when a file finishes opening behind it, or when a **Run**, **Pause** or
  **Connect** started by the keyboard ends, and also finds files, PLC objects, I/O points, lessons, preferences and
  scenes.
- In a narrow sidebar or panel, a search result shows its whole line instead of ending in "…". A long project name at the
  head of the Project view takes a line of its own and wraps instead of ending in "...".
- ZPLC no longer reads every example project and the text of every lesson before it shows its window: the examples load
  when you open the first one, and the lessons after the window shows.
- A sidebar that was hidden when ZPLC started opens at 280 px. In 2.0 it could open at its minimum of 200 px.
- With reduced motion set in the system, the Inspector opens and stays open.
- Drop-downs take the control height of the chosen density.
- With **Project settings** active, Save saves `zplc.json` instead of the program behind it; **Save all** also saves the
  bindings of a plant map edited outside a scene edit, and closing the project or the window asks about them.
- `Ctrl+S` in a field first applies what was typed there; a value the field refuses is not saved, and you are told which
  field. `Ctrl+S` saves with the focus in a field of the Inspector or of a form, and with a configuration editor active
  (tasks, I/O, the plant map) Save saves that configuration, not the program.
- A command chosen in the palette runs at once, so a key pressed right after it no longer types into the editor you left.
- Notifications appear in the status rail, under the command bar, and cover no control. In 2.0 they covered the lower
  right corner.
- When the toolbar fails, its error takes one row and the activity rail stays in the window. The unsaved-tab answers are
  translated, a deploy mismatch is easier to read in the dark theme, and the Watch addresses are readable in the light
  theme.
- Every dialog has one left edge for its title, fields, tables and buttons, and answers that do not fit on one row go on a
  second one. Closing a tab or the project with unsaved changes asks **Unsaved changes before you close**, in the
  language of the interface, with **Cancel**, **Discard and close** and the save answer.
- A button label wider than its place, such as **Check declared interlocks** in Tests, wraps instead of running out of the
  panel, and a narrow Ladder editor moves **Fit to view** and **Add rung** under the program name.
- In the **Communication** editor every MQTT and Modbus field has a visible label, and the empty **Trace** says that
  **Step one cycle** collects trace samples after **Run** and then **Pause**.
- In Spanish, the reason why breakpoints are not active in a project with more than one task and the hover of a breakpoint
  dot are translated, a failed region is named in Spanish, the Welcome page says "usted", and a single new line reads
  "1 nuevo".
- **Problems** shows the warnings of a build, in English and Spanish, and a click opens their place. Before, only the
  command line showed them. The live check of Structured Text obeys the `warnings` option of the project.
- New projects keep their global variables in `src/globals.st`, which **Build** reads. Before, they were in
  `src/globals.gvl`, which no build reads. If a project has a `.gvl` file, Build warns that it does not read it and says
  how to move its variables. The project builds as before, and ZPLC does not change the file.
- After a crash, the offer to restore modified files shows when each file was kept in the language of the application, and
  its whole line can be read.

### Keyboard and screen reader

- Tab and Shift+Tab no longer leave the lesson reading page, or any dialog, from a radio group such as the answers of a
  quiz: the focus wraps inside it. Shift+Tab from the title of a reading page goes to **Practice**, and the serial-port
  dialog opens with the focus on the selected port.
- **Ctrl+Alt+C** (`Cmd+Option+C` on macOS) takes the keyboard to the command bar, and a second press takes it back to where
  you were.
- After **Run**, **Pause** or **Connect** by the keyboard, a command palette or dialog opened while the action was in
  flight keeps the focus.
- A screen reader can tell the self-check questions of a reading page apart: each is a landmark named by its question,
  and the title block is no longer an unnamed one.

### The documentation site

- The documentation has the design of the rest of the site: shorter lines, tables and notes that read better on a phone, a
  diagram whose words can be read there, and code that shows `>=` and `<>` as the signs that you type.
- In Spanish, the navbar shows "ZPLC" whole at 1024 px, and the search box, the search page, the color mode name, the
  admonition titles and the new-tab link label read in Spanish.

### AI and MCP

- The MCP panel writes the full path of the `zplc-mcp` the installer carries, the same executable as the separate
  download, which remains, into the configuration of your client. That `zplc-mcp` finds the simulator installed beside
  it, so an agent connected from **Connect an AI agent (MCP)** runs scenarios and debugging sessions, and **Run
  self-check** says it is ready, without setting `ZPLC_NATIVE_SIM_BIN`.
- `workspace_write` writes programs, `zplc.json`, scenarios and plant files only after they pass the check
  `workspace_check_write` runs; no tool deletes or renames a file.
- An AI agent also reads the scene, the plant map, the scenarios, the goal and last open stage of the lesson and the
  file formats: the MCP server has 26 tools and 26 resources, where 2.0 had 15 of each.
- Six `debug_*` tools run a private debug session: an agent stops at a breakpoint in any of the five languages, steps,
  sets inputs or plant actions and reads variables, function block members, SFC steps and plant facts by name; two
  sessions at most, each stopped after 300 s idle or when the client disconnects.
- `trace_get` answers the changes, a window of samples or a summary per signal. A whole trace over 512 KiB is refused with
  the modes to use instead, and a trace file over 16 MiB is refused before it is read.
- `trace_get`, `simulation_start`, `simulation_step` and `runtime_snapshot` say why a run left no trace (the time limit,
  no simulator, a program that does not compile) and what to do next. Before, the answer was a bare `MCP_INTERNAL_ERROR`.
- Every reply that carries `execution` also carries `audit`, and a wrong scenario, signal or mode is answered with the
  valid values.
- The MCP server also answers clients of the 2025 revisions of the protocol, which open with `initialize`; 2.0 refused them.
- The Assistant opens with its context attached from a problem, a failed test, a lesson or a selection, remembers the last
  three exchanges, turns the places its answer names into links, and has a **Test connection** button for its provider.
- In a lesson, the Assistant is told to give a hint first and a solution only when you ask for it plainly, and never while the
  classroom setting hides solutions.
- When the AI provider refuses a request, ZPLC says why: the key, a model it does not know, a limit of requests, an error of
  the provider or a network that does not reach it. A provider on your own computer needs no key.
- On macOS, ZPLC no longer opens the system keychain when it starts, unless an AI provider is enabled.

## Moving from 2.0

A 2.0.1 project opens in 2.1 as it is: what changes is in the build, in `trace_get` and in the firmware of the board.

1. Build the project. A string form that 2.0 built into a program that did something else now stops the build at its own
   line, and the message says what to write instead. For example, join three strings with `CONCAT(CONCAT(a, b), c)`, and
   order two strings with `STRCMP(a, b) < 0`. A `VAR_EXTERNAL` in a function block or a method must now name a
   `VAR_GLOBAL` of the same type, and must not share its name with a variable of the block or the method. A
   `REF_TO STRING` given to a string function needs `^`: write `LEN(p^)`. A project that uses `+` or `-` with a `DATE`, or
   mixes a `DATE` with a `TIME`, a `TOD` or a `DT`, stops building:
   - For the days between two dates write `(UDINT_TO_DINT(d) - UDINT_TO_DINT(e)) / 86400`. It takes the place of
     `TIME_TO_DINT(d - e) / 86400`, which was right in 2.0, and holds for dates up to 24855 days (68 years) apart.
   - For the next day write `SEL(TRUE, d, UDINT_TO_DINT(d) + 86400)`. It takes the place of `d + 86400`, which was right too.
   - In LD and FBD, place a block written in Structured Text that does it.
   - For a date with its time use `DATE_AND_TIME` (`DT`). The difference of two is a `TIME`, right up to 49 days; past that
     it wraps with no message.

   A project that shifts or rotates a `REAL`, an `LREAL` or a `BOOL`, or by a count that is not an integer, stops building
   too: use `*` or `/`, or convert the value first. In Instruction List, write the initial value of an `INT`, a `BOOL` or a
   `TIME` without quotes: `n : INT := '5';` built in 2.0 and is refused now.

   Some Ladder and Function Block Diagram programs stop building too. None of the examples, lessons or new-file templates of
   2.0.1 does.
   - **Ladder: "no wire reaches this element".** One case built in 2.0.1: a parallel branch inside another one, with an
     element on the row that the inner branch added, to the left of the column where the inner branch starts. The 2.0.1 editor
     drew a wire through that cell; 2.1 draws none.
     - A **coil** or a **function block** there took power as 2.0.1 drew it: from the point where the outer branch starts,
       through any contact before it on its row. To keep it, delete it there and put it in a rung of its own, above this
       one, with the contacts that lead to the outer branch and those before it on its row in front of it. For a function
       block, give the new one the same instance name and type its preset again: the build does not stop without them. 2.0.1
       ignored the output of a function block there for the output of the rung.
     - A **contact** or a **comparison** (a function box such as `GT`) there was drawn on the wire, but 2.0.1 ignored it for
       the output of the rung: it worked the comparison out, and its result did not reach the rung. Delete it, and the
       output is the one that 2.0.1 built. If the rung needs that contact or comparison, delete it there, insert a parallel
       branch around the contact above it and put it on the new row. The output then changes: check the machine that it
       drives first.
   - **FBD: "it does not read the input".** A wire goes to an input that the block does not have in the editor, such as `IN3`
     of a `MAX`, in a file written by hand or by another program. The wire did nothing: `MAX` of 1, 2 and 9, with the 9 on
     `IN3`, gave 2. Remove the wire to keep what 2.0.1 did, or chain two `MAX` blocks to compare three values. If it is a
     `NOT` with a second input, put a new `NOT` in its place.
   - **FBD: "a local variable takes no address".** A local variable has an address, such as `Motor` with `%QX0.0`, `%IX0.0`
     or `%MX0.0`. 2.0.1 built the program and ignored the address without a message: a local `Motor` at `%QX0.0` never
     moved the output. The editor of 2.0.1 has no field for the address of a local variable, so this is a file written by
     hand or by another program. Delete the address, and the program is the one that 2.0.1 built. If the variable had to
     read an input or move an output, change its section to Input or Output; the program then reads or moves it, so check
     the machine first.

   If the project has a `src/globals.gvl` file from a new project of 2.0.1, Build warns that it does not read it: move
   its `VAR_GLOBAL` block into a Structured Text file of `src`, such as `src/globals.st` ([Projects](../ide/projects.md));
   ZPLC does not change the `.gvl` file.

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
5. If an MCP client calls `trace_get` with only `scenarioId`, or reads `zplc://runtime/trace/{scenarioId}`, it now gets
   the changes of the run. To get the whole trace as 2.0 answered it, call `trace_get` with `mode: "full"`. `mode: "full"`
   takes no other option: a call that adds `signals`, `watchSignals`, `limit`, `fromSample`, `fromMs`, `toMs` or
   `includeInputs` is refused with `MCP_INVALID_ARGUMENTS`.
6. Check a program that stores `LEN`, `FIND`, `STRCMP`, `UPTIME` or `CYCLE_TIME` in a `REAL` or an `LREAL`, or computes
   with one: the value changes and the build gives no error. The `INT` of `LEN`, `FIND` and `STRCMP` now converts as an
   `INT` variable does, and the `DINT` of `UPTIME` and `CYCLE_TIME` as a `DINT` variable does. In 2.0 the integer was
   stored as the bits of a `REAL`, so `r := LEN(s)` gave a value near zero. A program that relied on that value was
   already wrong.

The full list of breaking changes, with what to write instead of each form, is under `Breaking changes` in `CHANGELOG.md`.

## Known limits

Each limit says the level of evidence it holds: host (tests on a computer), QEMU, target, HIL (hardware in the loop) or
manual.

- In FBD and Ladder the build refuses `SEL` and `MUX` with `STRING` inputs; in Structured Text they select strings. Write
  an `IF` in Structured Text. Evidence: host.
- An untyped integer literal is 32 bits wide, so `ROL(16#8000, 1)` into a `WORD` gives 0. Write `ROL(WORD#16#8000, 1)`
  to rotate within 16 bits; the same holds for `ROR`, `SHL` and `SHR`. Evidence: host.
- No call can read a `VAR_OUTPUT` or a `VAR_IN_OUT` of a `FUNCTION`; the build warns at the declaration. Return the value as
  the result, or use a `FUNCTION_BLOCK`. Left to 2.2. Evidence: host.
- A `DATE` after 19 January 2038 compares as earlier than one up to that day: `D#2040-01-01 > D#2037-01-01` is `FALSE`.
  `MAX`, `MIN` and `LIMIT` choose wrongly for the same reason, and no message says it. `=` and `<>` are right, and so are
  the days between the two dates. The correction is planned for 2.2. Evidence: host.
- ZPLC does not send the communication settings of a project (Modbus, MQTT, Wi-Fi, cloud) to a board, as in 2.0.1: a deploy
  carries the program. Type them in the console of the board; see [Connectivity](../runtime/connectivity.md). An action that sends them is planned
  for 2.2. Evidence: host (read in the code).
- A scenario checks BOOL outputs and numeric program variables, not text; a text output reaches it only through the plant
  it drives. For the same reason **Check** of the lesson `st-strings` reads only `Fits` and `LineOk`: it can pass a program
  that does not build the alarm text. Compare your text with the reference solution. Left to 2.2. Evidence: host
  (`lessonKnownLimits.test.ts`).
- On Windows the simulator has no Modbus or MQTT blocks, no loopback and no device link, as in 2.0.1. The lessons that
  need them (`modbus-coil-fbd`, `modbus-register-round-trip`, `mqtt-publish-subscribe`) say so when they open, and run on
  Linux and macOS. Evidence: host (read in the build configuration).
- The 3D view of the plant has not been checked on macOS: the hosted macOS test machine has no WebGL 2, and nobody has looked
  at it on a Mac yet. Evidence: none yet.
- **Feed the board from the plant** is tested with a fake board, the native simulator (host) and the board builds (`cross-build`). The
  proof on a physical board is pending its bench record, and on Windows and macOS it is not measured. Every board is at
  the `cross-build` level: it builds, and no board has a passing hardware record yet. Evidence: host and `cross-build`;
  HIL pending.
- Stop, deploys and uploads over the serial links, and the rules of the bench tools, are tested with the firmware
  application on a computer; no board has proven them yet. Evidence: host.
- The Assistant does not carry out several steps by itself; that is left to 2.2. An agent works through the MCP server
  from a client outside ZPLC. Evidence: manual (a decision of this release, not a measurement).
- In Spanish the starter projects keep their English names, such as "Rack starter" and "Motor Plant starter", in the
  title bar: a project name is yours once the project is created, and ZPLC does not translate it. Left to 2.2. Evidence:
  host (seen in screen captures, not measured).
- **Feed the board from the plant** needs the serial link of the board. It does not work over the network: the firmware has
  no network transport for the link with ZPLC. Left to a later release. Evidence: host (read in the code). The proof of the
  serial link on a physical board is pending.
- In Plant I/O mode ZPLC reads the late and rejected counts of the board and does not show them; showing them is left to
  2.2. See [what you can see while it runs](../plant/io-mode.md#what-you-can-see-while-it-runs). Evidence: host (read in
  the code); no board was measured.
- **Find all references** does not read the plant map (`plant-map.json`): it lists the uses in the five languages, the I/O
  mapping, the Watch table and the scenarios. Left to 2.2. Evidence: host (read in the code).
- A teacher cannot set a path for a class: ZPLC has no class list. Tell the class which path to open on the Learn home
  and to choose **Continue the path:**. Left to 2.2. Evidence: host (read in the code).
- The controller view does not open in 2.1: no step of the application shows it. Whether it returns is decided in 2.2.
  Evidence: host (read in the code; the screen captures find no way to open it).
- With the Simulation target, the Terminal says "Use the shared connection from the toolbar" beside its own
  **Connect**, while in simulation the toolbar has no **Connect**. Left to 2.2. Evidence: host (screen captures).
- A few names and places differ for the same thing: Network and Target have a breadcrumb and the plant map has none,
  Project settings says **Save config** where the editors say **Save configuration**, and the Learn home offers
  **Continue the path:** before any lesson is passed. Left to 2.2. Evidence: host (screen captures).
- In the plant lessons, the document under the 3D view lists the fault controls and the item controls before the status
  line, so in the fault lessons they take more room than the plant. Left to 2.2. Evidence: host (screen captures of the
  packaged application on Linux).
- In a Ladder rung, a function block with more than three outputs shows two of them and a mark such as "+2" while it runs,
  and a function box with four or more operands shortens their names. **Element properties** has them whole. Evidence: host.
- **Watch** and the editor show no value for an enumeration that is inside a function block or a structure; the row of
  **Watch** says so. An enumeration declared in a program or as a global shows its number. Evidence: host.
- The opening view of the plant leaves room around some scenes, and _Three-axis palletizing_ opens off centre. Move the
  camera, or choose **Fit scene**. Left to 2.2. Evidence: host (screen captures).
- After `zplc config reset` and a restart a board stops using and showing the Wi-Fi, MQTT and Azure keys, and after
  `zplc cert erase` it no longer has the certificate or the private key that you uploaded, but the old data can still be
  readable in its memory for a person who has the board and a programmer. The same holds for a key that you replaced with
  another. The certificate and key that a board received from AWS fleet provisioning stay whole: no command removes them.
  Before you hand a board over, change those keys and revoke those certificates: see
  [Before you hand the board to someone else](../operations/shell.md#before-you-hand-the-board-to-someone-else). It holds
  for every board. Erasing the old data is planned for 2.2. Evidence: host (a simulated flash); no board was measured.
- In a very low window, a long list of files to recover can be taller than the window, and the dialog does not scroll.
  Evidence: host (read in the code).
- In a Spanish lesson the program stays in English, its names and comments included. This is a decision of the course.
  Evidence: manual (a decision of the course).
- Not every state of the interface was looked at: 119 states of 55 surfaces have no screen capture, on an installer or in
  development: for example, an editor with a forced value or a deploy in progress. Some need a board. Evidence: none for how
  those states look.

# ZPLC 2.0.0 release notes

ZPLC 2.0 is a new major version of the application, the compiler and the runtime. This page says what you can now do,
what stops working, the steps to move from 1.x, and what has not been verified. The full engineering record is in
`CHANGELOG.md` in the repository.

## Highlights

- **A course inside the application.** Learn has 68 lessons in English and Spanish, a Ladder path that starts at zero,
  and a hardware track for the Raspberry Pi Pico and the ESP32-S3-DevKitC-1.
- **Reading pages with a lab inside.** Ladder lessons open on a page over the workbench that you can try without leaving it.
- **Ladder function boxes.** Comparison, math and other functions sit in a rung with EN and ENO wires.
- **A simulator that follows the target.** The same scheduler core runs on your computer and in the firmware.
- **Five languages, one bytecode.** Structured Text, Instruction List, Ladder, Function Block Diagram and Sequential
  Function Chart compile to one format.
- **Documentation you can trust.** Function names, settings, shell commands, file paths, counts and code samples on the
  site are checked against the repository by CI, in English and in Spanish.

## What changed for you

### Learn reading mode and the Ladder path

Learn now teaches in two steps. A lesson that has a **reading page** opens it first, over the workbench: a
short explanation, drawings of Ladder rungs, and a **try-it lab**. **Practice** closes the page and opens the lesson
beside the editor, **Back to course** returns to the Learn home, and **Read again** on the lesson panel brings the page
back.

![The Ladder path of the Learn home, with its first lesson ready to start](/img/screens/learn-path-en.png)

The **Ladder path**, called _Ladder diagram from zero_, is the first path of the Learn home. It is a complete course for
someone who has never programmed a PLC: what a PLC is, the scan cycle, contacts and coils, series and parallel, sets and
resets, timers, edges and counters, sequences, function blocks, diagnosis in the simulator, and a final project, a packing
station. Every lesson of the path has a reading page.

![The reading page of the first lesson: an explanation, with the lab further down](/img/screens/learn-reading-en.png)

The lab is a small simulation inside the page. It does nothing on its own: you press **Run**, then press and hold a button
or switch a switch, and you see the power flow along the rungs, the lamps and a timing chart. It runs on the WebAssembly
build of the same runtime as the simulator, so it is a host result.

![The try-it lab of the first lesson, running, with the porch light lit](/img/screens/learn-lab-en.png)

You still practise and are graded in the editor: **Check** runs your saved program against the scenario of the lesson. See
[Learn](../learn/index.md) and the [course outline](../learn/course-outline.md).

### Ladder function boxes

A Ladder rung can now hold IEC functions as boxes with **EN** and **ENO**: comparisons, math and scaling among them. EN is
the power that reaches the box and ENO is the power that leaves it. You pick a box from the **Functions** group of the
palette, bind its operands to variables, and see each operand, the output and both wires live while you monitor. Several
boxes may write one variable. The [Ladder reference](../reference/language-ld.md#function-boxes) has the list and the rules.

![A Ladder rung of the compare-and-math lesson project, with ADD and MOVE function boxes in the editor](/img/screens/ld-function-box-en.png)

### The application

- **ZPLC saves your work and tells you what happened.** It keeps a copy of every modified file and offers it back after a
  crash, shows each build, save, deploy and test result as a notification that opens its details, can cancel a long
  operation, and keeps the preferences you set. A project exports to one archive and imports back byte for byte.
- **The project tree does more.** New folder, rename, move and duplicate keep the open tabs and breakpoints, a change made
  outside ZPLC is picked up, and a folder of library blocks is offered to every editor.
- **Boards are described once.** `firmware/app/boards/boards.json` holds the channels, addresses and safe values of each
  board. The I/O mapping editor reads it, and a variable on an address the board does not have is a build error.
- **An assistant that proposes and a person who decides.** The optional AI assistant and the MCP server can read your
  project and propose changes in a candidate change set, which you review and save. They cannot flash, deploy, force a
  value, start or stop a program, open a serial port or run a shell ([AI and MCP](../guides/ai-and-mcp.md)).
- **ZPLC tells you about a newer release.** With the optional check turned on, a dismissible notice names the release.
  Nothing is downloaded or installed.

### The language and the simulation

- **The language is more correct.** `LREAL` and the 64-bit integers work, structures, enumerations and arrays keep their
  declared width, strings no longer modify their arguments, the timers and counters follow IEC 61131-3, and a build says
  which element of an IL, Ladder, FBD or SFC file a message is about.
- **Simulation is closer to the target.** Tasks of different intervals run, each released on its own interval, a deadline
  miss is counted, any input of the running program can be set or forced, and `VAR RETAIN` values are kept from one run to
  the next.
- **The simulation falls back to the browser engine.** When the native runtime cannot start, ZPLC runs the same core built
  to WebAssembly. The status bar says **WASM fallback · degraded** and lists what it lacks.
- **Scenario tests give the same answer everywhere.** The application, the command line and the MCP server run them the
  same way, and the **Interlocks** tab lists which pairs of outputs are asserted never to be on together.
- **A project declares the safe value of an output**, and the build carries it with the program.

### Boards and releases

- **A controller is safe on a plant network by default.** MQTT is off until an operator names a broker, TLS verifies the
  certificate, no command prints a credential, and no message from Modbus, MQTT or a cloud service can start or stop the
  program, set a force or load a program.
- **A release carries the firmware of every board**, with its checksum and the evidence level of its board. In **Project
  settings**, **Target**, ZPLC shows the image of your board and the steps to flash it. ZPLC does not flash: you do.
- **The Linux packages let you open a board's serial port**, through a udev rule for the boards whose USB identifier is
  recorded.
- **Releases are made by a pipeline you can read.** A rehearsal runs everything and publishes nothing, the notes say which
  check each file passed, and every file has a checksum and a build attestation.
- **The documentation was rewritten.** One page for each task, a tutorial with a real screenshot for each step, guides for
  Modbus, MQTT and Sparkplug B, the cloud blocks, mapping I/O, forcing values, retained values, scenario tests, project
  archives, the command line, debugging, AI and MCP, and porting. The reference pages are generated from the source.

## Breaking changes

- **Rebuild every program and reflash every board.** The binary contract has a draft counter, and a program or a firmware
  image of another draft is refused by the loader, the runtime, the firmware shell and the application, with both numbers.
- **A `VAR_IN_OUT` of a function block is passed by reference.** A block called without binding it faults; rebuild programs
  that declare one.
- **Event and interrupt tasks fail the build.** A task with `trigger` `event` or `interrupt` is an error at its definition
  in `zplc.json`; use `cyclic`.
- **The default MQTT broker is gone.** A controller that relied on `test.mosquitto.org` has MQTT off until its operator
  names a broker, and the default transport is TLS on port 8883 with the certificate verified.
- **The board file moved.** `supported-boards.v1.5.0.json` is replaced by `firmware/app/boards/boards.json`.
- **A text no longer converts to a number, a `BOOL` or a time**, and a constant array index outside the bounds is a build
  error. Programs that relied on either now fail to build, with the line.
- **A rebuild discards retained values**, because a program that differs by one byte has another identity. The runtime of
  2.0.0 and 2.0.1 misses a changed program whose code has the same size
  ([Retained variables](../guides/retained-variables.md#3-what-discards-the-values)).
- **There is no hosted browser build.** ZPLC is the desktop application. The WebAssembly fallback of the simulator stays.
- **The consecutive deadline misses that latch a fault are 3 instead of 1** on every runtime
  (`CONFIG_ZPLC_DEADLINE_MISS_LIMIT`; set it to 1 for the earlier behavior).

## Migration from 1.x

1. Rebuild every program with this version and reflash every board with firmware of the same version.
2. Run `zplc-cli migrate-preview` on a version 1 project and read the difference before you accept it:
   [Migrate a v1 project](../ide/migration-v1-to-v2.md).
3. Name the MQTT broker of every controller that used the old default, and install its CA certificate, or set the
   transport you need.
4. Change a task that used `event` or `interrupt` to a cyclic task.
5. Read the board file from `firmware/app/boards/boards.json` in any tool of yours that read the versioned file.
6. The product is called ZPLC, and the application stores its data in a folder named `ZPLC`. On the first start it copies
   the folder of the release candidates (`ZPLC IDE`) once and leaves the old folder in place. A stored AI assistant key
   may need to be entered again.
7. Installer files are named `zplc-<version>-<os>-<arch>`: [Install ZPLC](../getting-started/install.md).

## Known issues

- **No board has been flashed, booted or run.** Every board is at the `cross-build` level, and nothing is verified on a
  physical device ([Hardware support](../reference/capabilities-evidence.md)). The steps of
  [Your first board](../tutorials/first-board.md) have not been executed.
- **No communication exchange was tested with a real device, broker or service.** The Modbus, MQTT, Sparkplug B and cloud
  blocks were tested against stand-ins and loopback servers, and no cloud block was verified against a service. The
  handshake of the communication blocks and the separation of the four Modbus data areas are not final.
- **Retained values** are proven on the host, `native_sim` and the simulator only; every shipped board profile turns persistence on, and no board has been measured.
- **TLS is off on the Nucleo-H743ZI and the Arduino Opta** until their random generator is verified on the board, so MQTT
  runs over plain TCP there.
- **The browser runtime is degraded.** It was run on one engine, its timing is the browser's, its communication blocks
  answer `STATUS` 10, and it has no serial port and no pins ([Browser runtime](../runtime/browser-runtime.md)).
- **The installers are unsigned.** Windows asks you to confirm the first launch and macOS needs **Open Anyway**
  ([Install ZPLC](../getting-started/install.md)).
- **The installers were not launched by a hosted run.** The release workflow installs or mounts and launches every
  installer format on its own system before it makes the draft, but no hosted release run has executed them yet.
- **Timing is not measured on any board**, and ZPLC is not a safety PLC.

## Evidence boundaries

- Host, simulation, cross-build and workflow evidence do not establish bench results, target timing, electrical behavior,
  board qualification or safety certification.
- Linux artifacts are checksummed and attested; they are not signed.
- AI and MCP do not initiate flash, deploy, force, RUN/STOP, recovery, raw serial or shell actions.
- A hardware claim needs a traceable physical test for the board and the exact commit: build, flash, identity and hash,
  deploy, a golden scenario, reboot and persistence, safe outputs, and timing. See
  [Hardware in the loop](../development/hardware-in-the-loop.md).

Do not infer feature parity, timing performance or physical safety from this page or from the presence of source code.

What ZPLC does not do, and what to test before it runs a machine: [Safety and limitations](../safety-and-limitations.md).
