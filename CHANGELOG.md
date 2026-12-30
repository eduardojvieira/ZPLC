# Changelog

All notable changes are documented here.

Each version has a section with up to five parts, in this order. The release notes
of a version are built from the first four, so write them for a person who uses
ZPLC and not for one who changes it:

- `### What changed for you`: what a user can now do, or sees differently, in a
  sentence each. No requirement identifiers, no file names unless the user types them.
- `### Breaking changes`: what stops working or must be done differently. Say
  what, and what to do instead. `None.` when nothing breaks.
- `### Migration`: the steps to move from the previous release, in order.
- `### Known limits`: what does not work or has not been verified in this release,
  at the evidence level it is known to hold at.
- `### Details for contributors`: the engineering record, with the requirement
  identifiers and the evidence. It stays in this file and is not in the release notes.

A section of an older release that has none of these headings is read as a list of
changes. The entry of a release is written under `## Unreleased` and takes its date
and version when the release is cut (see `RELEASING.md`).

## Unreleased

### What changed for you

- **A simulated plant.** Your program can run against a model of a small machine, in a 3D view that opens as a document
  beside it: 21 scenes, from one belt and one sensor to a warehouse with a stacker crane, made of belts, sensors, buttons,
  lamps, a tank, manipulators and stations. The plant and the program advance on one clock. The four plants of 2.0 (motor,
  conveyor, tank and pedestrian crossing) keep their schematic. The quality of the 3D view is a preference: **Automatic**
  measures your computer and chooses, and **Low** serves one with little graphics power.
- With a plant, Run after Stop starts a new run of the program with the values its variables had, `RETAIN` and the others
  alike, as on a board, while the plant goes on from where it stood; a notice offers **Reset plant** when the scene is not
  in its initial state. Run after a fault starts with a Reset, which returns the `RETAIN` variables to their declared
  values. Step on a stopped or faulted plant prepares a new run the same way.
- **A scene editor.** You build a scene or change one: add parts, place them and set them in the Inspector, and bind their
  signals to your variables in the plant map editor, which also writes the declarations. **Undo** and **Redo** of the Edit
  menu act on the scene, bindings included; its problems are in the **Problems** tab under Plant; and an edited scene
  counts as unsaved work when you save all, close the project or the window, run a lesson **Check** or export the project.
- The **Plant** activity of the rail lists the signals of the open plant and the parts of a scene while you edit it, and
  **Show the plant** opens the plant.
- **Feed the board from the plant** (the Online menu and a button of the plant document) works with a connected board
  whose firmware offers plant I/O: it asks for confirmation first, names the inputs that keep reading their terminals and
  says that only the pins are held, not Modbus or MQTT. The status bar shows the mode with its mirroring mark and response
  time, and beside it the way back to the plant and the stop. The layout of the window, the theme, the language and the
  density do not end the mode. Closing the tab of the plant, the project or the window, and opening another project or a
  lesson, ask first. Over anything that covers the plant, the status bar keeps the mark of the mode and its stop. A change
  of the scene, the plant map or the loaded program, another plant, a disconnection and a minimized window end it. Every
  end leaves the program stopped, or paused after a pause, with the outputs safe, and a message says so. While the link
  can miss the shortest sensor pulse of the scene, the plant document and the details of the status bar say so, and the
  mode goes on. No physical board has proven it yet: see the known limits.
- A scenario can run on a plant scene, press its panel and check its facts: true or false, an exact count, or a range.
- **The course grew.** It has 113 lessons in 20 modules, 14 of them in Structured Text and in Ladder, where 2.0 had 68 in 12
  modules. Modules 12 to 19 teach with simulated plants, and three new paths join the Ladder one: _Structured Text from
  zero_, through 33 of the lessons, for someone who has never programmed a PLC, _Structured Text on simulated plants_ and
  _Ladder diagram on simulated plants_.
- New lessons in Structured Text before the plants: IF, ELSIF and ELSE (`st-if-then-else`), the TP pulse timer
  (`timer-pulse-tp`), the CTUD up-down counter (`counter-down-up-down`), REAL (`st-real-numbers`), the bits of a WORD
  (`st-bits-and-words`), a user FUNCTION (`st-user-function`), ARRAY and FOR (`st-arrays-for`), WHILE and REPEAT
  (`st-while-repeat`), STRUCT (`st-structures`), global variables and RETAIN (`st-global-variables`) and STRING
  (`st-strings`).
- The Ladder path goes through 26 of the lessons, where it went through 21. It gains the TP timer (`timer-pulse-tp-ladder`), the CTUD counter
  (`counter-down-up-down-ladder`) and the closing exercises of modules 4, 5 and 7, each a program written from its
  declarations: _Scaling a pressure transmitter in Ladder: a compressor between two limits_, _A whole sequence in Ladder:
  the cycle of a parts washer_ and _Three blocks for a spray booth in Ladder_. The step-bits lesson has a worked example
  that follows one car wash scan by scan.
- The lessons of a module now follow an order in which each explanation comes before the lesson that uses it, so
  `mqtt-publish-subscribe` is one place later in module 10.
- **The Guide.** An open lesson is the **Lesson** view of the right sidebar, with its stages, its hints and a bar that keeps
  **Check** in view, and the Learn activity shows a **Course outline** that you can filter by title or id. **Practice** and
  the **Lesson layout** command place the program, the plant and the Guide side by side. The primary sidebar is hidden
  while a lesson is open there, comes back when you leave the lesson unless you changed it yourself, and this hide is not
  saved as your choice.
- The checks of some lessons are stricter: they now refuse the mistake that the lesson is about, and a program that starts a
  machine by itself when a stop is released or a guard closes. A lesson that you passed stays passed; if you run **Check** on
  it again, your old program may fail. **Continue** stays in your learning path.
- The Reflect stage of a lesson opens once the lesson passes or you choose to see the solution. With the classroom setting
  that hides solutions on, the last hint, which goes closest to the answer, is hidden too.
- **Check** publishes its scenario run to the **Test results** tab, with the recorded signals and assertions under
  **Details** → **Scenario evidence (recorded test result)**, without leaving the lesson. When it fails, the Guide names
  that tab and offers a button to open it.
- The Ladder rungs of a reading page and its try-it lab fit their column: empty cells narrow, so the coil is in view
  without scrolling sideways. Long quiz answers wrap inside their box, and the hint of an on/off switch sits under its
  label.
- **Run is one action in a simulation.** It saves the project, builds it when the build is out of date and starts the
  program, with no **Connect**; the target selector of the command bar chooses between the simulation and the board.
  Whether Run saves first or asks is the preference **Before running and building**. In 2.0 you built, connected and then
  ran.
- A simulation belongs to the project that started it: opening another project or a lesson stops the program the old
  project left running, as Stop does.
- On Windows, the simulation loads a program again after the first time. In 2.0.1 a later load could
  fail with "The native runtime could not load or store the program (PROGRAM_LOAD_FAILED)."
- **A failed Check says what your program did not do.** The Guide brings the result into view and names, in words, what was
  expected and when. In 2.0.1 it could write "expected FirstBlink.Lamp = false; observed FirstBlink.Lamp = false", with the
  address of a trace sample after it. If you close the Guide before the check ends, a notice gives the result, and the Guide
  shows it when you open it again.
- Pressing **Check** while the tests or a build run, or the tests while a check runs, no longer fails: the second one waits,
  says so and can be cancelled. In 2.0.1 it ended with "The check did not finish; try again." or without a result. When
  there is no result, ZPLC says why and what to do, and a check may now take 60 seconds on a slow computer, where 2.0.1 stopped
  it at 30.
- **The Trace tab shows your program.** Each scan has the outputs and inputs of the program, up to eight of them, and the
  time counts from the start of the run. In 2.0.1 the tab had no signal of the program, the time was the clock of the
  computer, and a healthy program showed "9 halted" as its error.
- The editor and **Watch** read a value by its type. In 2.0.1 a timer or a structure could show its first bytes as a number,
  such as `Clock=131072001`, and a `SINT` or a `USINT` could take in the byte next to it. The editor now shows the outputs
  of a timer or another block, and **Watch** names a member to watch.
- **The tabs under the editor are fewer.** Output, Problems, **Test results**, Trace and Watch stay, and Terminal shows for
  a board, or once you open it. The interlocks are a view of the **Tests** activity, which now lists the tests of the project and runs them; the
  review of a change is a document; the Lab tab is the plant document; and the Agent tab is the **Assistant**, a view of the
  right sidebar shown while an AI provider is configured.
- **Output** keeps errors, warnings, successes and steps when the detailed lines are many. Before, after a failed deploy the
  reason could be gone.
- **Find all references** (`Shift+F12`) and **Go to definition** (`F12`) work across the five languages, the I/O mapping and
  the Watch table, Search reads the diagrams too, and **Go back** and **Go forward** return to the places you visited
  (`Alt+Left` and `Alt+Right`; `Ctrl+-` and `Ctrl+Shift+-` on macOS).
- The navigator creates programs, function blocks, functions, data types, global variables and tasks by name, and
  renames, moves, duplicates and deletes them there; 2.0 did this only for files, in the Files mode. The editor area can be split in two groups, or a document maximised. The command palette
  also finds files, PLC objects, I/O points, lessons, preferences and scenes, and `Ctrl+Alt+C` takes the keyboard to the
  command bar and back to where it was. **Reset the layout** puts the regions back as at the first start.
- **Preferences** is a document of its own, open with or without a project, apart from **Project settings**.
- A change made outside ZPLC to `zplc.json`, a scenario or a plant file is picked up without a restart, and the notice of a
  changed file offers **What changed**, **Restore** and, with unsaved changes, **Compare**.
- A Function Block Diagram and a Ladder rung place every function of the compiler, the 240 type conversions included, so a
  `REAL` is converted with a block such as `REAL_TO_INT` and no second file in Structured Text is needed. `MUX` takes up
  to eight inputs.
- A function block on a Ladder rung keeps its rung power when you save its parameters. In 2.0.1 and earlier, saving a
  parameter such as a timer preset disconnected the block's power input (`IN` on timers, `CLK` on edge triggers, `CU` or
  `CD` on counters, `EN` on communication blocks), so the block built without an error and never started. `SR` and `RS`,
  which never took rung power, now take it on `S1` and `S`.
- The element properties of the Ladder editor edit every input and output pin of a function block, and a contact can read
  any `BOOL` output of a block instance, such as `C1.QU`, not only `.Q`.
- A running Ladder rung shows its power as one continuous green and heavier line, from the left rail to the element that cuts
  it, each path of a branch with its own. After Stop, and on a rung that you edit while the program runs, the wires are
  neutral. In 2.0.1 the wires between elements stayed gray, and an open contact with power on its left was drawn as if it
  conducted.
- A `BYTE`, `WORD`, `DWORD` or `LWORD` variable of a Ladder file takes an initial value, checked against its type; 2.0
  refused it.
- Every text of the Ladder editor and of the Ladder figures of Learn is at least 11 px high, where 2.0 went down to 7. A
  name or a value that a box, a contact or a coil cuts ends in an ellipsis and is whole in its tooltip, which opens with
  the pointer or when you move the keyboard focus to it (Tab or the arrow keys); in a box a long name keeps its start and
  its end (`Valve…ut1A`), so two names that differ near the end stay apart. A function box draws every operand, and in
  debug a block draws each output's name and value side by side, with its instance and type (`C1:CTUD`) on top. A live
  number is written whole or in E notation (`1.2E7`).
- In the Sequential Function Chart and Function Block Diagram editors, a key typed right after inserting a step (S) or
  moving the cursor is no longer lost: S then F2 names the new step at once.
- In Structured Text, `SEL` and `MUX` of two strings and the `STRING` result of a method can be stored in a `STRING`:
  `s := SEL(b, s, t)`, `s := MUX(n, s, t)` and `s := f.Nm()` build, where 2.0 stopped with "it is not a string".
- `NOT` of an untyped integer literal, or of an expression of such literals only, takes the width of its context, as `AND`,
  `OR` and `XOR` do: 32 bits, and 64 bits for a 64-bit destination. `X : DWORD := NOT(1)` gives `16#FFFFFFFE`, where 2.0
  gave 0, and `NOT(k)` into `BYTE`, `WORD`, `DWORD` and `LWORD` equals `NOT(BYTE#k)`, `NOT(WORD#k)`, `NOT(DWORD#k)` and
  `NOT(LWORD#k)`. A `BOOL` destination is still refused. No example or lesson uses this form.
- A 64-bit typed literal (`LWORD#`, `ULINT#`, `LINT#`) builds as the input of `SHL`, `SHR`, `ROL`, `ROR`, `ABS`, `NEG` and the
  64-bit conversions; 2.0 refused it at build time.
- A call of a function that does not exist, such as `INT_TO_STRING(n)`, is reported as one, with at most three of the
  nearest valid names, the standard ones and your own. 2.0 reported it as "it is not a string".
- The installer carries `zplc-mcp`, the same executable as the separate download, which remains. **Connect an AI agent
  (MCP)** writes its full path into the configuration of Claude Code, Cursor or VS Code, and it finds the simulator
  installed beside it, so an agent runs scenarios and debugging sessions without setting `ZPLC_NATIVE_SIM_BIN`.
- An AI agent writes project files through MCP: `workspace_write` creates or replaces programs in the five languages,
  `zplc.json`, scenarios, `scene.json` and `plant-map.json` only after they pass the check `workspace_check_write` runs
  without writing; a refused file is left as it was, and no tool deletes or renames a file.
- An AI agent debugs in a simulation private to it: six `debug_*` MCP tools start a session, stop it at a breakpoint in
  any of the five languages, step it, set its inputs or plant actions and read variables, function block members, SFC
  steps and plant facts by name; two sessions at most, each stopped after 300 s idle and when the client disconnects.
- An AI agent reads a long simulation trace in pieces: `trace_get` answers the changes, a window of samples or a
  summary per signal, and a whole trace over 512 KiB is refused with the modes to use instead. A trace file over
  16 MiB is refused before it is read.
- `trace_get`, `simulation_start`, `simulation_step` and `runtime_snapshot` say why a run left no trace (the time limit, no
  simulator, a program that does not compile) and what to do next. Before, the answer was a bare `MCP_INTERNAL_ERROR`.
- On macOS, ZPLC no longer opens the system keychain when it starts, unless an AI provider is enabled.
- Opening a declaration, a problem or a search result just after a file of the project was written goes to its place.
  Before, the file could open with the cursor on line 1.
- An AI agent also reads the scene, the plant map, the scenarios, the goal of the open lesson and the file formats: the MCP
  server has 26 tools and 26 resources, where 2.0 had 15 of each. Every MCP reply that carries `execution` also carries
  `audit` with its job id, permission and duration, and a wrong scenario, signal or mode is answered with the valid
  values. The 2.0 fields keep their shape and values.
- The Assistant opens with its context attached from a problem, a failed test, a lesson or a selection, remembers the last
  three exchanges, turns the places its answer names into links, and has a **Test connection** button for its provider.
- When the AI provider refuses a request, ZPLC says why: the key, a model it does not know, a limit of requests, an error of
  the provider or a network that does not reach it. A provider on your own computer needs no key.
- In a lesson, the Assistant is told to give a hint first and a solution only when you ask for it plainly, and never while
  the classroom setting hides solutions.
- **Your lesson remembers the stage you had open.** The lesson guide saves the last stage you had open in a small private
  file (the lesson id and stage key only), so the assistant and `zplc://lesson/current` can read it. It stays while the
  lesson is open, also after you close ZPLC, and is removed when the lesson closes or another project opens. Hidden
  solutions are unchanged.
- The MCP server also answers clients of the 2025 revisions of the protocol, which open with `initialize`. 2.0 refused every
  revision but 2026-07-28, so those clients could not connect.
- Releasing a forced variable no longer leaves a stale force. Editing in the Watch table a value forced from the Live I/O
  panel added a second record, which stayed after the release and showed the variable as forced; on a board, two names of
  one address could do the same, and releasing the stale row marked every force unconfirmed. The Watch table and the Live
  I/O panel now show the same forces, and bits that share a byte are forced and released together, as the runtime does.
- With a value forced, the **Watch** list can be scrolled to the forced row under the force banner. Before, the
  banner left the list a few pixels tall and the forced row could not be seen.
- When one of several prepared Watch values cannot be written, its message stays on screen. Before, the next value that was
  written removed it.
- In Spanish, the **Watch** list says "(forzado)" after a forced value, and the hints of its **Forzar** boxes and its
  force errors read in Spanish.
- **A force cannot land on another program.** In 2.0.1 a force on a board could use the address from another build.
  Watch could also show values read by its map. Now ZPLC refuses a force by name unless it knows the board holds the
  open build.
- **A refusal says which case it is.** The board holds another program, ZPLC does not yet know which one it holds, or
  the firmware does not say. The hint of the Force box tells you what to do, and a shown force can still be
  released.
- **A force the board releases is reported.** The notice adds up the names and says that from then on the program drove them.
  It stays until you close it or connect another board. In 2.0.1 a released force could stay in the table without a notice.
- **Forces belong to a session with the board.** With firmware that speaks the device link, if the link is lost while
  the board holds forces, a force, a write or
  the release of one force is refused. The message says to release all forces and try again; Stop, Reset, Deploy and
  Release all forces still go through.
- **The board keeps the 30 s idle time.** ZPLC keeps its session alive while connected, also with the Terminal open or
  the window hidden.
  The board lets go of a session's forces after 30 s without activity.
- **A cable is never a way to release a force.** Pulling it may leave the force held until that idle time. On a
  Raspberry Pi Pico with a second supply the board can wait for the 30 s.
- **In 2.0.1** ZPLC opened a new session over forces the board still held, and a session could end under a force while
  the Terminal stayed open.
- **Feed the board from the plant needs a known build.** It is offered only when ZPLC knows that the board holds the
  open build. Otherwise it is disabled and says why: another program, not known, or firmware that does not say.
- **Stop notices follow the link and the Terminal.** A Stop replaced by another no longer shows an error, and a confirmed
  Stop clears an earlier failure. The waiting notice ends when the link ends; after each Terminal line ZPLC reads the
  board status once without showing it there.
- Renaming or moving a file with unsaved changes, or a folder that holds one, no longer closes it and loses them. That could
  happen when the Explorer was reading the project at the same moment, or could not read it, and it also happened in 2.0.
- With **Project settings** active, Save saves `zplc.json` instead of the program behind it, and with a configuration editor
  active (tasks, I/O, the plant map) it saves that configuration. `Ctrl+S` in a field, an FBD comment or an SFC step name
  first applies what you typed there; a value the field refuses is not saved, and you are told which field.
- What you type in the command palette or a dialog stays there when a file finishes opening behind it, or when a **Run**,
  **Pause** or **Connect** started by the keyboard ends. A command chosen in the palette runs at once, so the next key no
  longer goes to the editor you left.
- Tab and Shift+Tab no longer leave the lesson reading page, or any dialog, from a radio group such as the answers of a
  quiz. Shift+Tab from the title of a reading page goes to the control before it, and the serial-port dialog opens with
  the focus on the selected port.
- A screen reader names each control of the Live I/O panel (Force, the switch, Hold, the slider, the value box and Set) by
  the full path of its input, such as `Mixer.Big`, so inputs with the same name in two programs can be told apart. Each
  self-check question of a reading page is a landmark named by its question, and the title block is no longer an unnamed
  one.
- Notifications, and the notice that says a file changed outside ZPLC, appear in the status rail, under the command bar,
  and cover no control. In 2.0 they covered the lower right corner, the panel on the right included.
- Every dialog has one left edge for its title, fields, tables and buttons, and answers that do not fit on one row go on a
  second one. Closing a tab or the project with unsaved changes asks the same question, **Unsaved changes before you
  close**, in the language of the interface, with **Cancel**, **Discard and close** and the save answer.
- A button label wider than its place wraps instead of running out of its panel, such as **Check declared interlocks** in
  Tests or **Fit to view** and **Add rung** in a narrow Ladder editor, which moves them under the program name.
- In a narrow sidebar or panel, a search result shows its whole line instead of ending in "…", the **Live I/O** rows stack
  one cell per line, each led by its column name, and the replay of a run shows the whole name of its scenario.
- A long project name at the head of the Project view takes a line of its own and wraps instead of ending in "...". In the
  command bar of a small window it is whole when you point at it.
- ZPLC no longer reads every example project and the text of every lesson before it shows its window: the examples load when
  you open the first one, and the lessons after the window shows.
- A sidebar that was hidden when ZPLC started opens at 280 px. In 2.0 it could open at its minimum of 200 px.
- With reduced motion set in the system, usual in virtual machines and remote sessions, the Inspector opens and stays open.
- Drop-downs take exactly the control height of the chosen density.
- The Watch addresses are readable in the light theme, a deploy mismatch in the dark theme, and the port types and the hint
  of a function-block monitor have enough contrast.
- When the toolbar fails, its error takes one row and the activity rail stays in the window.
- After a crash, the offer to restore modified files shows when each file was kept in the language of the application, and
  its whole line can be read.
- In the **Communication** editor every MQTT and Modbus field has a visible label, and the empty **Trace** says that
  **Step one cycle** collects trace samples after **Run** and then **Pause**.
- In Spanish, the reason why breakpoints are not active in a project with more than one task and the hover of a breakpoint
  dot are translated, a failed region is named in Spanish, the Welcome page says "usted", and a single new line reads
  "1 nuevo".
- The documentation gives the way from the install to the first plant lesson, with a time target of about 2 hours 15
  minutes. In Spanish, the navbar of the site shows "ZPLC" whole at 1024 px, and the search box, the search page, the
  color mode name, the admonition titles and the new-tab link label are translated.
- The documentation has the design of the rest of the site: shorter lines, tables and notes that read better on a phone, a
  diagram whose words can be read there, and code that shows `>=` and `<>` as the signs that you type.
- The task of a lesson is in the Guide only, and no longer in the comments of its starter project. The simulation has one
  name in the whole interface.
- **Check** refuses more wrong programs: a division by 4096 or a missing limit in the analog scaling lesson, and a read block
  started by the wrong signal in the Modbus lesson. When a number is wrong, it says which number it saw.
- A 64-bit count (`LINT`, `ULINT` or `LWORD`) now shifts and rotates a value of 32 bits or less correctly.
- Instruction List accepts `a: INT;` with no space before the colon, a text as an initial value, and negative numbers.
- The Arduino Opta shows the Ethernet settings, not the Wi-Fi ones: its firmware has no Wi-Fi.
- Two different programs of the same size no longer give files with the same CRC-32. A board or a simulator with 2.0.0 or
  2.0.1 now notices a changed program that was built with 2.1, and does not restore the retained values of the earlier one.
- Ladder, FBD and SFC have a table of the variables of the program, and a variable can also be declared while you draw.
- The actions of an SFC step and the priority of a transition are edited in a panel.
- FBD draws every pin and wire of a block, and a wire no longer crosses out the live value drawn on it. An SFC condition is shown whole, or cut with "…" and whole when you point at it.
- Ladder shows the name of a contact or a coil whole, on two lines when it is long, and the properties of a function block
  say "Rung power" instead of `CONNECTED`; files do not change.
- In SFC the lines between steps and transitions are continuous. In SFC and FBD, when a panel opens over the diagram, the
  selected element is shown whole if any part of it was in view.
- After a new connection, **Run** starts the program that the board already holds when it is the current build, with no new
  deploy. If it is not, ZPLC says why and offers Deploy. With firmware older than 2.1.0, deploy once after each connection.
- **The device link is tried three times.** ZPLC tries the exchange with firmware that offers the device link before
  falling back to the text shell. One damaged line no longer costs the device link.
- **Stop goes first.** On a board connected by the serial port, Stop does not wait behind another command: it goes out at
  once, and ZPLC sends it again until the board confirms it, for up to 30 s. After 2 s without a confirmation, ZPLC says
  that the program may still be running. In 2.0.1 a damaged Stop was sent once and waited behind the other commands.
  Stop interrupts a deploy, and ZPLC says whether the board keeps the program it had or that it does not know. While a
  Stop is not finished, Run, a force or a write is refused with a message and does not run later. With the framed link,
  Stop also stops the board while another computer has it open; before, ZPLC refused it as in use.
- On the text shell link, a force, a release, a write, a breakpoint or a Modbus address reaches the board only after the
  board shows the whole line as it was typed. In 2.0.1 one damaged character of the cable could act on another address or
  with another value, and ZPLC said OK. A line that did not arrive whole is typed again; if it still does not, ZPLC says
  that nothing changed and asks you to check the cable and try again.
- **A typed shell line is cleared first.** When ZPLC connects or begins an upload, it clears a line another program left
  typed before typing its own. In 2.0.1 it sent bare newlines that could run that line.
- **A force release retries a busy scan.** On a board, a force release or leaving Plant I/O mode that meets a busy scan
  is retried until it goes. A release is reported only when it has gone. An old release does not clear a newer force at
  the same address. In 2.0.1 a release that met a busy scan could be lost.
- **A stalled console no longer holds the board.** A console whose output is not read no longer holds the program's
  scan or the board's idle release of forces. In 2.0.1 a stuck print could hold the scan or that release.
- **The ESP32-S3 shell receives a whole device-link line.** In 2.0.1 its receive ring was smaller than the line of a
  large frame.
- **A force after eight earlier ones has an owner.** After a Stop clears the earlier forces, the next force on a board
  is owned and released with the session. In 2.0.1 the ninth force had no owner and was never released.
- **Reset layout forgets a width saved a moment before.** A width save scheduled before the reset is dropped, so it
  does not bring the old width back.
- An upload counts as good only when the board says that it has every byte; in 2.0.1 an upload that lost bytes could
  still end as done. On a board whose firmware reports it, the deploy dialog shows the size and CRC-32 of the program the
  board holds, and whether that is the build you are deploying or a program that will be replaced; a firmware older than
  2.1.0 says that it does not report it.
- New projects keep their global variables in `src/globals.st`, which **Build** reads. Before, they were in
  `src/globals.gvl`, which no build reads. If a project has a `.gvl` file, Build warns that it does not read it and says how
  to move its variables. The project builds as before, and ZPLC does not change the file.
- **Problems** shows the warnings of a build, in English and Spanish, and a click opens their place. Before, only the
  command line showed them. The live check of Structured Text obeys the `warnings` option of the project. The tab no longer
  says "No problems found" under a problem of the live check.
- The state of a board no longer stays on **Running** for some seconds after it pauses at a breakpoint.
- The monitor of a function block says **Live** only while the program runs, and **Paused** or **Stopped** when it does not. In
  2.0.1 it said **Live** beside a stopped program.
- The dialog of a deploy that is refused because the program and the firmware are of different versions is whole in the language
  of the interface, and says what to do. In 2.0.1 a part of it was in English in every language.
- A right answer of a self-check in a lesson gives its verdict once: "Correct. Yes." is now "Correct."
- **`zplc-hil` repeats Stop and force release until confirmed.** It warns in capitals when the program may still be
  running.
- **`zplc-hil` stops the board on signals.** It handles SIGINT (Ctrl+C), SIGTERM and SIGHUP (not on Windows); a second
  Ctrl+C says Stop is in progress without cutting it.
- **`zplc-hil` handles the first Ctrl+C at a terminal.** It clears a line another program left typed before its first
  command.
- **`zplc-hil` keeps scenario inputs forced during long runs.** It compares them before forcing them again and before
  Stop, and voids the run if the board no longer holds them.
- **`zplc-hil` refuses firmware of another board, a dirty image or another commit.** On a board it also refuses a
  scenario with ticks of 100 ms or less and more than 12 s.
- **`zplc-hil` opens the port of a board on Linux and macOS.** Bun crashes there when a serial port opens, so Node holds the
  port; Node has to be installed.
- **In 2.0.1** `zplc-hil` crashed on Linux when it opened a port, sent Stop once and could lose forced inputs after 30 s. It
  accepted a record for another board and did not handle the first Ctrl+C.
- **The HIL bench tools compile each program for its board.** They confirm a stop only on a known stopped state and keep
  the serial port to themselves with a write limit. In 2.0.1 they could compile for another memory size, take a paused
  or unknown state for stopped, and share the port without a write limit.
- **Plant bench evidence is tied to the board and a clean commit.** The tools check the output folder before a run,
  count only accepted store answers and say when a run proves nothing.
- **The bench tools stop a compared program on close or kill.** They wait for link loss on the board's clock and
  describe the echo LEDs as lighting and blinking.
- The board firmware is built with Zephyr 4.5.1, where 2.0 used 4.4.2. It corrects lost characters in long answers over the
  USB port of the Arduino Opta and the GIGA, and a store that could be written at a wrong place after a restart on the
  Nucleo-H743ZI. These are corrections of Zephyr, not measured on a board by this project.
- On the Raspberry Pi Pico, the RP2040-Zero and the ESP32-S3, the firmware notices a thread that overran its stack: the outputs
  go safe and the board starts again in STOP. The STM32 boards stop such a thread before it writes past the end, as in 2.0.1.
- The boards with a network have room for the answer to a host name that is an alias with no address, and the ESP32-S3 also for
  the first TCP connection that comes in and for the Azure and AWS provisioning at the start. In 2.0.1 these could take more
  stack than their threads had.
- The ESP32-S3 has memory for a TLS session. In 2.0.1 none could open there, and MQTT with TLS ended with an error at the
  first step. Whole handshakes were made on an emulated core; no connection was made from a board.
- A board makes no Azure credential before it knows the time, and asks for the time again. In 2.0.1 it made one that did not
  expire. A verified TLS connection checks the dates of the certificate, so it needs the time too: `zplc ntp enable`. The
  ESP32-S3 also reads certificates signed with SHA-384.
- `zplc ntp sync` is refused while a program runs, because Stop would wait for the time server, and says when the server is
  off. In 2.0.1 it answered that the time was -1.
- After `zplc config reset` and a restart the board no longer uses or shows the Wi-Fi network and its password. In 2.0.1 the ESP32-S3 kept
  using them. The old data can still be readable in the memory: see the known limits.
- MQTT that you switch off, with `zplc config set mqtt_enabled 0` or `zplc config reset`, ends the session that is open. In 2.0.1 the
  board went on publishing, and took commands, until it restarted or lost the network. If the last will is on, the
  broker then publishes it, so a Sparkplug host shows the board as offline.
- A plant frame answers the outputs of the sequence that it names, also when a scan runs in the middle.
- The start of the services runs below the scan: while a cloud connection opens, a program that starts keeps its cycle and Stop
  answers. The memory of the crypto library has a lock, which two connections at once need.
- A board that loses its network lease no longer reports the address it had.
- The STM32F746G Discovery uses its hardware random number generator, so it can hold a key and offer authenticated sessions.
  Its Modbus RTU port (D0, D1 and D9) is in the board reference; it was built and not named.
- On the Nucleo-H743ZI, a power cut while the board saves no longer ends its saves. In 2.0.1 a cut in the middle of a record
  left what was stored readable and refused every later deploy, setting and RETAIN save until a programmer erased the flash.
  Shown on a simulated flash with the same blocks and sectors, not on a board.

### Breaking changes

Almost every form below built in 2.0 into a program that did something else; the entry of a form that was right says so.
The build now stops, with the line and column of the form, or the element of a diagram, and a message that names it. No
example project, lesson or documentation example of 2.0.1 uses any of them, and the bytecode of every one is unchanged. The
last two entries are about the MCP server.

- `CONCAT` with an argument that is not a `STRING` (`CONCAT(n, t)`, `CONCAT(1, t)`, `CONCAT(t, TRUE)`): the number was read
  as the address of a string. The message names the argument. Write the text you mean; there is no function that turns a
  number into text in this release.
- `CONCAT` with one, three or more arguments: the extra ones were dropped and a missing one stopped the compiler with an
  internal error. `CONCAT` takes two. To join three strings write `CONCAT(CONCAT(a, b), c)`; it gives the right value and
  leaves `a`, `b` and `c` as they were.
- The same check applies to every string function: `LEN`, `LEFT`, `RIGHT`, `MID`, `FIND`, `INSERT`, `DELETE`, `REPLACE`,
  `STRCMP`, `COPY`, `CLEAR`, `EQ_STRING` and `NE_STRING` refuse any other number of arguments, and a value that is not text
  where they take text: a number (`LEN(n)`, `CONCAT(UPTIME(), t)`), `NULL`, a function block instance, the `BOOL` of
  `EQ_STRING`. The value was read as the address of a string. Give the function a `STRING`.
- A `REF_TO STRING` given to a string function without `^` (`LEN(p)`) is refused: it worked by accident. Write `LEN(p^)`.
- A string function refuses a `REAL`, a `BOOL`, a `TIME`, a 64-bit value or a text where it takes a count (`LEFT(t, 1.5)`
  gave the whole text): write the conversion, such as `REAL_TO_INT(r)`.
- `<`, `>`, `<=` and `>=` between two `STRING` values, and any other operator on a `STRING` (`s - t`, `s * t`, `s MOD t`,
  `s ** t`, `-s`, `NOT s`, `s AND t`): the operands were compared or computed as addresses, or the operator became a comment
  in the assembly. Order two strings with `STRCMP(a, b) < 0` (`STRCMP` gives -1, 0 or 1). `=` and `<>` between two strings
  are unchanged: they compare the characters.
- `=` and `<>` between a `STRING` and a value that is not text (`s = UPTIME()`, `s = NULL`, `s = fb`): the address of the
  string was compared. Compare it with a text, or test its length, as in `LEN(s) = 0`.
- A `VAR_EXTERNAL` in a `FUNCTION_BLOCK` or `METHOD` was ignored whatever it named. It is now checked as in a program: a name with no
  `VAR_GLOBAL`, or a type different from the global's, is `INVALID_EXTERNAL_DECLARATION`. A function block or method that uses a
  global without declaring it is still accepted, as in a program.
- A `VAR_EXTERNAL` in a `FUNCTION_BLOCK` or `METHOD` with the name of a variable of the block or of the method is
  `DUPLICATE_DECLARATION`: the variable was used in place of the global. Rename one of them.
- `+` and `-` with a `DATE`, and a `DATE` compared or combined with a `TIME`, a `TOD` or a `DT`, are refused. A project that
  uses them stops building; before, it built and most of these gave a wrong value (one day was 86400 ms). Two forms were
  right and stop building too. In place of `d + 86400`, the next day, write `SEL(TRUE, d, UDINT_TO_DINT(d) + 86400)`. In
  place of `TIME_TO_DINT(d - e) / 86400`, the days between two dates, write
  `(UDINT_TO_DINT(d) - UDINT_TO_DINT(e)) / 86400`, which is right for dates up to 24855 days (68 years) apart. In LD and
  FBD, place a block written in Structured Text that does it. For a date with its time use `DATE_AND_TIME` (`DT`): the
  difference of two is a `TIME`, right up to 49 days; past that it wraps with no message.
- `SHL`, `SHR`, `ROL` and `ROR` of a `REAL`, an `LREAL` or a `BOOL`, and a count that is not an integer, are refused. A
  project that uses them stops building; before, the result was wrong. Use `*` or `/`, or convert the value first.
- In Instruction List, a quoted text as the initial value of a variable that is not a `STRING` (`n : INT := '5';`,
  `b : BOOL := 'TRUE';`, `t : TIME := 'T#1s';`) is refused: 2.0 dropped the quotes and it built. Write the value without
  quotes.
- Some Ladder and Function Block Diagram programs that built in 2.0.1 stop building. The message names the element or the
  wire.
  - In Ladder, one case: a parallel branch inside another one, and an element on the row that the inner branch added, to the
    left of the column where the inner branch starts. The 2.0.1 editor drew a wire through that cell; 2.1 draws none, and
    the message is `Rung 1, row 3, column 1: no wire reaches this element. Move it onto a wire, or delete it`. A coil or a
    function block there took power as 2.0.1 drew it: from the point where the outer branch starts, through any contact
    before it on its row. To keep it, delete it there and put it in a rung of its own, above this one, with the contacts
    that lead to the outer branch and those before it on its row in front of it. For a function block, give the new one the
    same instance name and type its preset again: the build does not stop without them. The output of a function block there
    was drawn on the wire, but 2.0.1 ignored it for the output of the rung. A contact or a comparison (a function box such
    as `GT`) there was drawn on the wire, but 2.0.1 ignored it for the output of the rung: it worked the comparison out,
    and its result did not reach the rung. Delete it, and the output is the one that 2.0.1 built. If the rung needs that
    contact or comparison, delete it there, insert a parallel branch around the contact above it and put it on the new row;
    the output then changes: check the machine that it drives first.
  - In FBD, a wire to an input that the block does not read, such as `IN3` of a `MAX` or a second input of a `NOT`. The
    editor of 2.0.1 does not give a block such an input, so this is a file written by hand or by another program. The wire
    did nothing: `MAX` of 1, 2 and 9, with the 9 on `IN3`, gave 2. The message names the block and the input, and goes on:
    `it does not read the input 'IN3', so the wire to it does nothing. Remove the wire, or chain another MAX block`. Without
    the wire the program is the one that 2.0.1 built; to compare three values, chain two `MAX` blocks. A `NOT` with a second
    input does not build without the wire either: put a new `NOT` in its place.
  - In FBD, a local variable with an address, such as `Motor` with `%QX0.0`, `%IX0.0` or `%MX0.0`. 2.0.1 built it and
    ignored the address without a message: a local `Motor` at `%QX0.0` never moved the output. The message says
    `a local variable takes no address`. The editor of 2.0.1 has no field for the address of a local variable, so this is
    a file written by hand or by another program. Delete the address, and the program is the one that 2.0.1 built. If the
    variable had to read an input or move an output, change its section to Input or Output; the program then reads or moves
    it, so check the machine first.
  - In FBD, two rare forms: a `SEL` of two `STRING` values whose output goes nowhere (with the output wired to a variable
    2.0.1 refused it too), and a constant that starts as a time and goes on with other text: `T#5s; Q := TRUE` added a
    statement to the program; `T#5s + T#1s` was right, write `T#6s`. Write the choice between two strings as an `IF` in
    Structured Text.
  - Not new: 2.0.1 refused a Ladder element in a lower row with no branch, a gap in a wire, an open branch, a path of a
    branch with no element and a wire that belongs to no branch. Only the message changed.
- `trace_get` without `mode` now answers in mode `changes`; the 2.0 answer is `mode: "full"`. Before, a call with only
  `scenarioId` answered the whole recorded trace; now it answers the first sample, every change of a program signal, the
  failed expectations and the last sample. To get the whole trace as 2.0 answered it, byte for byte, pass
  `mode: "full"`; a trace over 512 KiB is then refused with `MCP_OUTPUT_LIMIT` and a next step that names the modes
  `changes`, `window` and `summary`. `mode: "full"` takes no other option: a call that adds `signals`, `watchSignals`,
  `limit`, `fromSample`, `fromMs`, `toMs` or `includeInputs` is refused with `MCP_INVALID_ARGUMENTS`.
- The resource `zplc://runtime/trace/{scenarioId}` answers the same as `trace_get` without `mode`: the changes of the
  run, no longer the whole trace.

Not breaking, but different: stored in a `REAL` or an `LREAL`, or computed with one, the `INT` of `LEN`, `FIND` and `STRCMP`
now converts as an `INT` variable does, and the `DINT` of `UPTIME` and `CYCLE_TIME`, alone or in arithmetic with literals
(`UPTIME() - CYCLE_TIME()`, `-UPTIME()`, `UPTIME() / 3`), as a `DINT` variable does. In 2.0 the integer was stored as the
bits of a `REAL`, so `r := LEN(s)` gave a value near zero. A program that relied on that value was already wrong. Everywhere
else these five results build as in 2.0, with the same bytecode: `IF FIND(a, b) THEN`, `b := FIND(a, b)` or `t := LEN(s)`
are accepted as before.

### Migration

1. Build the project. Each string form listed under Breaking changes stops the build at its own line; the message says what to
   write instead. A `VAR_EXTERNAL` in a function block or a method must name a `VAR_GLOBAL` of the same type, and must not
   share its name with a variable of the block or the method. In a Ladder or Function Block Diagram program, go to the
   element, the wire or the variable that the message names, and move it, delete it or remove its address. A Ladder coil
   or function block that the build refuses did run in 2.0.1: before you delete it, read under Breaking changes where to
   put it. If the project has a `src/globals.gvl` file from a new project of 2.0.1, Build warns that it does not read it:
   move its `VAR_GLOBAL` block into a Structured Text file of `src`, such as `src/globals.st` (`docs/docs/ide/projects.md`);
   ZPLC does not change the `.gvl` file.
2. Write down the retained values you need before you flash the firmware or deploy. The first start with the new firmware
   and the first deploy of a program built with 2.1 each discard them once, even with no change in the program. To lose
   them only once, flash the firmware and deploy the new build before you start the program.
3. Flash the board firmware of 2.1.0, from its release image or a build of this tree (`docs/docs/guides/flash-firmware.md`).
   The settings and the certificates of a board that ran 2.0.1 stay. Then deploy the new build before you start the
   program, as step 2 says.
4. If the board uses verified TLS (MQTT, AWS or Azure), enable the time server after you flash: `zplc ntp enable`,
   `zplc ntp server <name>` too on a plant with no way to the internet, and then `zplc config save`, so that the board
   keeps it after a restart. A verified TLS connection checks the dates of the
   certificate and a board makes no Azure credential without the time; `zplc ntp sync` is refused while a program runs.
   TLS is off on the Nucleo-H743ZI and the Arduino Opta until their random generator has a board record.
5. If an MCP client calls `trace_get` with only `scenarioId`, or reads `zplc://runtime/trace/{scenarioId}`, and needs
   the whole trace, call `trace_get` with `mode: "full"`.
6. Check a program that stores `LEN`, `FIND`, `STRCMP`, `UPTIME` or `CYCLE_TIME` in a `REAL` or an `LREAL`: the value changes
   and the build gives no error.

### Known limits

Each limit says the evidence it holds: host (tests or screen captures on a computer), QEMU, target, HIL (hardware in the
loop) or manual.

- No call can read a `VAR_OUTPUT` or a `VAR_IN_OUT` of a `FUNCTION`; the build warns at the declaration
  (`FUNCTION_OUTPUT_NOT_READABLE`). Return the value as the result, or use a `FUNCTION_BLOCK`. Left to 2.2. Evidence: host.
- A `DATE` after 19 January 2038 compares as earlier than one up to that day: `D#2040-01-01 > D#2037-01-01` is `FALSE`.
  `MAX`, `MIN` and `LIMIT` choose wrongly for the same reason, and no message says it. `=` and `<>` are right, and so are
  the days between the two dates. The correction is planned for 2.2. Evidence: host.
- ZPLC does not send the communication settings of a project (Modbus, MQTT, Wi-Fi, cloud) to a board, as in 2.0.1: a deploy
  carries the program. Type them in the console of the board; see `docs/docs/runtime/connectivity.md`. An action that sends them is planned
  for 2.2. Evidence: host (read in the code).
- No board has a passing hardware record: every board is at the `cross-build` level, which says that the firmware builds.
  **Feed the board from the plant** is tested on the host with a fake board and in the native simulator; its proof on a
  physical board is pending, and on Windows and macOS it is not measured. Evidence: host and `cross-build`; HIL pending.
- Stop, deploys and uploads over the serial links, and the rules of the bench tools, are tested with the firmware
  application on a computer (`native_sim`); no board has proven them yet. Evidence: host.
- **Feed the board from the plant** needs the serial link of the board. It does not work over the network: the firmware has no
  network transport for the link with ZPLC. Left to a later release. Evidence: host (read in the code). The proof of the
  serial link on a physical board is pending.
- In Plant I/O mode ZPLC reads the late and rejected counts of the board and does not show them; showing them is left to
  2.2. Evidence: host (read in the code); no board was measured.
- **Find all references** does not read the plant map (`plant-map.json`): it lists the uses in the five languages, the I/O
  mapping, the Watch table and the scenarios. Left to 2.2. Evidence: host (read in the code).
- On Windows the simulator has no Modbus or MQTT blocks, no loopback and no device link, as in 2.0.1. The lessons that
  need them (`modbus-coil-fbd`, `modbus-register-round-trip`, `mqtt-publish-subscribe`) say so when they open, and run on
  Linux and macOS. Evidence: host (read in the build configuration).
- The 3D view of the plant has not been checked on macOS: the hosted macOS test machine has no WebGL 2, and nobody has looked
  at it on a Mac yet. Evidence: none yet.
- In FBD and Ladder the build refuses `SEL` and `MUX` with `STRING` inputs; in Structured Text they select strings. Write
  an `IF` in Structured Text. Evidence: host.
- **Watch** and the editor show no value for an enumeration that is inside a function block or a structure; the row of
  **Watch** says so. An enumeration declared in a program or as a global shows its number. Evidence: host.
- An untyped integer literal is 32 bits wide, so `ROL(16#8000, 1)` into a `WORD` gives 0, not 1: the bit rotates out of the
  low 16 bits. Write the literal with its type, `ROL(WORD#16#8000, 1)`, to rotate within 16 bits. The same holds for `ROR`,
  `SHL` and `SHR`. Evidence: host.
- A scenario checks `BOOL` outputs, numeric program variables and the facts of a plant, not text. For the same reason
  **Check** of the lesson `st-strings` reads only `Fits` and `LineOk`: it can pass a program that does not build the alarm
  text. Compare your text with the reference solution. Checking the texts of a program is planned for 2.2. Evidence: host.
- The Assistant does not carry out several steps by itself; that is left to 2.2. An agent works through the MCP server
  from a client outside ZPLC. Evidence: manual (a decision of this release, not a measurement).
- A teacher cannot set a path for a class: ZPLC has no class list. Tell the class which path to open on the Learn home
  and to choose **Continue the path:**. Left to 2.2. Evidence: host (read in the code).
- In a Ladder rung, a function block with more than three outputs shows two of them and a mark such as "+2" while it runs,
  and a function box with four or more operands shortens their names. **Element properties** has them whole. Evidence: host.
- The opening view of the plant leaves room around some scenes, and _Three-axis palletizing_ opens off centre. Move the
  camera, or choose **Fit scene**. Left to 2.2. Evidence: host (screen captures).
- In the plant lessons, the document under the 3D view lists the fault controls and the item controls before the status
  line, so in the fault lessons they take more room than the plant. Left to 2.2. Evidence: host (screen captures of the
  packaged application on Linux).
- With the Simulation target, the Terminal says "Use the shared connection from the toolbar" beside its own
  **Connect**, while in simulation the toolbar has no **Connect**. Left to 2.2. Evidence: host (screen captures).
- A few names and places differ for the same thing: Network and Target have a breadcrumb and the plant map has none,
  Project settings says **Save config** where the editors say **Save configuration**, and the Learn home offers
  **Continue the path:** before any lesson is passed. Left to 2.2. Evidence: host (screen captures).
- The controller view does not open in 2.1: no step of the application shows it. Whether it returns is decided in 2.2.
  Evidence: host (read in the code; the screen captures find no way to open it).
- After `zplc config reset` and a restart a board stops using and showing the Wi-Fi, MQTT and Azure keys, and after
  `zplc cert erase` it no longer has the certificate or the private key that you uploaded, but the old data can still be
  readable in its memory for a person who has the board and a programmer. The same holds for a key that you replaced with
  another. The certificate and key that a board received from AWS fleet provisioning stay whole: no command removes them.
  Before you hand a board over, change those keys and revoke those certificates: see
  `docs/docs/operations/shell.md`. It holds for every board. Erasing the old data is planned for 2.2. Evidence: host (a simulated flash); no board was measured.
- In a very low window, a long list of files to recover can be taller than the window, and the dialog does not scroll.
  Evidence: host (read in the code).
- In Spanish the starter projects keep their English names, such as "Rack starter" and "Motor Plant starter", in the
  title bar: a project name is yours once the project is created, and ZPLC does not translate it. Left to 2.2. Evidence:
  host (seen in screen captures, not measured). The program of a lesson also stays in English, its comments included, by
  a decision of the course. Evidence: manual (a decision of the course).
- Not every state of the interface was looked at: 119 states of 55 surfaces have no screen capture, on an installer or in
  development: for example, an editor with a forced value or a deploy in progress. Some need a board. Evidence: none for how
  those states look.

### Details for contributors

- Every reader of the support level of a board knows `serial-hil`: ZPLC, the MCP server, the manifest of the release and its notes.
  `scripts/release/evidence-level-readers.test.ts` asks each of them and fails when two disagree.
- Zephyr 4.5.1 (`west.yml`): run `west update` in your workspace. The firmware needs CMake 3.28; the runtime of your computer
  still builds with 3.20. A board overlay declares its partitions with `compatible = "zephyr,mapped-partition"`.
- FRZ-004: `tools/ci/scope-list.test.ts` fails when a row of the 2.1.0 scope list says that a commit is merged, or not
  merged, and the history says the opposite. The evidence notes of spec 014 say what the code proves; UXV-003, AIX-004,
  AIX-006, AIX-007 and JRN-003 are open again.
- JRN-004: the corrected stumbles of the journeys, including journey 52's failed-check notice over Replay, are recorded in
  `specs/014-zplc-2-1-release-quality/journeys.md`. The journey closes the notice from `fd160224b` (merge `7c967935f`);
  notices now stand in the status rail and cover no control (`9fb5f9ec2`), held by `NotificationsList.test.tsx` (ST-09).
- HIL-009: a tool that writes a record of hardware refuses everything but a real serial port (a pseudo-terminal, also behind a
  link, a socket, the fake device and the host runtime) before it sends anything: `hil_ports.require_board_serial_port` and
  `assertRealSerialPort` of `packages/zplc-hil`. Before, a simulator behind a pseudo-terminal could write `level: hil`.
  `store_times.py` refuses a firmware that cannot name its program, and `BENCH-2.1.md` says what the tools and ZPLC show now.
- COM-029, HIL-001: `packages/zplc-ide/src/runtime/checkedCommand.ts`, `packages/zplc-hil/src/checkedLine.ts` and
  `tools/hil/checked_line.py` type a line that names an address or a value without Enter, compare the whole line the board
  shows for it, and send Enter only then; a damaged line is typed again, and a byte over 0x7F is refused before sending because
  `shell_cmds.c` drops it. Secrets (`wifi_pass`, `mqtt_username`, `mqtt_password`, `azure_sas_key`, `zplc cert chunk`,
  the passphrase or `--psk` of `wifi connect`) stay hidden in errors, logs, answers and the run record from their first
  byte. `ShellLink.load` requires the exact byte counts of `uploadProtocol.ts`. The bench tools stop the board before they
  clear the forces, still try the other step when one fails, after an error too, and report the stop error first when
  both fail: `ZPLCTester.stop_and_clear` is used by `BenchSteps`, `compare_sim.trace`, `run_chain.release` and
  `LanguageTester`, and `HardwareRuntimePort.release` stops before `clearForces`. Tests: `checkedCommand.test.ts`,
  `serialTransport.test.ts`, `tools/hil/test_hil_shell_line.py`, `test_hil_tester.py`, `test_comm_security.py`;
  evidence: host with the firmware application on `native_sim`, no board yet.
- COM-020, COM-029: the device link and the text shell keep forces safe on a board. `framedSerialAdapter.ts` reads
  `FORCE_LIST` before opening a session and refuses with `BoardStillForcesError` unless the request empties the forces
  (`Stop`, `Reset`, `Deploy`, `Release all forces`); it does not read the list when a request empties them. It compares
  the force list on both links (`STATUS` count and `FORCE_LIST`, and each text status pass), reads the list again on
  `EVT_FORCE`, `EVT_SESSION_END` and `NO_SESSION`, and keeps a framed session alive with a `KEEPALIVE` request every
  10 s from a worker timer, also while the window is hidden. It tries the framed hello three times with `SPOIL_LINE`
  between them. `store/boardProgram.ts` holds the build and deploy knowledge and `boardMapProblem` names another
  program, an unknown one or firmware that does not say; `hooks/boardForceGuard.ts`, `useDebugControllerForces.ts`,
  `useDebugControllerPolling.ts`, `DebugWatchPanel.tsx` and `plantIoAdapter.ts` refuse a force, a Watch value or a
  plant feed through that map while a release stays possible. A board release notice (`useDebugControllerForces.ts`)
  adds the names of a second release, is reported only while the program runs or is paused, and stays until the person
  closes it or another board is connected. `hooks/askWithNotice.ts` ends the waiting notice when the link ends, a Stop
  replaced by another is silent and a confirmed Stop clears an earlier failure; `connectionManager.ts` reads the status
  once after a Terminal line through `serialDeviceLink.ts` and restores a late answer, and `uploader/webserial.ts`
  sends `SPOIL_LINE` on connect and before an upload. Tests: `sessionForces.test.ts`,
  `forceBoardProgram.dom.test.tsx`, `forceBoardPolling.dom.test.tsx`, `forceBoardReleaseNotice.dom.test.tsx`,
  `forceBoardReleaseConnection.dom.test.tsx`, `forceCommandMarks.dom.test.tsx`, `plantFeedBoardProgram.dom.test.tsx`,
  `stopNoticeOnLinkLoss.dom.test.tsx`, `stopCommand.test.ts`, `framedStop.test.ts`, `webserial.test.ts`,
  `connectionManager.test.ts`, `backgroundTimer.test.ts` and `test/firmwareSession.ts` with the firmware program on
  this computer; no board.
- COM-020, firmware: `zplc_proto_dev.c` keeps a force release or plant exit that the scheduler lock refused (BUSY) owed
  and retries it from the service tick; a `FORCE_CHANGE_SET` cancels a pending release of its address; a session end
  reports only forces actually cleared and a new plant entry retires the old exit debt; a full owned-force list drops
  addresses no longer in the force table, so a force set after eight forces and a Stop has an owner and is released
  (`test_a_force_after_stops_has_an_owner`); the idle watch rechecks the idle time, releases owned forces and clears
  an owed release with no session, runs on its own work queue and acts after 50 busy ticks (1 s). `shell_cmds.c`
  copies the force table under the scheduler lock and prints after it, gives the ESP32-S3 shell 4096 bytes of stack
  and a 2048-byte receive ring with build asserts for the ring, and gives the link service its own queue and a
  2560-byte stack; `main.c` copies the cycle number under the legacy scan lock.
  `tools/ci/check_print_under_lock.py` (with `test_check_print_under_lock.py`) follows calls and lock shapes in a file
  and fails a print while the scheduler lock is held. Tests: `test_proto_session.c`, `test_proto_plant.c`,
  `tools/ci/test_check_print_under_lock.py`; evidence: host C tests, the firmware program on this computer; no Zephyr
  build and no board.
- HIL-001, HIL-002, HIL-003: `packages/zplc-hil` repeats Stop through `stopText.ts` and `clear_all` until the board
  confirms them, checks only `idle`, `error` and `uninit` as stopped, warns in capitals (`STOP_NOT_CONFIRMED`) when
  Stop is not confirmed, and handles SIGINT, SIGTERM and SIGHUP (not on Windows) with a second Ctrl+C saying Stop is
  in progress. `serialTransport.ts` forwards the terminal's Ctrl+C, listens to port errors, clears a typed line with
  `SPOIL_LINE` and reads the refusal of that clearing line before the first command, so a slow serial answer is read
  whole; on Windows it limits a write. `nodePort.ts` and `serialBridge.mjs` hold the port in a Node process outside Windows, in a
  session of its own, so Ctrl+C does not take the port from Stop, and the port closes when `zplc-hil` ends or dies.
  `hardwarePort.ts` re-reads and compares the force list before a refresh and before Stop, refreshes every 10 s of
  device time, voids the run on a mismatch, and keeps the stop before the force clear; `cli.ts` refuses a scenario
  over 12 s with ticks of 100 ms or less on a board; `firmwareCheck.ts` refuses another board, a dirty image or
  another commit. Tests: `packages/zplc-hil/tests/cli.test.ts`, `hardwarePort.test.ts`, `firmwareCheck.test.ts`,
  `nodePort.test.ts` (Linux, on a pseudo-terminal), `serialTransport.test.ts`, `shellLink.test.ts`,
  `terminal.test.ts`; evidence: host, with the firmware program on this computer for the link cases; no board.
- `tools/hil`: `zplc_tester.py` compiles single files and projects for the board's memory and confirms a stop only on a
  top-level `idle`, `error` or `uninit` state; `hil_devices.SerialTransport` opens with `exclusive=True` and
  `write_timeout=2`, and its `HostRuntimeDevice` starts the runtime in its own session so a Ctrl+C stops it through the
  tool; `zplc_tester.py` restores the signal handlers before `_STOPPING` in `leave_stopped`; `plant_io_bench.py` binds
  a `hil` record to the board target and clean commit (`validate_plant_io_evidence.py` checks the same fields), checks
  the output folder before starting and says how the board was left before writing the record, and describes the echo
  LEDs as lighting and blinking; `store_times.py` counts only accepted answers and says when a run ended early proves
  nothing; `compare_sim.py` refuses another board or firmware and stops the compared program on close or kill;
  `hil_steps.py` waits for link loss on the board clock and closes the previous port before reconnecting. Tests:
  `tools/hil/test_hil_bench.py`, `test_hil_chain.py`, `test_hil_compare.py`, `test_hil_store_times.py`,
  `test_plant_io_bench.py`; evidence: host with fake devices and the firmware program on this computer; no board.
- SHL-015, UX-017: `utils/layoutStorage.ts` keeps a revision of the layout reset and drops a sidebar width save
  scheduled before it; `shell/useSidebarWidths.ts` carries the revision from the move to the save. Tests:
  `utils/layoutStorage.test.ts`, `shell/useSidebarWidths.dom.test.tsx`, journey 39; no board.
- AIX-002: the lesson guide saves the last stage open in `<userData>` as a private file holding the lesson id and the
  stage key (`packages/zplc-ide/shared/lessonStageModel.ts`, `packages/zplc-ide/electron/lessonStage.ts`,
  `packages/zplc-ide/electron/lessonStageIpc.ts`, `packages/zplc-ide/src/learn/lessonStageMirror.ts`); it stays while
  the lesson is open and is removed when the lesson closes or another project opens (`WorkbenchShell.tsx`). The assistant
  and `zplc://lesson/current` read it from there, match it against the open lesson and its stages, and ask the person
  when it is missing, damaged, another lesson's or not a stage of the lesson (`electron/aiProvider.ts`,
  `src/mcp/resources.ts`); the solution is never sent while solutions are hidden. Journey 1 moves to stage 2 and reads
  `zplc://lesson/current` over the real `zplc-mcp` (`jrn001Learner.ts`). Tests:
  `packages/zplc-ide/shared/lessonStageModel.test.ts`, `electron/lessonStage.test.ts`, `electron/lessonStageIpc.test.ts`,
  `src/mcp/lessonPrivacy.test.ts`, `electron/aiProvider.test.ts`, `src/ai/projectContext.test.ts`,
  `src/components/guide/Guide.test.tsx`, `src/shell/WorkbenchShell.dom.test.tsx`; evidence: host.
- FIX-004: what the known limits above do not say. F-036: no code draws the short message
  (toast) after an action, so it left `screens.md`; the notifications say the result. F-072: a development run carries no
  `zplc-mcp`, so its MCP panel shows the missing-command line, and the packaged application shows the preview.
- LNK-014: the pulse warning (`pulseWarningOf`) uses the interval of the task that runs a program the plant map binds, as
  the status of the board gives it or else the project, not a fixed 10 ms (`plantScanMs`), and is held for 5 s after the condition leaves the window (`boardPlantLink.ts`).
- LNK-008, LNK-011: a running Plant I/O mode is kept by `plant/ui/boardFeed.ts` and its plant core by `heldPlant.ts`, not by the
  panel that started it, which the layout rebuilds; `store/feedGuard.ts` holds the question before the plant goes away.
- The host HAL replaces an existing file with `MoveFileExA` on Windows (`zplc_hal_posix.c`): `rename()` failed when the
  target existed.
- D-33 (spec 011 P1, "no silent failure"): the compiler checks a call of a string function against `STRING_SIGNATURES`
  (`stdlib/strings.ts`, held equal to the reference page by `reference.test.ts`); an order comparison or any other operator
  on `STRING` fails where it emitted a comment; `LEN`, `FIND` and `STRCMP` have the result type `INT` and `UPTIME` and
  `CYCLE_TIME` convert as `DINT` into a `REAL` or `LREAL` (they stay untyped elsewhere, because programs store them in a
  `TIME`); an unknown function is reported before the assignment check and lists the nearest names (`nearest-names.ts`); the
  parser keeps the `VAR_EXTERNAL` of a function block and of a method (`externals`) and the symbol table checks it. Tests:
  `packages/zplc-compiler/src/compiler/silent-failures.test.ts`, `packages/zplc-ide/src/transpiler/silentFailures.test.ts`
  (FBD, Ladder, SFC and IL), and the native cases `cmp-005-string-equality-values`, `cmp-005-string-order-through-strcmp`,
  `cmp-005-integer-result-converts-to-real` and `cmp-021-concat-nested-three-strings`. The two `wrong` programs of the
  lesson `st-strings` that use these forms are removed with the lesson merge.
- OSS-002: added `docs/docs/reference/licences.md` (and its Spanish copy), `NOTICE.md`, `README.md` licence links,
  `docs/static/img/generated/provenance.json`, and `tools/ci/oss-licences.ts` (with `tools/ci/oss-licences.test.ts`),
  wired into CI.
- OSS-005: fixed twelve off-by-one `AGENTS.md` rule/guideline citations across specs 011 to 013 (dependencies rule 6,
  bilingual docs rule 5, physical operations rule 8) and added `tools/ci/oss-crossrefs.ts` (with
  `tools/ci/oss-crossrefs.test.ts`), wired into CI.
- AIX-015: `trace_get` answers in mode `changes` by default ("never whole by default"); mode `full` is the 2.0 answer,
  proved byte for byte on recorded traces, and takes no options.
- OSS-001, OSS-003: rewrote the first screen of `README.md` in the terms of spec 014 section 2 with direct OS install
  and first-lesson links; updated `CONTRIBUTING.md` and the English/Spanish `contributing/` docs with build, check and
  review workflows. Verified on a clean clone: the set-up and build commands and the listed checks; the full application suite, the journeys and the firmware layer were not run for this change.

## 2.0.1 - 2026-11-12

ZPLC 2.0.1 fixes the simulation for anyone who used an earlier ZPLC on the same computer.

### What changed for you

- The simulation loads your program again when an earlier ZPLC left programs in `~/.zplc`. ZPLC 2.0.0 refused every
  load there with "Request denied"; the runtime now stores the new program beside the old one. A store whose programs
  are all damaged, or a disk error, still stops the load.
- ZPLC keeps the program of the simulation in its own data folder (`native-simulation` in the user-data folder of the
  application), no longer in `~/.zplc`, which the command line keeps using.
- When the runtime refuses a request, ZPLC says why, for example "The native runtime could not load or store the
  program (PROGRAM_LOAD_FAILED).", instead of "Request denied".
- The release notes open with a table that links the installer of each system, and the site has a download page that
  offers the installer of your computer.
- A release holds fewer files: the per-platform checksum and evidence files are no longer on it, and `SHA256SUMS`
  still lists every file you download.

### Breaking changes

None.

### Migration

1. The program that the simulation of ZPLC 2.0.0 or an earlier version kept in `~/.zplc`, with its retained values, is
   not carried over to the new folder: open your project and start the simulation again. `~/.zplc` stays in place for
   the command line.

### Known limits

- The known limits of 2.0.0 still hold: no board has been flashed or run, and ZPLC is not a safety PLC
  ([Safety and limitations](docs/docs/safety-and-limitations.md)).
- The main process writes a refusal of the runtime to its standard error, which an application opened from the desktop
  does not show; the sentence on the screen names the reason.

### Details for contributors

- Program store (`zplc_program_store.c`): an intact program of another contract draft or ISA version (its CRC-32
  matches) is a stale rollback, `ZPLC_PSTORE_ROLLBACK_STALE`; the commit writes the slot that does not hold it, so a
  power cut during the write leaves the store usable. Damaged records and I/O errors still fail closed, and the
  persisted format is unchanged. A real store from before the draft counter is the fixture
  `firmware/lib/zplc_core/tests/fixtures/store-before-draft-counter/`.
- Studio gives the runtime `ZPLC_PERSIST_ROOT=<userData>/native-simulation`: always when packaged, and when unpackaged
  unless the environment names one; `nativeSimulationEnvironment` takes the userData path.
- `registerIpcHandlers` logs every handler failure, and the native simulation request answers a refusal of the runtime
  with a fixed sentence chosen by its error code (`NATIVE_RUNTIME_REFUSALS`); anything else stays "Request denied".
- Release: the notes open with a Download table built from `run-results.json` (new field `sha256sums`), and the upload
  jobs keep `SHA256SUMS-<platform>` and `release-evidence-<platform>.json` in the bundle artifacts.
- Site: the `/download` page (`docs/src/pages/download.js`) detects the system and links its installers.

## 2.0.0 - 2026-11-12

ZPLC 2.0.0 is the first stable release. It follows the release candidates 2.0.0-rc.1 to 2.0.0-rc.3.

### What changed for you

- **ZPLC saves your work and tells you what happened.** It keeps a copy of every
  modified file and offers it back after a crash, shows each build, save, deploy
  and test result as a notification that opens its details, can cancel a long
  operation, and keeps the preferences you set. A project exports to one archive
  and imports back byte for byte.
- **Learn teaches with reading pages and a lab.** A lesson that has a reading page opens it first, over the workbench: an
  explanation, drawings of Ladder rungs and a try-it lab that you run inside the page. **Practice** opens the lesson beside
  the editor. The first path of the Learn home is the **Ladder path**, _Ladder diagram from zero_, a course for someone who
  has never programmed a PLC, and every lesson of it has a reading page.
- **A Ladder rung can hold function boxes.** Comparison, math and scaling functions sit in a rung as boxes with EN and ENO
  wires, are inserted and bound from the palette, show their values while you monitor, and several boxes may write one
  variable.
- **The project tree does more.** New folder, rename, move and duplicate keep the
  open tabs and breakpoints, a change made outside ZPLC is picked up, and a
  folder of library blocks is offered to every editor.
- **The language is more correct.** `LREAL` and the 64-bit integers work, structures,
  enumerations and arrays keep their declared width, strings no longer modify
  their arguments, the timers and counters follow IEC 61131-3, and a build says
  which element of an IL, ladder, FBD or SFC file a message is about. A project
  keeps its Structured Text files as one compilation unit.
- **Simulation is closer to the target.** Tasks of different intervals run, each
  released on its own interval, a deadline miss is counted, any input of the
  running program can be set or forced from ZPLC, and `VAR RETAIN` values are
  kept from one run to the next.
- **ZPLC simulates in the browser when the native runtime cannot start.** The runtime is
  the native session built to WebAssembly, with the loader's verifier, the scheduler core and
  the retain rules of the firmware; the status bar says **WASM fallback · degraded** and lists
  what it does not have (communication blocks, serial, pins, real-time timing), and the console
  says why the native simulation did not start. Retained values are kept with the project.
- **Scenario tests give the same answer everywhere.** The ZPLC application, the command line and
  the MCP server run them the same way, and the **Interlocks** tab lists which
  pairs of outputs are asserted never to be on together.
- **Boards are described once.** `firmware/app/boards/boards.json` holds the
  channels, addresses and safe values of each board, the ZPLC application's I/O mapping editor
  reads it, a variable on an address the board does not have is a build error, and
  the firmware's I/O table is generated from it.
- **A controller is safe on a plant network by default.** MQTT is off and names no
  broker until an operator sets one, TLS verifies the certificate, no command prints
  a credential, `zplc config save` writes what it says, and no message from Modbus,
  MQTT or a cloud service can start or stop the program, set a force or load a program.
- **New documentation.** An install page, the tutorial _Blink without hardware_ with
  real screenshots, how-to guides for Modbus, MQTT and Sparkplug B, the cloud blocks,
  mapping I/O, forcing values, retained values, scenario tests, project archives,
  the command line, debugging, AI and MCP, porting to a board and troubleshooting,
  one hardware support page and one safety and limitations page, in English and
  Spanish. The language, function, shell, Kconfig, project file and protocol
  references are generated from the source. The project schema names every board of
  the manifest, so an editor that reads `zplc.schema.json` no longer flags
  `waveshare_rp2040_zero`, and a test fails when the two lists differ.
- **The bench procedure is written down and its tools are tested without a board.**
  [Hardware in the loop](docs/docs/development/hardware-in-the-loop.md) says what a
  person does at the bench, one command runs the whole chain and writes a record, and
  no record of a board exists yet.
- **Releases are made by a pipeline you can read.** A rehearsal runs everything and
  publishes nothing, the notes say which check each file passed, a bill of materials
  is written from the lockfile, the command line and the MCP server are standalone
  executables, and every file has a checksum and a build attestation.
- **A release carries the firmware of every board, and ZPLC shows the one you need.**
  The release pipeline builds one image per board of the manifest in the format the
  board flashes (UF2 for the two RP2040 boards, one binary for the ESP32-S3, binary
  and ELF for the others), with its checksum, the version and commit it was built
  from and the evidence level of its board. In **Project settings**, **Target**,
  ZPLC shows the image of the board of your project, its SHA-256, where the file is
  and the steps to flash it; the images of the Raspberry Pi Pico and the ESP32-S3
  travel inside the installers. ZPLC does not flash: you do.
- **The Linux packages let you open a board's serial port.** The `.deb` and the `.rpm`
  install a udev rule that gives the user who is logged in access to the USB serial
  device of the boards whose identifier the project has recorded (the two RP2040
  boards today); the install page says how to apply it without a reboot, and the
  group that the other boards need.
- **The simulator keeps up on a slow computer.** A running simulation reports its state on
  every scan; the window now takes those reports in batches, at most twenty a second, so
  on a loaded machine the live panel and its buttons no longer fall seconds behind.
- **ZPLC tells you about a newer release.** With the optional check turned on, or when
  you press **Check now**, a dismissible notice names the release, its address and the
  update step of your system. Nothing is downloaded or installed.
- **The README and the install page open with a Download section** with one line per
  system and what that system asks the first time you open the file.

### Breaking changes

- **There is no hosted browser build.** ZPLC is the desktop application only; the WebAssembly simulation fallback of the
  application stays.
- **A fault latches after 3 consecutive deadline misses instead of 1** on every runtime
  (`CONFIG_ZPLC_DEADLINE_MISS_LIMIT`; set it to 1 for the earlier behavior).
- **Rebuild every program and reflash every board.** The binary contract has a draft
  counter (now 6), and a program or a firmware image of another draft is refused
  by the loader, the runtime, the firmware shell and the ZPLC application, with both numbers.
- **A `VAR_IN_OUT` of a function block is passed by reference.** A block called
  without binding it faults; rebuild programs that declare one.
- **Event and interrupt tasks fail the build.** A task with `trigger` `event` or
  `interrupt` is an error at its definition in `zplc.json`; use `cyclic`.
- **The default MQTT broker is gone.** A controller that relied on `test.mosquitto.org`
  has MQTT off until its operator names a broker, and the default transport is TLS on
  port 8883 with the certificate verified.
- **The board file moved.** `supported-boards.v1.5.0.json` is replaced by
  `firmware/app/boards/boards.json`, which has no version in its name.
- **A text no longer converts to a number, a `BOOL` or a time**, and a constant array
  index outside the bounds is a build error: programs that relied on either now fail
  to build, with the line.
- **A rebuild discards retained values**, because a program that differs by one
  byte has another identity.

### Migration

1. Rebuild every program with this version and reflash every board with firmware of
   the same version; both numbers appear in the refusal if you do not.
2. Run `zplc-cli migrate-preview` on a version 1 project and read the diff before
   you accept it: [Migrate a version 1 project](docs/docs/ide/migration-v1-to-v2.md).
3. Name the MQTT broker of every controller that used the old default, and install
   its CA certificate, or set the transport you need explicitly.
4. Change a task that used `event` or `interrupt` to a cyclic task.
5. Read the board file from `firmware/app/boards/boards.json` in any tool of yours
   that read the versioned file.
6. The product is now called ZPLC, and the application stores its data in a folder
   named `ZPLC`. On the first start it copies the folder of the release candidates
   (`ZPLC IDE`) once, so your settings, recent projects, Learn progress and recovery
   copies carry over, and it leaves the old folder in place. The operating system's
   secure storage (the macOS keychain, and possibly the Linux keyring) may not carry
   the entries of the old name over: if you stored an AI assistant key, enter it again.
   Installer files are now named `zplc-<version>-<os>-<arch>`.

### Known limits

- No board has been flashed, booted or run: every board is at the `cross-build`
  level, and nothing is verified on a physical device
  ([Hardware support](docs/docs/reference/capabilities-evidence.md)).
- No Modbus, MQTT, Sparkplug B or cloud exchange has been tested with a real device,
  broker or service, and no cloud block was verified against a service, an emulator or
  a recorded exchange. The handshake of the communication blocks and the separation of
  the four Modbus data areas are not final.
- Retained values are proven on the host, `native_sim` and the simulator only; every
  shipped board profile turns persistence on, and no board has been measured.
- TLS is off on the Nucleo-H743ZI and the Arduino Opta until their random generator is
  verified on the board, so MQTT runs over plain TCP there.
- The browser runtime is degraded and was run on one engine: the module under Bun and in the
  Electron renderer on Linux. Its timing is the browser's, its communication blocks answer
  `STATUS` 10 (unavailable), and it has no serial port and no pins
  ([Browser runtime](docs/docs/runtime/browser-runtime.md)).
- The installers are not signed with a paid identity: Windows asks you to confirm the
  first launch and macOS needs **Open Anyway**
  ([Install ZPLC](docs/docs/getting-started/install.md)).
- The installers were not launched by a hosted run: the release workflow installs or
  mounts and launches every installer format before it makes the draft, but no hosted
  release run has executed them yet.
- Timing is not measured on any board, and ZPLC is not a safety PLC
  ([Safety and limitations](docs/docs/safety-and-limitations.md)).

### Details for contributors

- Removed: the hosted browser build; ZPLC is the desktop application only (REL-037, decision D-07).
  The `build:web` and `smoke:web` scripts, the `/app/` deploy of the docs site and the page
  "ZPLC in the browser" are gone. The WebAssembly simulation fallback of the desktop app stays.
- The scheduler is one portable core, and the firmware fails safe (RT-008, RT-014, RT-018 to
  RT-022). Task order, the deadline check, the fault latch and the safe state are decided in
  `zplc_sched_core` and used by the host runtime, the Zephyr scheduler and the single-task
  configuration, which is now a one-task configuration of the core (the same input latch, deadline
  check and status) and no longer a loop of its own; one trace of decisions holds the host and
  the firmware to the same answers (`test_sched_equivalence`, `scheduler_equivalence`).
  **Changed defaults**: the consecutive deadline misses that latch the fault are 3 instead of 1 on
  every runtime (`CONFIG_ZPLC_DEADLINE_MISS_LIMIT`, `ZPLC_DEADLINE_MISS_LIMIT`; 1 restores the
  earlier behaviour), the target reports the warning, the miss run, the limit, the last overrun
  and the fault reason (`zplc sched status`), and a deploy stops the running program before it
  transfers a byte. The time a scan reads is latched once per scan and the string opcodes are
  charged to the instruction budget by their bytes (RT-006). A processor fault, a stack overflow
  or a kernel panic drives the outputs safe, records the reason in RAM that a reset does not
  clear and reboots; `zplc sys reset [--json]` reports why the part was reset (power-on,
  brown-out, pin, software, watchdog, fault or unknown) and what the previous run left, and the
  runtime waits in STOP after every reset. Each board profile in `boards.json` has a `watchdog`
  object (policy in STOP, paused and in a fault, timeout and its maximum); no board has the
  hardware watchdog enabled, because none has the hardware record of its reset timing (HIL-010).
  The WebAssembly runtime runs the same core and the same session (see the entry on the browser runtime below);
  nothing here was run on a board.
- A project declares the value an output takes in the safe state, and the artifact carries it (RT-023).
  An output is still off whenever the program does not control it (STOP, a pause, a latched
  fault, the boot, a deploy in progress); a row of `io.outputs` with `"safe": true` is on instead,
  and the board's own level for the channel is replaced in both directions. The declaration is a
  new `SAFE` segment (`0x41`, entries of offset, bit and value) so that a program and its safe
  state are one unit: a restored program restores its declaration, and a replaced program
  replaces it. **Contract change, draft counter 5 to 6**: artifacts built before are refused and
  must be rebuilt, the committed ones and the fuzz seeds are restamped, and `ZPLC_LOADER_ERR_SAFE`
  (`-19`) and `ZPLC_LOADER_MAX_SAFE` (64) are new. The build refuses a `safe` that is not `true` or
  `false`, one on a row that is not a digital output bit or is an input, a duplicate, and an output
  the selected board has no digital channel for, naming the output and the board; the firmware
  refuses the same declaration at deploy and at boot restore. The compile result lists the declared
  values (`declaredSafe`) for a deploy confirmation; the screen is not part of this change.
  `tools/contract/safe_cross.py` has the C loader read what the compiler writes. The hardware
  state of a pin between power-on and the first instruction of the firmware is the part's own and
  is not claimed.

- The WebAssembly runtime is built and shipped, and runs the shared core (IDE-025, RT-008, RT-009, RT-027).
  `tools/wasm-core/build.ts` builds one module with `clang` and `wasm-ld` from the sources of
  the native runtime (`zplc_core`, the loader and its verifier, `zplc_sched_core`, `zplc_retain`,
  the program store, `native_runtime_session.c`) and the WebAssembly port of the HAL
  (`zplc_hal_wasm.c`, five imports of `zplc_host`); the Emscripten build and
  `scripts/build_wasm.sh` are gone. The Vite build of the IDE embeds it
  (`scripts/wasmRuntimePlugin.ts`, the virtual module `virtual:zplc-wasm-runtime`) and writes
  `dist/wasm-runtime.json` with its size, SHA-256, commit and compiler; a machine without the
  tools builds a ZPLC that says it has no browser runtime, and CI fails. The page may compile
  WebAssembly (`'wasm-unsafe-eval'` in `script-src`, nothing else is evaluated). The native
  runtime failing to start, or `ZPLC_RUNTIME=wasm` in an unpackaged app, makes the simulation run
  on it, with the reason in the console. Every communication block answers `STATUS` 10.
  Evidence: `wasmRuntime.test.ts` (the golden trace of the scheduler core test suite, RT-009),
  `wasmConformance.test.ts` (all 499 conformance cases that build, through the adapter),
  `wasmRetain.test.ts` (the retain scenarios of the host session and the project folder), journey
  8b. Not done: no other browser engine, no timing measurement, no cross-origin isolation work.
- The hardware-in-the-loop tools are repaired and tested without a board
  (HIL-001 to HIL-009, HIL-012, HIL-017). Every script of `tools/hil` exits
  non-zero when a check fails, or is listed with its reason in
  `tools/hil/non-gating.json`; none names a device path or needs pyserial to
  load, and the serial port is a parameter, `ZPLC_SERIAL_PORT`, or found from the
  USB identifiers of the board. The 50 language fixtures compile with the
  repository compiler and their expected values, in `tools/hil/fixtures.json`,
  are checked on the native runtime in CI; the 11 tracked `.bin` files are gone.
  `packages/zplc-hil` compiles, deploys and observes through a device link, and
  has a hardware runtime port for the scenario engine. `run_chain.py <board>`
  runs the whole chain, prompting for each physical step, and writes a run
  record; it and `zplc-hil run` exit with an error without an interactive
  terminal. `tools/test_crc32_cross.py` compares the C implementation with the
  TypeScript one. The page [Hardware in the Loop](docs/docs/development/hardware-in-the-loop.md)
  says what a person does at the bench; the board records of HIL-010 do not
  exist yet. The records carry the firmware identity that the image reports
  (`zplc sys build --json`: commit, dirty, board, ABI, draft, options and their
  hash). The Pico and ESP32-S3 profiles no longer turn the HIL trace on (HIL-013);
  a HIL image adds `tools/hil/hil_debug.conf`, the chain prints and records
  that build command, and `tools/hil/validate_hil_trace_profile.py` fails a
  profile that sets it: the `.conf` files of the single manifest
  `firmware/app/boards/boards.json`, the ones Zephyr applies for each of its
  board names, every `.conf` of `firmware/app/boards` and `prj.conf`. The chain
  compares the I/O description the image reports (`zplc sys io --json`) with
  the one of `boards.json` and fails on another board, hash or size; its pending loopback
  and analog items name the channels of that description and leave the wiring
  `TO BE FILLED`. A run on real hardware of a named, clean image also writes the
  flat evidence record the manifest derives a support level from; no run on a
  stand-in does, and adding it to `evidence_refs` is a person's edit.
- A controller that was never configured is safe on a plant network, and the
  settings that `zplc config save` reports are the ones it stores (COM-014,
  COM-015, COM-027). The default broker (`test.mosquitto.org`) is gone: MQTT is
  off and has no broker until an operator names one. The default transport is
  TLS on port 8883 with the broker's certificate verified; turning
  verification off (`mqtt_security 1`) is refused by a release image and, in an
  image built with `CONFIG_ZPLC_MQTT_ALLOW_INSECURE_TLS`, shows
  `tls-verify: OFF` in `zplc mqtt status` and a warning in `zplc status`. A
  password, key, SAS key or user name is shown as `(set)` or `(not set)`: a
  test sets a known value for each and finds none in the output of any
  reporting command or in the log. **`zplc config save` used to write nothing
  and print `OK: Config saved`**: the settings handler had no export, so the
  save was a no-op on every board. It now writes the 70 settings and the
  Modbus overrides to the same store as the program (HAL NVS, keys `cfg_NN`),
  stops and reports at the first entry that fails, and a test sets each
  setting through the shell, saves, reboots the configuration and compares
  them. `zplc config reset` reports a failed save too. A board whose store
  cannot be mounted (the Nucleo-H743ZI) now reports the error instead of
  `OK`. The AWS fleet certificate and key were never mapped to a store entry,
  so their save always failed; they are mapped now. An Azure direct method is
  answered `501` instead of `200`, since none is implemented. A new project
  in the IDE (and `packages/zplc.json`) starts the same way, with MQTT off, no
  broker, TLS on port 8883 and the certificate verified, and the settings page
  always sends `mqtt_security` so the device never falls back to its own
  default; `firmware/configure_zplc.py` has no default broker and asks for
  `--broker`. The editor keeps the `warnings` list of `zplc status --json`.
- Release firmware has no command that reads or writes memory outside the PLC
  regions (COM-022). The Zephyr shell's `devmem` was on by default in every
  board image; `firmware/app/prj.conf` turns it off, the diagnostic image
  (`firmware/app/diagnostic.conf`) turns it on with
  `CONFIG_ZPLC_SHELL_RAW_MEMORY`, and the application build stops when the
  two disagree. `zplc dbg watch` and `zplc dbg timer`, which only printed
  "not yet implemented" and succeeded, read a typed value and a timer
  instance now.
- TLS cannot be built on a random generator that is not cryptographic
  (COM-016). The build stops when TLS is enabled together with
  `CONFIG_TEST_RANDOM_GENERATOR` or without a cryptographic random source
  (`zplc_rule_tls_with_test_random_generator`). The Nucleo-H743ZI and Arduino
  Opta images set that option; they use the STM32 hardware generator now, and
  **TLS is off in them** until the generator is verified on the board
  (HIL-011): MQTT there runs over plain TCP, and a TLS transport is refused
  instead of downgraded. The firmware compiles with MQTT and TLS off for the
  first time (unused buffers and the secure-websocket transport were not
  guarded).
- No message from Modbus, MQTT or a cloud service changes RUN/STOP, sets or
  clears a force, or downloads a program, and two checks say so (COM-017):
  `tools/firmware-test/check_inbound_authority.py` reads the compiled objects
  of the inbound handlers of every board image and fails on a reference to
  run control, the force table, the program loader or store, or a reboot; and
  `firmware/tests/inbound_authority` drives every Modbus function code and
  every write count through the product's framing and mapping in front of a
  core whose authority entries count their calls. `firmware/tests/inbound_mqtt`
  compiles the product's MQTT client with its Sparkplug B protobuf files and
  delivers hostile topics and payloads to it under each of the five profiles:
  nothing reached run control, the force table or the loader, and the only
  write was to a subscribed variable, queued through the exchange
  (`zplc_exchange_write`), the one interface the inbound sources may reach.
  The link check lists the exchange symbols and refuses an inbound object that
  reaches the scheduler, the force table or the loader directly, and refuses
  the exchange object itself if it does.
- No MCP tool and no AI path opens the device link (COM-030).
  `src/mcp/deviceLink.test.ts` enumerates the tools and resources of the live
  server, builds the module graph of the MCP entry point and of the AI
  provider and finds no serial, upload or socket module in them, and runs the
  tools with a trap on every socket and serial entry point;
  `electron/aiDeviceLink.test.ts` shows that an AI request carries only its
  six fields. While writing it, `compiler_check` and `compiler_compile`
  turned out to answer `MCP_INTERNAL_ERROR` for every real project: the
  compiler summary gained `draftCounter` and the MCP result schema did not;
  the schema knows it now, and a test runs the shipped operations (not stand-ins)
  through the dispatcher over a bundled project.
- A Modbus function block that is reset while its request is in flight no
  longer hands the slot to another block (COM-008): the worker owns a queued or
  running slot until it is through, a full request queue writes the whole
  `STATUS` word, and a test holds a request in the client while it resets one
  block and starts another.
- The release pipeline can be rehearsed and says what it did (REL-030, REL-027,
  REL-017). **Release Build** has a _Rehearsal_ input that is on by default: it
  runs every job, renders the notes and one `SHA256SUMS` as an artifact, and
  makes no draft, upload or attestation. A run publishes only for the push of
  the exact version tag, or a manual run on that tag with the rehearsal
  unticked (`scripts/release/resolve-release.ts`, tested with the events of the
  workflow). The notes and the title are rendered from the job results, the
  platform bundles and the JUnit reports of the run: a file is called signed
  only when the signature check of that run passed, a platform whose job failed
  is listed as having no files, and a prerelease title says how complete it is.
  Prerelease tags continue the `rc` sequence (`alpha`, `beta` and `preview`
  names, which sort below `rc.3`, are refused), and `CHANGELOG.md` is checked to
  hold only tagged versions (`2.0.0-rc.2` has no tag and is listed as the
  exception). `RELEASING.md` is the one checklist, with every external service
  and its cost (none).
- The bill of materials is written from the lockfile (REL-018, REL-019).
  `scripts/release/sbom.ts` produces CycloneDX 1.5 from `bun.lock`, the
  workspace manifests and `west.yml` (1,670 components) instead of a scan of the
  installers, and fails when the document holds fewer packages than the
  lockfile lists or than the recorded floor. The third-party notices of the
  packages and fonts that ship are generated while packaging and are
  `THIRD-PARTY-NOTICES.txt` in the resources of every installer; a package with
  no licence or a font with no entry in `scripts/release/font-licences.json`
  stops the build.
- The firmware says which build it is (REL-023). A generated header carries the
  version, the commit (and whether tracked files differed from it), the board,
  the bytecode ABI and draft counter and the `CONFIG_ZPLC_*` options with their
  hash. `zplc version` prints it and no longer prints the compile date, so one
  commit is one image; `zplc sys build [--json]` reports it as a command of its
  own, because the ZPLC application's handshake accepts exactly the keys of
  `zplc sys info --json`; the native runtime reports it as `build` in
  `session.hello`. On the Pico the image grows by 1,472 bytes of flash and none
  of RAM. A test drives the real shell of `firmware/app` on `native_sim`.
- The CLI and the MCP server are released as standalone executables (REL-026,
  IDE-026). `scripts/release/binaries.ts` compiles both with `bun build
--compile` for Linux, macOS and Windows on x64 and arm64 and names them
  `<tool>-<version>-<os>-<arch>[.exe]`; each platform job builds and smokes them
  on its own architecture (`--version`, a compile of a bundled project, the list
  of MCP tools). Each is about 98 MB, the size of the embedded runtime.
- The unpacked application is checked for what it must hold (REL-034):
  `bun run smoke:packaged-content` looks for the text of every example project
  file in the renderer bundle inside `app.asar`, the id of every lesson (found
  by pattern, so a lesson package that is added is covered), every bytecode
  example, and a licence notice for every package and font of the archive.
- Analog inputs and persisted keys have native_sim tests (IO-006, IO-008,
  IO-018). `io_analog` runs the analog inputs of a description over the ADC
  emulator and shows that a required channel that cannot be configured fails
  `zplc_hal_init()`, not the first scan. `hal_persist_keys` stores, reads and
  deletes every key the runtime uses over the NVS of the flash simulator; the
  two AWS fleet credential keys had no NVS identifier on Zephyr, so the
  credentials were never persisted, and now have one. What the boards do with
  these needs the bench of HIL-010 and is not claimed here.
- ZPLC reads the board I/O description (IO-003, IO-004, IO-017). The I/O
  mapping editor of the project settings lists the channels of the selected
  board with their pin names, offers only those channels for a row and flags
  a row on an address the board does not have; a build fails with an error
  that names the variable, the address and the board when a variable is
  located where the board has no channel. An image word that no pin drives is
  listed under `io.virtual` in `zplc.json` (the `analog_test` temperature in
  `%QW4` is one). Hardware deploy admission compares the `io` identity that
  the firmware reports in `sys info --json` with the description ZPLC holds
  and the process-image bytes the program's code touches with the channels of
  the board, and refuses a mismatch with a message that names the board; a
  program that touches no I/O is not held back. The bundled examples are
  checked in CI: each targets the board its name and text state, its rows are
  channels of that board and it builds for it. The Waveshare RP2040-Zero also
  has its size budget and clang-tidy baseline for the cross-build matrix.
- Firmware I/O is driven by the board description, not by C source (IO-002,
  IO-005, IO-007, IO-018). `firmware/zephyr/scripts/gen_io_table.py` turns the
  board's entry of `boards.json` into the I/O table at build time and the
  scheduler, the HAL and the single-task loop synchronize the process image
  through it, so a channel is an edit of the JSON and of the overlay and no
  C change; a board that is not in the manifest keeps the old `led0`-`led3`,
  `sw0`-`sw3` and `adc` map as a default profile. The generated file asserts
  that every described alias, pin and controller is the devicetree's and
  stops the build with a message that names the channel when they differ. The
  GPIO and the analog inputs are configured in `zplc_hal_init()`, before the
  runtime can enter RUN, and a required channel that cannot be configured
  fails it. The image sizes are what the channels need, with Kconfig
  overrides and a build assertion; the memory behind the images stays the 4 KB
  of the instruction set (shrinking it is a contract change). `sys info
--json` reports the identity of the description (`io`). The native_sim suite
  `io_table` runs the same test over two descriptions, one with three outputs
  and an input more, and a host test covers the accessors every port shares.
  `tools/ci/check_hal_contract.py` fails when a HAL function lacks an
  implementation on a port or a caller, and `zplc_hal_mutex_destroy()` is now
  implemented on the Zephyr and WebAssembly ports. Every declared HAL function
  now has a caller: `zplc_core_shutdown()` releases the process-image mutex
  through `zplc_hal_mutex_destroy()`, and the DNS function and four socket
  functions, which nothing called (the application opens its own sockets), left
  the HAL on the three ports. The ledger in `tools/ci/hal-contract.json` is
  empty.
- The board manifest is one unversioned file with an I/O description per board
  (IO-001, IO-009 to IO-012, IO-014, IO-015). `firmware/app/boards/boards.json`
  replaces `supported-boards.v1.5.0.json` and is the only source of the board
  table for the ZPLC application, the docs, CI and the MCP `boards_list` tool. Each of the
  seven profiles lists its channels with direction, kind, IEC address, pin or
  terminal name, devicetree binding, electrical notes and safe value; the
  Raspberry Pi Pico maps its on-board LED (GP25) and four inputs, the ESP32-S3
  profile describes the ESP32-S3-DevKitC-1 (N8R8; the LilyGo T-Display S3
  settings moved to `boards/profiles/lilygo_tdisplay_s3.overlay`), the Arduino
  Opta maps its four relay outputs, and the Waveshare RP2040-Zero profile is a
  valid configuration listed in the manifest, built in CI and in the size
  budget. The support level is derived from the evidence records the manifest
  references and is no longer a field; with no record a board is
  `cross-build`. The reference page now shows each board's channels, the
  image bytes they need, the footprint from the size budget and the
  description hash. `tools/hil/validate_supported_boards.py` also accepts the
  `tidy_board` key of the cross-build matrix, which it rejected.
- Three of the fifteen modules over the new size limit are split (IDE-014): the
  project settings are one module per section (2,181 lines to 213 and eleven
  files of at most 430), the Explorer's context menu and confirmations are
  their own module, and the declaration of `window.electronAPI` is out of the
  shared types. Twelve remain on `tools/ci/module-size-offenders.json`, each
  with the work package that owns its split.
- The declared-interlock coverage check is a view of its own (IDE-032): an
  **Interlocks** tab in the lower panel, no longer a section of Problems. It
  runs the same check on the saved project, lists each declared pair as
  Covered or Missing exact NEVER coverage, and keeps its scope text: it checks
  saved scenarios and establishes no physical safety, timing or certification.
- Scenario tests with temporal assertions give the same result from the ZPLC application, the
  CLI and the MCP tools, and a test says so (IDE-031):
  `src/cli/scenarioParity.test.ts` runs every bundled project, each scenario by
  itself, and a project with a failing assertion through the Tool API, the CLI,
  the MCP dispatcher and the presenter of the ZPLC application, and compares the verdict, the
  program and trace hashes, and the assertions and sampled outputs. No
  divergence was found: the three entry points share the Tool API.
- The project tree lists the project's function blocks, functions and data
  types, and a library folder makes its blocks available to every editor
  (IDE-023). Under the file tree the Explorer has a Declarations section with
  the declarations that the Structured Text files the build reads declare
  (directly in `src` and directly in each folder of `libraries`), grouped under
  their file; choosing one opens the file at its name. It uses the build's own
  rules for `libraries` (`buildOptions.ts`, the workspace reader of the Tool
  API) instead of a mechanism of its own: **Library folder...** lists a folder
  in `zplc.json`, the tree marks it `library`, and the blocks of its files are
  in the FBD and LD palettes and in the completion and hover of ST. A file the
  build does not read (neither in `src` nor directly in a library folder) is
  marked `not compiled` in the tree and its folder is offered with a **List as
  library** button; the walk that finds such files is one module
  (`project/unlistedSources.ts`) that the Tool API and the ZPLC application both use.
- A project exports to one archive and imports back into an equivalent project
  (IDE-022). **Export Project Archive** (Build options) writes a zip of the
  project files that is the same bytes on every machine (entries sorted by
  path, stored, dated 1980-01-01); **Import a project archive** (Welcome)
  reads one, says what it holds, and extracts it byte for byte into an empty
  folder the user chooses before opening it. Both go through typed operations
  of the main process behind native dialogs, and the reader refuses paths that
  leave the folder, links, encryption, colliding names, checksum mismatches
  and archives over the limits. A version 1 project, opened or imported, shows
  the lines its migration changes in `zplc.json` in a dialog of its own, and
  **Apply migration** is the save.
- The Welcome screen loads without the code editor, the visual editors or the
  project settings (IDE-015): the workbench (toolbar, editor area and lower
  panel) loads when a project opens, and each editor and the settings load the
  first time a file of their kind or the settings are opened. The entry chunk
  of the page went from 5.2 MB (1.34 MB gzipped) to 0.9 MB (0.23 MB gzipped).
  Only the Monaco core ZPLC uses is bundled, so the CSS, HTML, JSON and
  TypeScript language workers (about 9 MB) and the 80 basic languages are no
  longer built, and the installer holds no source maps. `welcomeBundle.test.ts`
  proves it on the build output, and journey 38 on the development host.
- CI checks the structure of the ZPLC application's source (IDE-014, IDE-033):
  `tools/ci/ide-structure.ts`, run by `bun run lint:ide` and by
  `bun test ./tools/ci`, fails when a store module imports a component, when a
  command-line or MCP module imports from `electron/`, when static imports form
  a cycle (the path of each cycle is printed), and when a hand-written module
  has more than 800 lines. The modules above the limit today are on
  `tools/ci/module-size-offenders.json`, one entry each with its size and the
  split it needs; the list can only shrink. The one command-line import of the
  Electron folder that cannot move yet (the native simulation supervisor) is on
  `tools/ci/layering-exceptions.json` with the reason. The store no longer
  imports the breakpoint helpers or the build-evidence types from `components/`,
  and the sensitive-configuration helpers no longer form an import cycle with
  the file system and export modules.
- The reference pages are generated, in English and Spanish, from the sources they describe, and CI
  fails when one is stale (DOC-006, DOC-007, DOC-008, DOC-014). A page per language (ST, IL, LD, FBD,
  SFC) is read off `conformance/matrix.json`, the executed cases and the expected-failures list, with
  the I/O addressing and what is not supported; the 57 functions, the 240 type conversions and the 34
  function blocks of the compiler registry each have a signature or pin table, a description and an
  example that CI compiles and runs; the Kconfig options, shell commands, `zplc.json` fields, scenario
  files, `zplc-cli` commands, MCP tools and resources, and runtime session requests are read off their
  source files. A check reads every code span of the documentation and fails on a Kconfig symbol,
  shell command, C name, IEC call or repository path that the source does not have; what is
  deliberately absent is listed with its reason in `docs/doc-claims-allowlist.json`. No editor
  screenshot is published yet: the language pages say so instead of showing a drawing.
- Runtime hardening of the firmware and the host runtime (RT-010 to RT-034):
  - Memory seen from outside the scan is whole and respects forces. The Modbus
    server, MQTT and the shell debug commands read a snapshot that the scan
    publishes at its commit, and they and the Modbus clients queue their
    writes, which the scan applies at its next input latch through the
    force-aware interface: a forced
    variable keeps its forced value whatever a client writes, and a Modbus
    write of the two registers of a 32-bit value sets only the half it
    addresses. A write that does not fit the queue
    (`CONFIG_ZPLC_EXCHANGE_QUEUE_BYTES`) is refused whole and a Modbus TCP
    client gets exception 6.
  - The process-image lock is no longer held while the physical outputs are
    written, a line is printed or a call can block; the scan reads the inputs
    before it takes the lock and writes the pins after it releases it. A lock
    that cannot be created or taken is reported by every caller:
    `zplc_core_init()` returns -1, a control call returns
    `ZPLC_SCHED_ERR_LOCK`, and a scan that cannot take the lock drives the pins
    safe and latches the fault.
  - A program load is a cold start on every runtime: the variables and the
    forces of the program it replaces never carry over
    (`zplc_core_cold_start()` and `zplc_core_warm_start()`).
  - The firmware starts the scheduler, the program store and the control link
    before the network, time, fieldbus and cloud services, and a service that
    fails to start no longer stops the runtime.
  - The largest artifact is one number, `CONFIG_ZPLC_CODE_SIZE_MAX`: the program
    store keeps and restores an artifact of that size (it is chunked under
    `CONFIG_ZPLC_PROGRAM_STORE_CHUNK_SIZE`), the loader accepts it and the shell
    and the IDE advertise it. **Behaviour change:** the Raspberry Pi Pico
    profile now advertises 24576 bytes, the STM32F746G Discovery profile
    16384 bytes and the Arduino Opta WiFi profile 32768 bytes, the largest
    sizes their storage and RAM hold with three copies of the program in RAM;
    the build fails when two slots of the configured size do not fit the
    storage partition. The firmware keeps no resident copy of the program
    beside the upload staging buffer: `zplc reset` reloads the loaded program
    from the program store (and cancels an upload in progress), which saves
    one program of RAM on every board.
  - A power cut at any moment of a program deploy leaves the previous or the
    complete new program; the store logic is one implementation shared by the
    host runtime and the firmware, tested with a power cut and a torn write at
    every operation.
  - Every size, depth and priority has a Kconfig range and a build-time rule,
    and the core compiles without Zephyr headers. The scan coordinator is
    checked to outrank the communication, shell and log threads
    (`CONFIG_ZPLC_COMM_THREAD_PRIORITY`), and the boards with a network stack
    run its threads preemptible.
  - One CRC-32 and one set of little-endian helpers (`zplc_crc32.h`,
    `zplc_bytes.h`) replace the copies of the loader, the RETAIN records and
    the program stores. The test-only entry points moved out of the public
    headers into `firmware/lib/zplc_core/tests/include/zplc_test_hooks.h`.
    `zplc_retain_config_t.lock` is now `int (*)(void)` so a lock failure can be
    reported.

- Learn lessons are data packages with one generated index of ids (LRN-009, LRN-027,
  LRN-028). Each of the ten lessons lives in `packages/zplc-ide/lessons/<id>/`: a manifest
  (id, version, module, level, prerequisites, languages, tracks, plant, estimated time,
  starter, solution, and the reference scenario with its content hash), English and
  Spanish text with the same structure, learning objectives, two hint levels, and the
  reference scenario. `tools/ci/generate-lesson-index.ts` produces
  `src/generated/lessonIndex.ts`, which the panel, the progress store and the MCP course
  resource read; CI fails when a product file keeps a list of lesson ids, when the index
  is stale and when a scenario changes without its hash and version being raised. The
  text marks the times and values it quotes and the generator expands the markup once,
  so no lesson string is replaced when the application runs (LRN-038). Adding a lesson
  needs no change to application code: see Contributing.
- A lesson is graded against the scenario of its package, not the one in the learner's
  folder (LRN-022, LRN-023, LRN-026). The new `lessonCheck` of the Tool API runs the
  program of a workspace against the scenario the lesson package carries, identified by
  its content hash, and returns a grade record: lesson id and version, scenario hash,
  program hash, runtime version and time, which is the same for the same program and
  scenario but for the time. A failed check lists each failed assertion with its instant,
  the values expected and observed, and the address of that sample in the recorded trace.
  The panel no longer grades a run whose recorded assertions are not those of the lesson
  scenario, and shows the failures, the objectives and the hints. A run that failed was
  shown as "evidence is incomplete" in the real application, because a failed run reports
  no scenario count; it is now graded as failed and lists its failed assertions.
- The Learn panel grades with the lesson check (LRN-022). A **Check** button sends the id
  of a lesson to the main process, which runs the saved program of the shown project
  against the scenario of the lesson package in the tool worker (cancellable, one run at a
  time, bound to the folder on screen, recorded in the execution audit as a scenario run)
  and answers a grade record or a fixed reason; the renderer validates the answer again.
  The scenario files of the learner's folder are never read, so an edited scenario cannot
  pass a lesson. The panel records the grade, the hints and the solutions shown and the
  last lesson through typed progress operations, and opens the last lesson again.
- Lesson CI runs for every lesson and both languages (LRN-025): the starter fails the
  reference scenario because an assertion fails, the reference solution passes it, wrong
  programs stay red, other correct programs pass, every time and value the text quotes
  exists in the scenario and every file it cites exists in the starter. The table of
  wrong programs moved from TypeScript to `checks.json` of each package.
- Lesson 5 has the learner edit a Ladder program and lesson 10 has an Edit stage
  (LRN-038). The starter `blinky_starter` is now the Ladder blinker with its two TON
  rungs drawn and the SET and RESET coil rungs missing, and its reference solution is the
  `blinky` Ladder project; the graded scenario is unchanged, so a Structured Text
  solution still passes. Lesson 10 gets the Edit stage the other lessons have.
- Learn progress is one versioned file, `zplc-learn-progress.v2.json`, in the user-data
  directory (LRN-031, LRN-032): passed lessons with their grade record, lessons in
  progress, the last lesson, and the hints and solutions used. The progress file of the
  earlier release (`zplc-learn-mastery.v1.json`) is migrated in memory when the new file
  does not exist and is never written or deleted. The store exports and imports the whole
  document, validates it exactly, merges it with the newest grade first, and keeps
  progress for lessons it does not know. The MCP course resource reads the new file and
  stays read-only (LRN-034). The IPC contract gains `learn-progress:read-progress`,
  `record-grade`, `note-lesson`, `export` and `import`, each with an exact request schema,
  and `workspace-tests:lesson-check`; Export and Import progress in the panel move the
  whole document on the desktop.
- The palettes of LD, FBD and SFC offer only what their transpiler translates, and every
  element they offer is placed in a program and run in the virtual machine by a generated
  test (LNG-007). The Ladder palette offers the edge coils that the transpiler has
  translated since LNG-022 and no longer offers `COMM_CONNECT`, `COMM_PUBLISH`,
  `COMM_SUBSCRIBE` and `COMM_MODBUS`, which no Ladder file can declare. The FBD palette no
  longer offers the functions of the library (`SQRT`, `SIN`, `LEN`...) or the four
  `COMM_*` blocks, which the build refused or could not declare; a block of the library has
  the inputs and outputs it declares (a `BLINK` has `ENABLE`, `T_ON` and `T_OFF`, not `IN`
  and `OUT`), typed as the compiler types them.
- A breakpoint can be set on an IL line, a Ladder rung, an FBD block and an SFC step or
  transition, and the runtime stops there (LNG-004). The debug map relates each instruction
  range to the element of the source that was edited (`element` on a source range and on a
  breakpoint location): the lines of an IL file are the IL lines, those of a diagram stay the
  generated lines and carry the element, a step is entered and a transition fires at the
  statement nested in the test of the chart. The breakpoints of a diagram are kept on the
  elements and worked out again from the debug map of each build, so they follow their
  rung, block or step when the diagram changes. Executed on the native runtime for IL, LD,
  FBD and SFC; not checked on a board.
- A diagnostic of an IL, LD, FBD or SFC file names the element it is about (LNG-003,
  LNG-026): an IL line, a rung and its cell, a block or a wire, a step, the condition of
  a transition, the body of an action. Each element that is wrong is its own diagnostic
  (an IL file reported only its first line, and every other file one joined message),
  the Tool API, the CLI and MCP carry it in an `element` field, and a finding of the
  compiler in the generated Structured Text is put on the element it was generated
  for (on the IL line, for IL). Activating the problem in ZPLC selects the element
  in the editor. The transpilers return the map of the generated lines to elements
  (`sourceMap`) that debugging uses (LNG-004).
- The FBD canvas refuses a wire between pins whose types do not match and says why
  (LNG-013): a `BOOL` output into a numeric input, a `REAL` into a `BOOL` or integer
  input, a number into a `TIME` input, and a second wire into an input. The table of
  rules (`models/pinTypes.ts`) is the one the compiler applies to an assignment, and a
  test compiles every pair of elementary types and fails when the two disagree.
- Opening a Ladder, FBD or SFC file and saving it without a change leaves it byte for byte
  as it was (LNG-014): a commit of an editor that says what the file already said no longer
  rewrites it (the order of the keys does not matter, and the fields of a block, a step or a
  transition that the canvas does not edit are written back as they were), and the one form
  that ZPLC writes (`serializeLDModel`, `serializeFBDModel`,
  `serializeSFCModel`) ends in a newline, as the files of the repository do. The checks made
  when a visual file opens (LNG-011) now also cover the variables of FBD and SFC files, the
  actions, positions and conditions of an SFC chart, and the variable of a Ladder element.
- The VM has 34 new opcodes for 64-bit integers and double precision (CMP-015),
  all in the C core, so every runtime has them at once: `MUL64`, `DIVS64`,
  `DIVU64`, `MODS64`, `MODU64`, `NEG64`, `ABS64`, `SHL64`, `SHR64` and `SAR64`
  for `LINT`, `ULINT` and `LWORD`; `ADDD`, `SUBD`, `MULD`, `DIVD`, `NEGD`,
  `ABSD`, `SQRTD`, `RNDD` and the comparisons `EQD` to `GED` for `LREAL`; and the
  conversions `F2D`, `D2F`, `I2D`, `D2I`, `L2D`, `D2L`, `U2D`, `D2U`, `L2F` and
  `U2F`. A two-word value has its low word deeper on the stack. The double
  operations are computed in integer arithmetic, so a result is the same bit
  pattern on the 64-bit host, on a 32-bit build and on every target, and every
  NaN is `0x7FF8000000000000`. Division and modulo by zero fault like the 32-bit
  ones, `INT64_MIN / -1` is `INT64_MIN`, a shift of 64 or more gives `0` (`-1` for
  a negative `SAR64`) and a conversion to an integer truncates, saturates and
  maps a NaN to `0`; the results are stated in the runtime ISA page. The opcodes
  add about 4 KB of code on a Cortex-M3 at `-Os`.
- `LREAL` and the 64-bit integers work (CMP-015). `LREAL` is declared,
  initialised, computed (`+ - * /`, negation, comparison with IEEE 754 results,
  a NaN is unordered), stored in arrays and structures, passed to and returned
  from functions and retained; `LINT`, `ULINT` and `LWORD` have `*`, `/`, `MOD`
  (unsigned for `ULINT` and `LWORD`), `ABS`, `SHL`, `SHR`, `ROL`, `ROR`, a `FOR`
  counter, a `CASE` selector with 64-bit labels and literals of the whole range.
  A real literal in an `LREAL` expression is the double it writes, an `LREAL`
  assigned to a `REAL` builds with the `IMPLICIT_NARROWING` warning, and 240
  conversion functions exist (16 types, ties to even, saturation). `SQRT`,
  `ABS`, `TRUNC`, `ROUND`, `MAX`, `MIN`, `LIMIT`, `SEL` and `MUX` are exact on
  an `LREAL`; the transcendental functions compute in `REAL` and widen the
  result back, with the accuracy of a `REAL`. Division and `MOD` by zero fault
  as the 32-bit ones do. The conformance cases give the same results on a 64-bit
  and a 32-bit runtime.
- ZPLC watches `LINT`, `ULINT`, `LWORD` and `LREAL` at their own width: a
  64-bit integer shows every digit, an `LWORD` as 16 hexadecimal digits and an
  `LREAL` as a double; they used to show the low 4 bytes as a `DINT`, a `DWORD`
  or a `REAL`.
- **ABI:** the draft counter is now 3. Artifacts built before this draft are
  refused by the loader, the native runtime, the firmware shell and the ZPLC application, with
  both numbers: rebuild programs and reflash boards together.
  `tools/contract/restamp_artifacts.py` rewrites the counter and the CRC of the
  artifacts committed to the repository (examples, fixtures, fuzz findings), and
  `bun run contract:check` fails when one is stale.
- The element of a build diagnostic (LNG-003) crosses the compile channel: the main
  process keeps it on each diagnostic of a failed build when it is an element id (at
  most 256 characters, the forms of `models/sourceElements.ts`) and drops it
  otherwise, the window passes it to the Problems panel, and activating the problem
  selects that element, also when the open file has changed since the build; without
  one, the element is derived from the open file as before.
- Any input that the running program declares can be set from ZPLC in native
  simulation, not only three motor signals (IDE-024). The **Simulation inputs**
  section of the Watch tab lists the variables mapped to the input image (whatever
  their name) and the inputs of the programs, with their address and live value,
  and sets each one: a TRUE/FALSE switch for a BOOL (only its own bit changes) and
  a number box for the other numeric types, with **Force** for the types a force
  carries. The build marks the program inputs that have no direct address in the
  debug map (`zplc:input` tag).
- The security properties of ZPLC are proven by what the running application
  does (IDE-016): an inline script and an inline event handler that a page injects
  are blocked by the production policy, a permission other than serial is
  refused, `window.open`, a `_blank` link and navigation to another origin are
  refused, and a project operation given `..`, an absolute path, or a link that
  leaves the project is refused. The probes run on the development host (journey 29) and, with `ZPLC_PACKAGED_DIST`, on the packaged application. They found that
  a navigation the window refused still revoked its authority (its project folder
  and its IPC) until a reload; only a navigation that can replace the document
  revokes it now.
- ZPLC shows the result of a build, a save, a deploy, a connection change and
  a test run as a notification that opens the panel with its details, and shows a
  long operation with progress and a **Cancel** action (IDE-021). A success goes by
  itself after a few seconds; a failure, a warning and a cancellation stay until
  dismissed. The messages of the Output panel are unchanged.
- Compile, safety check, scenario tests and the candidate review run outside the
  main process and can be cancelled (IDE-012). Each request starts a worker
  process of its own (`electron/toolWorker.ts`, bundled with the Tool API); the
  window keeps answering while it works, **Cancel scenarios** stops a run and the
  native runtime it started, a run that does not answer a cancel is killed, and a
  deadline kills a worker that never finishes. A cancelled run is recorded as
  cancelled in the execution log.
- ZPLC defines every IPC channel once and answers all of them through one
  checked table (IDE-017). `electron/ipcContract.ts` names the channels for the
  main process, the preload and the renderer (the preload is now bundled into one
  script that requires only `electron`, so it keeps no copy; the project archive
  channels of IDE-022 are part of the project-files group there, and
  `projectArchiveProtocol.ts` re-exports them); the main process
  refuses to start when a channel has no handler or a handler has no channel, and
  every call is checked for its sender, its message and the freshness of the
  document before any handler runs. The processes that ZPLC starts for compile,
  test and firmware build (the native runtime, `west build`, the toolchain
  probes) come from a closed list of fixed argument vectors and never take a
  command or an argument from the renderer.
- Build and Test act only on the project that the editor shows (IDE-002). The
  build, safety-check and test-run requests carry the id of the window's folder,
  and the main process refuses a workspace that is not that folder's (a stale
  workspace after another folder was opened, or a `zplc.json` of another
  folder). A crafted message for another project is refused.
- The function blocks and functions that the Structured Text files of a project
  declare are blocks of the FBD and LD palettes (LNG-008): a diagram places one
  with the ports of its declaration, and the generated Structured Text calls it
  with named arguments (an FBD also places functions, with their result as
  `OUT`; an LD rung places function blocks). A block that no file declares is
  still refused, by name. `transpileToST`, `parseFBDModel`, `validateFBDModel`,
  `getDefaultPorts`, `transpileFBDToST`, `transpileLDToST` and `getToolboxItems`
  take the blocks of the project as an optional last argument.
- Methods and inheritance work as IEC 61131-3 defines them (CMP-041).
  `SUPER^.Method()` calls the method of the base of the block that declares the
  code that runs, and `SUPER^();` runs the body of that base block; a block
  calls the methods of its own by their name; `PRIVATE` and `PROTECTED`
  methods are enforced where they are called; `FUNCTION_BLOCK ABSTRACT` and
  `FUNCTION_BLOCK FINAL` are accepted and enforced (an abstract block has no
  instances, a block that is not abstract implements the abstract methods it
  inherits, a final block is not extended). A variable of an interface type
  holds a reference to an instance and calls the method of the instance
  assigned to it: the compiler writes a comparison with every instance of a
  block that implements the interface and the method inlined behind each, and
  a call through a variable that holds no instance ends the scan with a VM
  fault. The code of an interface call is as large as those methods together.
  Nothing in the binary contract changes: there is no indirect call.
- The Structured Text files of a project are one compilation unit (CMP-042): a
  type, a function, a function block, an interface or a `VAR_GLOBAL` declared
  in any file is visible to every program, whether or not a task runs a program
  of that file. A global has one address shared by every program and task and
  is initialised once, by the entry of whichever task runs first; a function is
  built once. A declaration made twice is reported at each place, naming both
  files and lines, and an error is reported in the file it belongs to. Two
  programs may declare variables of the same name. A function block no longer
  sees the variables of the program that calls it, and the arguments of a
  method call are evaluated in the caller's scope (a name that the callee also
  declared used to resolve to the callee's). The debug map has one POU for each
  file that declares a program, a variable or code, so a global is listed once
  and the statements of a function block are ranges of its own file.
- The memory of a program is the WORK memory of the target profile, shared by
  all the programs of the project (CMP-043): the 256-byte bucket of each
  program, and the limit of 14 steps of an SFC chart that came from it, are
  gone. An allocation failure is a build error at the declaration that crosses
  the end of the region and states the bytes required, the bytes available and
  the three largest consumers. The variables of the second and later programs of
  a project move to the addresses that follow the first program's (the debug
  map says where); the initialization flag is the last byte of the profile's
  WORK memory, and a project of several programs initialises everything in one
  routine that the entry of each program calls.
- CI fails when a test reads the text of a product source file or asserts on the
  assembly the compiler emitted (VF-006): a guard (`tools/ci/test-source-guard.ts`)
  lists every test that reads the ZPLC application, Electron, script, firmware or workflow
  source, or matches generated assembly text outside the assembler's own tests,
  and `tools/ci/pinned-source-offenders.json`
  records the known ones with the requirement and the kind of replacement for
  each. The list can only shrink. Six source-text assertions are now behaviour
  tests (the compiler version, the store's state, the Learn lesson catalog, the VM
  error table against the generated contract, the native program limit, and a
  scenario that becomes a named pipe).
- `clang-tidy` runs in CI with a configuration file, `.clang-tidy`, and warnings
  are errors (VF-018): over the core, the POSIX HAL and the host application on
  every push, and over the Zephyr HAL and `firmware/app` in each cross-build job
  and with `tools/firmware-test/run.sh tidy` when a board build exists. Findings fixed:
  an unchecked `signal()` in the host runtime now reports a handler that was not
  installed; the pointer offsets of the loader, the VM and the program store are
  computed in `size_t`; the unchecked results of `snprintf`, `fclose` and `fflush` in the
  HALs are discarded on purpose; a `strcpy` that was bounded by a check before it
  is now a `memcpy` of the same length. `-Werror` now also applies to the ZPLC
  Zephyr library.
- The shell and the cloud clients of the firmware application parse numbers
  strictly (`firmware/app/src/zplc_parse.h`, tested on the host). `zplc config set
modbus_tcp_port 70000` is refused instead of storing 4464, and so is `wifi_security
256` (it stored 0, an open network), `mqtt_port abc` (it stored 0) and `12abc`; a
  value above what the field holds, or above the last enumerator of an enumeration,
  is an error and nothing is stored. The same holds for the breakpoint address of
  `dbg bp add` and `dbg bp remove` (65536 was stored as 0), the offset of `mem dump`,
  the size of `cert begin`, `dbg task` and `adc read`; a hex payload with a character
  that is not a hex digit is refused (it was written as a zero byte); and a JSON
  number of the AWS fleet and Azure DPS responses must be a whole integer, as must the
  status of a DPS topic. The firmware was not built for this change.
- A code sample in the docs whose fence says `runnable` is compiled in CI, and
  executed when it states an expected result (VF-020). The three Structured Text
  and Instruction List samples of the language pages are marked, in English and
  Spanish, and the convention is on the Contributing page.
- `smoke:studio-vertical` passes again to its end: it clicked the close button of a
  tab that was seeded modified and expected it to close at once, which the unsaved
  changes question (IDE-005) had stopped doing. It now answers the question with
  Cancel, checks the tab stays, and closes the tab once nothing is unsaved; its
  Close Project step also asks for Save all and close.
- The project tree supports new folder, rename, move, duplicate and delete folder
  (IDE-004), from the Explorer header, a context menu and F2. Open buffers, tabs
  and breakpoints follow a renamed or moved entry, a task that runs a renamed
  program follows it in `zplc.json`, and a name that the build reads as the same
  as another program is refused. An empty folder is listed.
- A change made outside ZPLC is picked up while a project is open (IDE-004): the
  main process watches the folder behind a typed `project-files:watch` request and
  pushes batches of relative paths on `project-files:changed`. An unmodified file
  reloads, a deleted one closes, and a modified one asks to keep the user's
  version or load the disk's. `zplc.json` is not watched yet.
- Closing the project with modified files offers Save all and close next to
  Discard and Continue editing (IDE-005); it offered only discard or cancel. The
  main process also catches Ctrl+R, Ctrl+Shift+R and Cmd+R before the page and
  the menu: a packaged build swallows them and a development host reloads only
  through the unsaved-work question.
- ZPLC has application preferences that persist per user (IDE-007, IDE-010):
  editor font size (10 to 32 px) and tab size (2, 3, 4, 8), density (compact
  scales the Tailwind spacing of the whole window), language (the Learn lessons
  follow it), autosave (off by default; after 5, 15, 30 or 60 seconds without
  typing, saved without a line in Output per save) and an opt-in update check
  (`update-check:run`, one fixed GitHub releases address, no argument from the
  renderer, answers a version and a link). They sit at the top of Project
  Settings and on the Welcome screen. Only the theme existed before.
- An exception while the toolbar, the editor area or the lower panel draws now
  shows its error and a Retry button in that region only (IDE-011); before,
  only the editor content and the lower-panel content had their own boundary,
  so a failure in the toolbar or in a tab strip replaced the whole window. A
  development-only probe (`DevFaultProbe`, absent from production builds) lets
  journey 20 make each region fail in the real application.
- ZPLC keeps a copy of every modified file in its user-data directory within a
  second of the last keystroke (IDE-006), and offers each one back, with its name
  and the time it was kept, when the project is opened after a crash. A normal exit
  (save, discard, close with discard) leaves nothing. The store is owned by the main
  process behind three typed channels (`recovery:write`, `recovery:list`,
  `recovery:discard`) that name the project by the opaque folder id and a relative
  path; a project keeps at most 64 files and about 64 MB.
- The loader refuses a program whose calls nest deeper than the call stack of
  the VM (`ZPLC_CALL_STACK_MAX`, 32 by default, 16 on the ESP32-S3 profile)
  with `ZPLC_LOADER_ERR_STACK`, instead of accepting it and ending the scan
  with the VM fault `CALL_OVERFLOW`. Programs of the conformance suite nest at
  most two calls deep.
- `STRCMP` places the strings it compares, header and characters, before it
  reads the first character, as `STRCPY` and `STRCAT` do, and ends the scan
  with the VM fault `OUT_OF_BOUNDS` when a string's length reaches past the
  end of its memory region; it used to read the characters one by one across
  the boundary into the next region (input to output image, output image to
  work memory, work to retentive memory). Strings that fit compare as before.
- The memory regions of the VM are their windows of the address space
  (`0x2000` to `0x3FFF` work, `0x4000` to `0x4FFF` retentive), whatever
  `CONFIG_ZPLC_WORK_MEMORY_SIZE` and `CONFIG_ZPLC_RETAIN_MEMORY_SIZE` are. A
  work memory above 8 KB used to take over the addresses of retentive memory
  (a retentive variable was silently not retentive) and a retentive memory
  above 4 KB made the code window readable; the bytes beyond a window are now
  unreachable, and the loader and the VM agree on it.
- The loader's stack-effect verifier now keeps to its work bound: the budget of
  `ZPLC_VERIFY_STEPS_PER_BYTE` units per CODE byte also pays for the bitmap
  scans and the frame lookups, which it did not, so a crafted artifact can no
  longer keep a load (or the boot-time check of a stored program) busy for
  minutes. A walk of a subroutine scans only the span of code it reaches, and a
  frame that calls many subroutines finds them all in one walk. Compiled
  programs are unaffected (they use a few percent of the budget); an artifact
  that needs more work than its bound is refused with `ZPLC_LOADER_ERR_STACK`.
- `bun run typecheck` type-checks every TypeScript program of the repository with
  strict flags, and CI runs it (VF-010): the ZPLC CLI and MCP server, the
  Electron host, the scripts, the tests of every package and the CI, contract
  and fuzz tooling were not checked before. A test fails when a TypeScript file
  or a tsconfig is left out of that list. `noUncheckedIndexedAccess` stays off:
  it would add about 1,000 errors (470 in the ZPLC application, 542 in the compiler) that each
  need a real narrowing.
- ESLint runs the type-aware rules `no-floating-promises` and
  `no-misused-promises` over the ZPLC application, the Electron host, the CLI and the MCP
  server (VF-011), so an unhandled promise fails `bun run lint`. The 42
  findings are fixed: the Electron host now logs and exits when its start-up
  fails, and logs a renderer load that is refused, instead of idling or
  rejecting unobserved; every button and shortcut handler states with `void`
  that the handler reports its own failure.
- The CLI reports a rejected `symbols` command under the operation
  `symbols-list`, as its successful result does, instead of the value `symbols`
  that is not a Tool API operation. The saved-input identity of a host test run
  now covers every source the tasks use and its path; it covered only the
  last source of a project with several.
- The binary contract now carries a draft counter (CMP-052). Every artifact the
  compiler or assembler writes records it in header word 28, and the loader, the
  native runtime, the firmware shell and the ZPLC application refuse a program or a board on
  another draft and show both numbers. Programs must be rebuilt and boards
  reflashed after upgrading from 2.0.0-rc.3.
- The binary contract tables (opcodes, container constants, block layouts) are
  generated from one source, `tools/contract/contract.json`.
- The compiler gives correct results for negative `SINT`/`INT`, unsigned
  comparison and division, `REAL` arithmetic with integer operands, `NOT` on
  `BYTE`/`WORD`, compound and fractional `TIME` literals and `TIME` over 24.8
  days.
- Pause, breakpoint and step on the Zephyr scheduler keep the output image and
  the force table and only drive the physical outputs to their safe state
  (RT-017); a paused or stepped target now shows the image of the scan that ran
  instead of zeros and no forces. Resume and step continue a scan that a
  breakpoint interrupted instead of restarting it, `STOP` returns every task to
  its entry point, and a breakpoint on the first instruction of a task is no
  longer skipped after a resume. Behaviour of `STOP` and of faults is unchanged:
  outputs safe, output image zeroed, forces cleared.
- The compiler stores and reads structure members, function-block members,
  enumerations and array elements at their declared width (a `DINT` member was
  read as one byte), copies whole structures and arrays, passes them to
  functions by value, and accepts structure initialisers `(x := 1)`, array
  initialisers with lists and repeat counts, negative and constant array
  bounds, arrays of structures and of `LINT`, `STRING[n]` and `Type#Value`.
- Every variable holds its declared initial value at the first scan, including
  `VAR_GLOBAL`, function-block members, structure fields and array elements.
  Function locals and `VAR_TEMP` are written again on every call, so a function
  holds no state. `VAR CONSTANT` and `VAR_GLOBAL CONSTANT` hold their value and
  an assignment to a constant is a build error.
- A `VAR_IN_OUT` of a function block is now passed by reference: the member
  holds the address of the caller's variable (4 bytes), and a block called
  without binding it faults. Rebuild programs that declare one.
- A constant array index outside the bounds is a build error and a variable
  index outside them ends the scan with the VM fault `OUT_OF_BOUNDS` (on by
  default; the option `arrayBoundsCheck: false` removes the check). `REF_TO`,
  `REF()` and `^` are type-checked, a `REF_TO` variable is `NULL` (`0xFFFF`)
  until it is assigned, and dereferencing it faults.
- String functions no longer modify their arguments: `LEFT`, `RIGHT`, `MID`,
  `CONCAT`, `INSERT`, `DELETE` and `REPLACE` return a new string, and `INSERT`,
  `DELETE`, `REPLACE`, `MID` and `FIND` now do what their names say. A string
  assignment copies the characters instead of storing the address of the
  literal, and a literal longer than the capacity is a build error. The
  position comes before the count in `MID`, `DELETE` and `REPLACE` (IEC 61131-3
  writes the length first); `WSTRING` supports declaration, initial values,
  assignment and `LEN`.
- The counters `CTU`, `CTD` and `CTUD` keep their edge detector running while
  Reset or Load is TRUE, so a pulse that rises during Reset or Load is no longer
  counted when it is released; in `CTUD`, Reset beats Load and both beat the count
  edges, an up edge and a down edge in one scan cancel, and `CV` stops at 32767
  instead of wrapping to -32768 (CMP-058).
- The compiler reports every independent error of a file, in order and at its own
  line (a duplicate declaration and an unknown member no longer at line 0; an
  unterminated comment where it opens), and accepts the forms it used to reject:
  based literals (`2#`, `8#`, `16#`), digit separators and typed literals, `&`,
  `**`, bit access `w.0`, `/* */` comments and the empty statement, `VAR RETAIN`
  and `VAR NON_RETAIN`, several names in one declaration, `VAR_EXTERNAL`,
  `VAR_TEMP` in a program, `VAR_OUTPUT` in a function, type aliases, several
  types in one `TYPE` block, function-block instances inside function blocks and
  arrays of instances. Library block names are no longer reserved words, and a
  call that passes an argument no `VAR_INPUT` takes is refused (CMP-006,
  CMP-007, CMP-009, CMP-029 to CMP-033, CMP-035, CMP-038). A `RETAIN` variable
  takes its initial value only when the retentive region holds no saved state.
- `RETAIN` memory is now kept across a power cycle on the native runtime and,
  behind `CONFIG_ZPLC_RETAIN_PERSIST`, on the Zephyr firmware (RT-025, RT-026,
  RT-027). The region is stored on `STOP`, on a clean shutdown and periodically,
  in two alternating records that carry a checksum, a layout hash and the
  program identity; it is restored only when the identity and the layout match,
  and otherwise it is initialised and the status says why (`retain` in the
  native `status.get`, `zplc sched status` on the firmware). A rebuilt program
  starts from its declared initial values; `execution.reset` is a cold restart.
  The native runtime stores at most once per `ZPLC_RETAIN_SAVE_INTERVAL_MS`
  (30 s by default); each firmware board has a documented interval and the build
  fails when it would wear the storage flash out inside ten years. The
  Nucleo-H743ZI cannot mount NVS, so it does not persist `RETAIN`, and the WASM
  simulator does not apply the rules yet. No board was measured: see
  `docs/runtime/persistence`.
- The debug map is a function of the sources: two builds of the same project
  give the same bytes (the `generatedAt` timestamp is gone), and
  `compilerVersion` is the version of the compiler package. Each statement
  has the full range of its instructions with its line and column, so any
  program counter inside a statement resolves to that statement; the end of a
  function and the helper routines after the cycle belong to none.
- Names are matched without regard to case, as IEC 61131-3 says: variables,
  functions, members, enumeration values, type names (`byte`) and direct
  addresses (`%ix0.0`). A declaration whose type is not a type is a build
  error that names it and its position; `LTIME`, `LDATE`, `LTOD`, `LDT`,
  `CHAR` and `WCHAR` are rejected the same way (planned for 2.x, decision
  D-04) instead of getting a variable of size 0, and `VAR PERSISTENT` is
  rejected at the word (declare the variables `RETAIN`).
- Every value is checked against the type it goes into. An assignment, an
  initial value, a function argument, the value of a function and an output
  bound with `=>` must convert as IEC 61131-3 allows: integers and bit strings
  convert to each other (a value that does not fit keeps its low bits), an
  integer to `REAL`; a `REAL` to an integer, a `BOOL` to or from a number and
  `TIME` to or from a number are build errors that name both types. A
  condition is a `BOOL`, and a constant that does not fit its type is an
  error, so `small : SINT := 300;` no longer builds. A literal above
  2147483647 goes to a `UDINT` parameter and to `XOR_DWORD`.
- Each function is a scope of its own: two functions may use the same
  parameter and local names, and a program's variables are not visible inside
  a function. Arguments bind by name in any order (positional first); a
  missing, repeated or unknown argument, and a recursive function, are build
  errors. A function may be called as a statement and may be declared after
  the functions that call it. A function block call checks its parameters
  (a name the block does not have is an error) and `Q => y` copies an output.
  The library blocks of the kitchen_sink project called their parameters
  `SETPOINT`, `CYCLE`, `SET`...; the names were ignored and are now fixed to
  the ones the blocks have.
- An integer of a wider type stored in a narrower one (`DINT` to `INT`, `LINT`
  to `DINT`) keeps its low bits as before and the build now reports the
  warning `IMPLICIT_NARROWING` at the value, naming both types; the ZPLC application, the CLI
  (`Warning:`) and the Tool API show it. A mask or a remainder that fits the
  destination does not warn. The bundled `analog_test` project narrowed a
  `DINT` into an `INT`; it now stores `TempDegC MOD 32768`, the same value
  inside the plausible window.
- ZPLC resolves a program counter to the statement that owns it, not only
  the first instruction of the statement, and `release-version.ts` rewrites
  and checks the compiler version that every debug map records.
- `TP` starts a pulse only on a rising edge of `IN` and is not retriggered by a
  level that stays true after the pulse; `TON`, `TOF` and `TP` hold their
  elapsed time at the preset and a `TON` with a preset of 0 follows its input.
- A conversion function `<FROM>_TO_<TO>` exists for every pair of different types
  among `BOOL`, `SINT`, `USINT`, `BYTE`, `INT`, `UINT`, `WORD`, `DINT`, `UDINT`,
  `DWORD`, `REAL` and `TIME` (it was an unknown function for all but four).
  `REAL_TO_INT` and its relatives now round to the nearest integer, an exact
  half to the even one, and saturate at the limits of the destination type
  (they truncated and wrapped); a NaN converts to 0. `REAL_TO_INT(x)` no longer
  yields a 32-bit value: use `REAL_TO_DINT`. `TRUNC` and `ROUND` keep a `REAL`
  of 2^23 or more as it is instead of clamping it to the `DINT` range.
- `FIFO` and `LIFO` called without `SIZE` hold their documented eight items (the
  first call faulted on `MOD` by zero, a `LIFO` was full), a `SIZE` above eight
  is limited to eight instead of writing past the instance, a pop of an empty
  buffer on the first call does nothing, and a call no longer leaves two
  values on the evaluation stack (a call inside a loop was refused by the
  loader).
- `SQRT`, `EXP`, `LN`, `LOG`, `SIN`, `COS`, `TAN`, `ASIN`, `ACOS`, `ATAN` and
  `ATAN2` are computed by REAL routines with argument reduction and a polynomial
  of fixed degree, measured against `Math.*` in the compiler tests (errors from
  1.3e-7 relative to 4e-7 absolute, bounds in the standard-library reference);
  the old series gave `ASIN(0.5)` = 0.5259, `ACOS(0.5)` = 1.0449, `ATAN(1.0)` =
  0.7238, `LN(10.0)` = 2.218, `LOG(1000.0)` = 1.449 and an `ATAN2` wrong in
  three quadrants. Their arguments may be integers. `SIN`, `COS` and `TAN` of
  an angle of 100000 or more are reduced modulo 2 pi with 2 pi held to 36 bits
  and a correction, so they are exact up to 2^40 (2e-6) and finite for every
  finite REAL (an infinity or a NaN gives a NaN; no angle gives a fault or a
  result outside -1 to 1); `LN(0.0)` is minus infinity, and
  `ASIN` or `ACOS` outside -1 to 1 are a NaN. `EXPT` is the operator `**`: it
  no longer underflows the evaluation stack for an exponent of 0 (the artifact
  was refused by the loader) and no longer takes the bits of a REAL exponent as
  a loop count.
- An inlined method that returns a number writes a result slot that is pushed
  once where the method ends: a method that assigned its name twice left two
  values on the evaluation stack (a call in a loop was refused by the loader),
  one that never assigned left none, and an inherited method called as a
  statement was not dropped. A method that never assigns returns 0.
- `NAND` and `NOR` return a `BOOL` of 0 or 1: they returned the bitwise
  complement (254 or 255), so `IF NAND(TRUE, TRUE) THEN` was true.
- `HYSTERESIS`, `RAMP_REAL` and `PID_Compact` compare REAL values as REAL: with
  a negative threshold, a negative error or a negative `OUT_MIN` they compared
  bit patterns as signed integers (a `RAMP_REAL` falling through zero did not
  ramp, a `PID_Compact` output of -10 was limited to `OUT_MIN` -100). An integer
  argument of any of these blocks and of `NORM_X` and `SCALE_X` is converted to
  REAL, and `PID_Compact` called without `DT` no longer faults on its
  derivative term.
- `CTD` and `CTUD` count below 0 and stop at -32768 as IEC 61131-3 defines
  (`CTD` stopped at 0), and the three counters compare `CV` with `PV` and 0 as
  signed values: a negative `PV` made `Q` and `QU` wrong because the 16-bit
  members were loaded without their sign. A `CTD` that was never loaded counts
  from 0 to -1 on its first edge.
- `BLINK` starts its cycle with the ON phase in the scan where `ENABLE` rises
  (it started with the OFF phase) and starts it again after `ENABLE` was
  FALSE; a phase ends at the first call at which its time has elapsed.
- `PWM` takes an integer `DUTY` as a REAL (`DUTY := 1` was a denormal and the
  output never came on), ends its pulse at `PERIOD * DUTY` also when that is not
  a whole number of milliseconds (the comparison truncated 30.5 ms to 30 ms of
  difference), and a `PERIOD` of 0 is off instead of dividing by zero.
- A task with `trigger: "event"` (or `"interrupt"`) fails the build at its
  definition in `zplc.json`, naming the task, its `trigger` field and the
  supported triggers; the build used to produce an artifact that only the
  scheduler refused (RT-015).
- The native simulation runs cyclic tasks of different intervals: each task is
  released on its own interval from a common start, tasks released together
  run by earlier release, then priority, then task id, and share one input
  image per batch, and a scenario steps by the greatest common divisor of the
  intervals. It refused such an artifact before (RT-015, CMP-051). A late
  dispatch runs a task once and skips the releases it missed.
- The native simulation counts deadline misses (RT-014). A task misses its
  deadline when it ends more than its interval after the release of its batch;
  a miss raises a warning and is counted, and `ZPLC_DEADLINE_MISS_LIMIT`
  consecutive misses of one task (1 to 1000000, default 1, which is what the
  Zephyr scheduler does today) latch the fault. `status.get` gains a `deadline`
  object (`warning`, `misses`, `consecutive_misses`, `miss_limit`,
  `last_overrun_us`) and a `fault` object (`reason`, `task_id`), and
  `stats.overruns` and the per-task `overruns` carry the counts; a latched
  fault is also a `runtime.error` event with the code `DEADLINE_MISS`. The
  target scheduler does not report the warning, the last overrun or the reason
  yet. The scheduler page lists what simulation does not match.
- The assembler checks every operand against its field (CMP-049): a value that
  does not fit the 8, 16 or 32 bits of its opcode, a jump to an address outside
  the code or to a label after the last instruction, an entry point or a tag
  field that does not fit, and a relocation past 65535 are errors that name the
  line, where they used to be truncated. `.DB` and `.BYTE` now emit their bytes
  (they used to move the addresses and emit nothing) and `.ORG` fills the gap with
  `NOP` and refuses to move backwards (CMP-060); the directives are described in
  the compiler page. `tools/zplc_asm.py` applies the same rules.
- The code generator cannot emit an instruction that is not in the generated
  opcode table (CMP-048): the type of its output lines is built from the table,
  and every line is checked when it is written, so a line with an unknown
  mnemonic is an internal compiler error that names it and never reaches the
  assembler. The conformance programs are checked line by line.
- The compiler sources are typed and quiet (CMP-061): the 35 `any` casts of the
  code generator, the parser and the symbol table are gone (a method in progress
  is a `MethodInfo`, a named argument is read with `argumentValue`), and the
  comments that thought aloud or recorded a fix by number say what the code does.
  A test lints the sources of the compiler with `no-explicit-any` and a list of
  words that do not belong in a comment.
- The compiler warns about unused variables, unreachable statements and the
  non-IEC spellings it accepts (CMP-008): `UNUSED_VARIABLE`,
  `WRITE_ONLY_VARIABLE`, `UNREACHABLE_STATEMENT` and `NON_IEC_REAL_LITERAL`
  (`1e3`, next to the `0x` form), each with a stable code, a position and its
  file. `compiler.warnings` in `zplc.json` selects them: `none`, `default`
  (everything but the write-only variables) or `all`. A `FUNCTION_BLOCK` member
  that another unit reads as `instance.member`, a variable with a direct address
  and one with a communication tag are never reported. The bundled project
  `kitchen_sink`, which declares FIFO and LIFO blocks it never calls, sets
  `warnings: "none"`.
- Every build option of `zplc.json` has an effect and a test (CMP-059):
  `compiler.strictTypes` makes an implicit narrowing an error; `compiler.debug`
  (default `true`, it used to read `false` and do nothing) decides whether the
  debug map carries statement ranges and line mappings; `build.generateDebugInfo`
  makes the CLI write `<output>.map.json` beside the artifact; and
  `compiler.optimization` has one code generator behind it, so `size` and
  `speed` build the code `none` does and the build warns with `OPTION_IGNORED`.
  The bundled projects that said `size` or `speed` say `none`. A value that is
  not valid for an option is a project error that names the option.
- A project names folders of source files as libraries (CMP-046):
  `"libraries": ["lib/motors"]` in `zplc.json`. Their functions, function
  blocks, types and globals are part of the project; a declaration made twice
  names both files; a folder that is not listed is reported with
  `SOURCE_NOT_COMPILED`. The Tool API lists a library file with its `library`.
- **ABI:** the draft counter is now 4 (CMP-050, CMP-056). A task definition has a
  `call_depth` (the call frames it has active at once, its body included; 0 is
  not declared) in the half of the word that was reserved, and an artifact has a
  `BUILD` segment of 4 bytes, the build identity. The compiler measures the
  evaluation-stack depth and the call depth of every task on the generated code,
  with the stack effects of the opcode table, and records them in the task
  definition where it used to write a fixed 64; the loader proves both, and a
  task that needs more than it declares is refused. A task that needs a stack
  deeper than 127 values (the loader's proof limit) or than the target holds, or
  calls nested deeper than the call stack of the target, fails the build and the
  message names the task, the depth and the limit. The conformance suite checks on
  every artifact that lowering a declared depth by one makes the loader refuse
  it. The identity is the CRC-32 of CODE and TASK, so two builds of a project
  have the same one; the debug map records it as `buildId`, and ZPLC refuses to
  attach a map to a program that has another. Programs built before are refused:
  rebuild programs and reflash boards together. `restamp_artifacts.py` moved the
  committed artifacts, and `fuzz:seed` rebuilt the seed corpus.
- A `STRING` or `WSTRING` no longer converts to a number, a `BOOL` or a time
  (CMP-005): `n := text;`, a text as the argument of a numeric parameter or an
  input of a function block, as the return value of a numeric function or as the
  initial value of a number, a text compared with a number and a text used as a
  condition built and were stored or compared as an address. Each is now a build
  error that names both types. `LEN` and `FIND`, which give an `INT`, still go
  to a number. No bundled project, example or conformance program used it.
- The assembly listing of a build is a tested output of the CLI (CMP-060):
  `zplc-cli compile <workspace|file> --emit asm` prints it, or writes it to
  `--output`, and assembling it gives the bytecode of the artifact.
- A call to `WATCHDOG_RESET()` is reported by the build with the warning
  `WATCHDOG_RESET_NO_EFFECT` at the call (RT-034): it compiles to nothing, no
  opcode feeds the hardware watchdog, and the runtime feeds it itself after each
  completed scan. It is a warning, not an error, so programs that call it still
  build; `compiler.warnings` selects it (the level `default` reports it). The
  bundled `kitchen_sink` fixture keeps its call, which exercises the function,
  and already selects no warnings.
- **Contract change, draft counter 4 -> 5.** A STRING argument of a communication
  block reaches the handler (COM-005). The compiler stored the _address_ of
  the literal into the first four bytes of the member, so the handler of
  `MQTT_PUBLISH` read an empty topic and an empty payload, and every other
  STRING input (`HOST`, `DEVICE_ID`, `TOPIC`, `EVENT_TYPE`, `TEMPLATE_NAME`)
  was empty too. It now writes the capacity the member has room for and copies
  the string into it (`STRCPY`), in the `[len u16][cap u16][data][terminator]`
  layout of the string table, and reading a STRING member (`LEN(Pub.TOPIC)`)
  is the address of the member like any other string. The layout table
  itself put the STRING members of `AZURE_DPS_PROV`, `AZURE_EG_PUB` and
  `AWS_FLEET_PROV` over one another, and `THING_NAME` past the end of its
  block: the second member began 65 bytes after the first and each takes 85.
  The blocks are 179, 264 and 179 bytes now (`ASSIGNED_HUB` and
  `THING_NAME` at 93, `EVENT_TYPE` at 93, `PAYLOAD` of the event at 178), the
  contract generator refuses a member that ends past its block or over the
  next member, and the new status `ZPLC_COMM_UNAVAILABLE` (10) is the answer of
  a block whose service this runtime does not have. The last byte of every
  block that has a layout belongs to the dispatcher, which keeps there the EN
  of the previous call to tell a rising edge from an EN that stays TRUE (one
  trigger, one operation: COM-004); `AZURE_C2D_RECV`, `AZURE_DPS_PROV`,
  `AZURE_EG_PUB`, `AWS_FLEET_PROV` and `SPB_REBIRTH` grow by that byte. Artifacts built before
  this draft are refused and must be rebuilt; a device with the older
  firmware is refused by ZPLC and must be reflashed.
  `tools/contract/string_cross.py` compiles a program that gives every STRING
  input of the twelve blocks its own text and reads each member back with the
  accessors of the handlers.
- **The twelve communication and cloud blocks have one handshake and none of them
  waits inside the scan** (COM-002, COM-003, COM-004, COM-008, COM-018). A Modbus
  block was BUSY for ever: the dispatcher never called the handler again once
  BUSY was set, so the worker's result was never taken, and a falling and rising
  EN gave back the old result without a new request. The cloud blocks repeated
  their operation on every scan while EN stayed TRUE, and `AWS_FLEET_PROV`,
  `AZURE_DPS_PROV` and the Event Grid publish waited for a broker for up to 30
  seconds inside the scan. Now a rising EN is one request; the handler is called
  on every scan while it is in flight; the result (DONE, or ERROR with a status
  code) is held while EN stays TRUE and cleared when it falls; a request in
  flight completes even when EN falls, and a reset lets go of it without
  releasing what the worker still uses. A request goes to a slot
  (`zplc_comm_req.h`) that a worker thread answers: the Modbus client, the MQTT
  client thread and, for the two provisioning services, a worker thread of their
  own (8 KB of RAM on the boards that have a cloud profile). `ASSIGNED_HUB` and
  `THING_NAME` are filled in; `MQTT_SUBSCRIBE` and `AZURE_C2D_RECV` deliver their
  messages in `PAYLOAD` with `VALID` for one scan (they never did);
  `SPB_REBIRTH` publishes the birth certificate again once for each rising
  edge. A request older than its time limit is `ERROR` with `STATUS` 2 and its
  late result is dropped; a message queued when the session goes down is
  failed, not sent on the next session. `STATUS` holds one of the documented
  codes, not a raw errno. The handshake and the time limits of each block are
  in `docs/docs/runtime/communication-function-blocks.md`.
- **A Modbus RTU request to a responsive device succeeds within the configured
  timeout, and the TCP client takes a response whole** (COM-012, COM-006,
  COM-018). The RTU client passed its timeout in milliseconds into the field
  the Zephyr Modbus client reads in microseconds, so the interface waited a
  thousandth of the configured time (0.5 ms for the default 500 ms) and every
  request to a device timed out before the first byte of an answer could arrive.
  The TCP client read the response with one `recv()`, so an answer that came in
  two segments was refused, did not check the transaction, the unit, the length or
  the count it had asked for, took any exception for `-EIO`, and connected
  without a time limit. It now connects without blocking past the configured
  time, sends all of the request, puts the response together from the stream,
  and accepts only the answer to its request: another transaction, another unit,
  a short frame or a count that is not the one asked for is a protocol error
  (`STATUS` 8), an exception response is a protocol error too, and silence is a
  timeout (`STATUS` 2) after the configured time. The frames are built and read
  by `zplc_modbus_tcp.c`, which the server of the product already used, so the
  host tests run the client's requests through the server. `firmware/tests/
modbus_client_tcp` runs the client against a Modbus TCP server written for the
  test on the loopback interface of native_sim. No serial device is used by any
  of it: the RTU path is checked at the interface parameters, and the
  hardware record of an RTU exchange on the Pico is not made.
- **The four Modbus areas are four address spaces, and the server serves the
  whole of WORK and RETAIN** (COM-011, COM-013). A coil, a discrete input, an
  input register and a holding register with the same number were one
  variable: the server found a variable by the number of its tag and did not
  look at the area of the request. The number of a `{modbus:N}` tag now says the
  area in the notation of the Modbus world: 10001 to 19999 are discrete inputs,
  30001 to 39999 input registers, 40001 to 49999 holding registers, and any
  other number is a coil for a BOOL and a holding register for any other type,
  at that address, so a project that wrote no prefix keeps its addresses.
  The IDE writes the number from the area of the communication tag and from the
  `MODBUS_*` helper (the area of a tag was kept in the project and dropped by the
  build); a number that cannot be written is a build error at the line of the
  helper. The Modbus client polls a tag at the address of its area and no
  longer asks the remote device for the number of the tag. A variable at
  `0x3000` to `0x3FFF` of WORK could not be bound at all (the loader and the
  compiler refused the tag because the adapters discarded the high offset);
  every adapter reaches memory through the exchange with its whole 16-bit
  address now, and the guard is gone. `firmware/tests/modbus_areas` loads a
  program with the tags of the four areas, the edges of WORK and RETAIN and
  address 65535 and reads and writes them through the seams both servers end in;
  `firmware/tests/modbus_client_tcp` polls tags against a server on loopback.
- **The Modbus and MQTT blocks run in simulation, against endpoints on the
  loopback interface** (COM-009, COM-006). The native runtime answered every
  communication block `STATUS` 3 and had no peer to talk to. It now links the
  same Modbus and MQTT handlers as a controller (the sources of `firmware/app`,
  over a POSIX shim of the few Zephyr kernel calls they make), on a Modbus TCP
  client whose transaction code is the file the controller compiles too
  (`zplc_modbus_tcp_client.inc`) and on an MQTT 3.1.1 client of the host. It is
  off until the session starts the runtime with `ZPLC_NATIVE_COMM=1` (and
  `ZPLC_NATIVE_MQTT_BROKER=host:port`), so a runtime started the old way
  answers as before. A Modbus RTU request and every cloud block answer
  `STATUS` 10 (not available in this runtime). `zplc_loopback`, built with the
  runtime, starts a Modbus TCP server and an MQTT broker on 127.0.0.1 and ends
  when its input closes. `test_host_comm` runs every block against them on real
  sockets (success, timeout, exception, refusal, reset while busy, a scan that
  never waits for the peer, one request for one rising EN, loss of the MQTT
  session, a message published while it is down that fails at once and is not
  sent on the next one, reconnection and
  the silent loss) and passes under the address, undefined-behaviour and thread
  sanitizers; `packages/zplc-ide/src/conformance/communication.test.ts` runs a
  program on the runtime through the session protocol. **Not done: ZPLC does
  not start the endpoints for a session yet**, and nothing here was run
  against a real device, broker or cloud service.
- Release engineering that a Linux machine can prove (REL-005, REL-006, REL-012,
  REL-013, REL-021, REL-022, REL-025, REL-028, REL-032, REL-036).
  `scripts/release/firmware-images.ts` collects one `west build` of `firmware/app`
  per board (it refuses an image made for another board, version or commit, from a
  dirty tree or with the HIL trace), assembles the boards into one
  `zplc-runtime-<version>.manifest.json` with each image's SHA-256, build identity,
  flash runner and address (read from the build's own `runners.yaml` and `.config`)
  and the evidence level of its board, and stages the manifest and the two learner
  images for the installers (`extraResources` `firmware`). The release workflow
  builds the seven boards (`build-firmware`), assembles them (`assemble-firmware`),
  and checksums, attests and uploads them in a chain of their own; the three desktop
  builds wait for the set but not for its success. The main process lists the
  installation's images through one typed, argument-free channel
  (`firmware-images:list`), the renderer validates the answer again, and the card has
  no operation that writes to a board. `scripts/release/udev-rules.ts` writes the
  udev rule from `tools/hil/usb-ids.json` in the `beforePack` hook and fpm installs it
  in both packages; `linux-package-files.ts` reads it out of the packages that were
  made. The Linux payload reproducibility check is `continue-on-error` and no job
  waits for it. The workflow launches the AppImage in a clean container, mounts the
  DMG, unpacks the ZIP, installs the NSIS setup silently and launches the portable
  executable. **Not done: none of those workflow steps has run** (they need hosted
  macOS and Windows runners and Docker), no release has been made by the pipeline, no
  board has a hardware record, and the udev rule covers only the boards with a
  recorded USB identifier.

## 2.0.0-rc.3 - 2026-09-01

- Closed the remaining source-truth gaps: project schemas reject persisted
  credentials, migration documentation matches explicit Studio Save behavior,
  and release records are checkout-bound.
- Source and local non-HIL gates are closed. Hosted exact-tag/SHA artifact
  generation remains execution evidence until the workflow runs; REL-007
  traceable physical HIL remains the only pending product-qualification gate.

## 2.0.0-rc.2 - 2026-08-31

- Closed the non-HIL release gates: exact-SHA reusable CI checkouts, restricted
  AI/MCP regression coverage, deterministic Lab/Learn evidence, and truthful
  RC2 release records.
- Release publishing now verifies the bundled Windows native runtime alongside
  both distributables and the unpacked application; the aggregate bundle is
  named publishable rather than signed because Linux is not natively signed.
- The remaining qualification gate is traceable physical HIL on the selected
  Pico RP2040 and ESP32-S3 profiles. This RC is not GA, production-qualified,
  or a safety certification.

## 2.0.0-rc.1 - 2026-08-31

- Hardened program loader, persistence, scheduler, and transport trust boundaries.
- Added canonical compiler, project, and Tool API contracts, plus supervised native
  simulation and the redesigned Studio workbench.
- Added restricted AI/MCP, Lab, and Learn foundations, and reproducible packaging
  and release-evidence plumbing.
- **Breaking C API:** `zplc_core_load_raw` and `zplc_mem_load_code` are no
  longer exported. Product artifact-admission routes must use verified
  `zplc_core_load` or `zplc_core_load_tasks`; `zplc_vm_*` remains a low-level
  trusted-embedder API, and its embedder owns verification before supplying or
  modifying code.

This RC is not GA and does not establish HIL, board qualification, or safety
certification. Hosted workflow evidence and human sign-off remain required.
