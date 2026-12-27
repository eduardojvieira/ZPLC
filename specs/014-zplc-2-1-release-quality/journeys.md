# Spec 014: the five journeys (JRN-001)

**Date**: 2026-11-25  
**Requirement**: JRN-001, with the counting rule of JRN-003  
**Source of truth**: the documentation site as it is today (`docs/docs/**`, English). The product text was read only to mark a step WRONG.

## How to read this file

Each journey runs from a clean install to an outcome a person can see. Each step has the action, what the person sees, and where the documentation gives it.

| Mark    | Meaning                                                                                                          |
| ------- | ---------------------------------------------------------------------------------------------------------------- |
| ok      | A page and section give the step.                                                                                |
| GAP     | The documentation does not give the step, or gives it only in part. The cell says what is missing.               |
| WRONG   | The documentation gives the step, and it differs from the product text or from another page. The cell says how.  |
| PERSON  | A physical operation (rule 8 of `AGENTS.md`): a person does it, never an agent. It carries one of the marks too. |

A gap stays a gap. This file gives no instruction of its own. Paths are relative to `docs/docs/`.

## Summary

| Journey          | Steps | ok  | GAP | WRONG | Time target                                                                                   |
| ---------------- | ----: | --: | --: | ----: | --------------------------------------------------------------------------------------------- |
| 1 Learner        |    17 |  17 |   0 |     0 | about 2 hours 15 minutes, about 35 with **Unlock all lessons** (`learn/index.md#from-the-install-to-the-first-plant-lesson`) |
| 2 Maker          |    14 |  14 |   0 |     0 | about 45 minutes (`getting-started/index.md#going-on-to-hardware`)                            |
| 3 Teacher        |    11 |  11 |   0 |     0 | about 45 minutes (`learn/educators.md#from-a-clean-install-to-a-class`)                       |
| 4 Assistant      |    15 |  15 |   0 |     0 | about 30 minutes (`ide/ai-privacy.md`)                                                        |
| 5 Agent over MCP |    17 |  17 |   0 |     0 | about 30 minutes (`guides/ai-and-mcp.md`)                                                     |

The counts are the marks of the step tables, walked again on 2026-12-06; step 13 of journey 2 was marked again on 2026-12-22. Every journey has its time target and its count of steps in the docs, en and es. No step is GAP or WRONG. The corrected stumbles are recorded under "Stumbles recorded (JRN-004)".

## Install steps shared by all five

Each journey starts from a clean install and repeats these three steps as its steps 1 to 3.

| Step | What the person does and sees                                                                                | Documented in                            | Mark |
| ---- | ------------------------------------------------------------------------------------------------------------ | ---------------------------------------- | ---- |
| I1   | Downloads the installer of their system from GitHub Releases.                                                | `getting-started/install.md#download`    | ok   |
| I2   | Checks the file against `SHA256SUMS`.                                                                        | `getting-started/install.md#verify-the-download` | ok |
| I3   | Opens it, passes the warning of the system, and sees the Welcome screen with **Open project**, **New project**, **Learn** and **Examples**. | `getting-started/install.md#first-launch`, `tutorials/blink-without-hardware.md#1-start-zplc` | ok |

The install takes about 5 minutes (`getting-started/install.md`), and every journey target that counts the install uses that number. The docs call the product "the ZPLC application"; none calls it Studio (a naming gap, not counted).

## JRN-001, journey 1: Learner

Outcome: the first lesson shows as passed, and later the first plant lesson passes while the plant moves under the learner's program.

| #  | What the person does and sees | Documented in | Mark | Note |
| -- | ----------------------------- | ------------- | ---- | ---- |
| 1  | Downloads the installer (I1). | `getting-started/install.md#download` | ok | Outside the application: not in the automated form. |
| 2  | Checks the download (I2). | `getting-started/install.md#verify-the-download` | ok | Outside the application: not in the automated form. |
| 3  | Opens ZPLC and sees the Welcome screen (I3). | `getting-started/install.md#first-launch` | ok | |
| 4  | Chooses **Learn** on the Welcome screen. The Learn home opens with no project and no network, and lists the modules. | `learn/index.md#take-the-course` | ok | |
| 5  | Chooses **Start the course**. The reading page of the first lesson opens; **Practice** makes and opens its workspace, with the lesson beside the editor and no folder to choose. | `learn/index.md#take-the-course` | ok | Fixed 2026-12-06: the page now gives the reading page and **Practice**. The product string `learn.workspaceClosed` ("You choose a folder only the first time") is not shown on this way; see "For the owner" in the report of the walk. |
| 6  | Reads the first lesson, "Your first blink in simulation": change `HalfPeriod` from `T#2000ms` to `T#500ms` and see `Lamp` change. | `learn/index.md#your-first-blink-without-hardware` | ok | Fixed 2026-12-06: the page gives the value to change and what each stage of the guide asks. The generated lesson page still lists only the objectives. |
| 7  | Chooses **Build**, then **Compile**, and waits until **Output** reports the build. | `learn/index.md#your-first-blink-without-hardware` | ok | Fixed 2026-12-06: the page says to wait for **Output**. A **Run** pressed while the build still runs used to stop with "The project could not be opened"; it now waits for that build (JRN-004 record below). |
| 8  | Presses **Run** (F5). A simulation has no **Connect**; **Run** builds what is out of date. | `learn/index.md#your-first-blink-without-hardware`, `ide/run-and-watch.md#simulation-and-hardware` | ok | Fixed 2026-12-06: the page no longer names **Connect** or a disabled **Run**. |
| 9  | Opens the **Watch** tab. The **Live I/O** faceplate lists the outputs, and the lamp of the lesson turns on and off. | `learn/index.md#your-first-blink-without-hardware`, `learn/faceplate.md` | ok | |
| 10 | Edits, saves and presses **Check**. The list of failed assertions is empty and the lesson is complete. | `learn/index.md#take-the-course` | ok | The Learn home shows the lesson as passed. |
| 11 | Passes the lessons before the first plant lesson. | `learn/index.md#the-plant-paths`, `learn/course-outline.md` | ok | Fixed 2026-12-06: the page names the seven lessons of the chain, 110 minutes, and **Unlock all lessons**. The automated form takes **Unlock all lessons**. |
| 12 | Picks a plant path, "Structured Text on simulated plants" or "Ladder diagram on simulated plants". | `learn/index.md#the-plant-paths` | ok | Fixed 2026-12-06: the page says the paths are under **Learning paths** on the Learn home, with **Continue the path**. |
| 13 | Starts the first plant lesson, "Move a box to a sensor". Its workspace opens. | `learn/index.md#the-plant-paths`, `learn/lessons/plant-belt-to-sensor.md` | ok | |
| 14 | Sees the plant beside the program: a belt, an emitter, a sensor and a push button. | `learn/index.md#the-plant-paths`, `plant/scenes/belt-to-sensor.md#parts` | ok | Fixed 2026-12-06: the page says the **Plant** document opens by itself beside the program, with the 3D view. |
| 15 | Writes the program that starts the belt from the button and stops it at the sensor. | `learn/lessons/plant-belt-to-sensor.md#objectives` | ok | The signals the program uses are in `plant/scenes/belt-to-sensor.md#signals`. |
| 16 | Presses **Run** (F5). A box rides the belt and the belt stops at the far sensor. The plant and the program advance together. | `plant/live-plants.md`, `plant/index.md`, `plant/clock.md` | ok | Fixed 2026-12-06: **Run** used to stop with "The native runtime cannot do this in its current state (INVALID_STATE)" while the first lesson's program still ran; a project change now stops its own simulation first (JRN-004 record below). |
| 17 | Presses **Check**. The scenario of the scene passes and the lesson is passed. | `plant/scenes/belt-to-sensor.md#what-the-scenario-checks`, `learn/index.md#take-the-course` | ok | |

- **Steps**: 17
- **Gaps**: 0. **Wrong**: 0.
- **Time target**: about 2 hours 15 minutes, 17 steps (`learn/index.md#from-the-install-to-the-first-plant-lesson`): about 5 minutes for the install, 10 for the first lesson, 100 for the six lessons of the chain and 20 for the plant lesson, by the times of `learn/course-outline.md`; about 35 minutes with **Unlock all lessons**. The automated form on the packaged app takes about 20 seconds with **Unlock all lessons**, the floor.
- **Source**: walked on 2026-12-06 against `docs/docs/**` and its Spanish twin, and the packaged Linux app built from 3a59d6cfd (`electron-builder --linux dir`). Automated form: `packages/zplc-ide/scripts/journeys014/jrn001Learner.ts`, in English and Spanish.

## JRN-001, journey 2: Maker

Outcome: a program runs on a supported board and the simulated plant moves under it. Rule 8: building the firmware, flashing, deploying, running and feeding the board from the plant are the person's steps.

| #  | What the person does and sees                                                                                                           | Documented in                                   | Mark  | Note                                                                                                                                                                  |
| -- | --------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------- | ----- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1  | Downloads the installer (I1).                                                                                                           | `getting-started/install.md#download`           | ok    |                                                                                                                                                                       |
| 2  | Checks the download (I2).                                                                                                               | `getting-started/install.md#verify-the-download` | ok   |                                                                                                                                                                       |
| 3  | Opens ZPLC (I3). On Linux, gets access to the serial port.                                                                              | `getting-started/install.md#linux-serial-port-access` | ok |                                                                                                                                                                    |
| 4  | Finishes "Blink without hardware" first: builds and runs a program in the simulator.                                                    | `tutorials/first-board.md`, `tutorials/blink-without-hardware.md` | ok |                                                                                                                                                              |
| 5  | Chooses a supported board. The docs list seven boards at the `cross-build` level and describe two (Raspberry Pi Pico, ESP32-S3-DevKitC-1) step by step. | `getting-started/index.md#what-zplc-is`, `tutorials/first-board.md#what-you-need`, `reference/capabilities-evidence.md` | ok | No board has a recorded run. The docs say so.                                                                                      |
| 6  | Gets the firmware image: **Project settings**, **Target**, the board; ZPLC shows the file, its SHA-256 and the flashing steps. PERSON for the build from source. | `tutorials/first-board.md#1-get-the-firmware`, `guides/build-firmware.md` | ok | Fixed 2026-12-06: the page said "The pipeline has not made a release yet"; it now says every release since 2.0.0 carries the images (the 2.0.0 notes, "Boards and releases", and CHANGELOG 2.0.0) and that none has been flashed and run on a board yet. |
| 7  | Flashes the board. PERSON.                                                                                                              | `tutorials/first-board.md#2-flash-it-a-person-does-this`, `guides/flash-firmware.md` | ok | The page says no flash is recorded on a board.                                                                                                                |
| 8  | Presses **Connect**, chooses the port, **Use this port**. ZPLC reads the board, profile and ABI.                                        | `tutorials/first-board.md#3-connect-zplc`       | ok    | The page shows no picture of a board that answers.                                                                                                                    |
| 9  | Opens a plant scene and its starter program, and builds it for the board.                                                               | `plant/io-mode.md#what-to-connect`              | ok    | Fixed 2026-12-06: the page now says how a scene feeds a board outside a lesson (a project with `scene.json` and `plant-map.json`, **Target**, build, **Deploy**) and that no scene is qualified for a board yet. |
| 10 | Presses **Deploy**, reads the SHA-256, size, tasks and board, and confirms. The runtime stays stopped. PERSON.                          | `tutorials/first-board.md#4-deploy-and-run-a-person-does-this`, `ide/deployment.md` | ok |                                                                                                                                                                  |
| 11 | Runs **Feed the board from the plant** and confirms the text about the outputs. PERSON.                                                 | `plant/io-mode.md#who-starts-it`                | ok    | The page now gives the command, where it is, when it is enabled and the confirmation text, word for word as the product (`plant.ioMode.dialog.description`). |
| 12 | Presses **Run** (F5) on the board. PERSON.                                                                                              | `tutorials/first-board.md#4-deploy-and-run-a-person-does-this` | ok |                                                                                                                                                              |
| 13 | Sees the plant move under the program on the board, and the latency (**Plant response time**, in the details of the status bar). | `plant/io-mode.md#what-you-can-see-while-it-runs`, `plant/io-mode.md#who-starts-it` | ok | Fixed 2026-12-22: the page now has a table of what a person can see and where. It says that the late and rejected counts of the board are not shown in 2.1, and what each one means. Showing them is left to 2.2 (owner, 2026-12-06; `spec.md`, the list "For 2.2"). |
| 14 | Optionally turns mirroring on, so the pins follow the outputs. PERSON.                                                                  | `plant/io-mode.md#what-the-outputs-of-the-board-do` | ok | Fixed 2026-12-06: the page names the checkbox **Mirror the outputs on the board** and **Stop feeding the board** (es: **Replicar las salidas en la placa**, **Dejar de alimentar la placa**). |

- **Steps**: 14
- **Gaps**: 0. **Wrong**: 0.
- **Time target**: about 45 minutes, in `getting-started/index.md#going-on-to-hardware` with the count of steps (en and es). Derived from the docs: the Blink tutorial's "about ten minutes", plus 5 for the install, about 20 to flash, connect, build and deploy, and 10 to feed and run; a source build of the firmware is not counted (the docs give its 6.6 GB, no time). A proposal: no automated or bench run measures it yet (JRN-006).
- **Source**: marked 2026-12-06 from the documentation only (a bench journey); the product text was read in `packages/zplc-ide/src` at `3a59d6cfd`. No board was touched.

## JRN-001, journey 3: Teacher

Outcome: a class has a chosen path, the solutions are hidden, and a learner's progress moves from one computer to another.

| #  | What the person does and sees                                                                                                              | Documented in                                   | Mark  | Note                                                                                                                                                                  |
| -- | ------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------- | ----- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1  | Downloads the installer (I1).                                                                                                              | `getting-started/install.md#download`           | ok    | Outside the automated form: the run starts at the installed app.                                                                                                     |
| 2  | Checks the download (I2).                                                                                                                  | `getting-started/install.md#verify-the-download` | ok   | Outside the automated form, as step 1.                                                                                                                                |
| 3  | Opens ZPLC (I3), then **Learn**. The Learn home shows modules, levels and time.                                                            | `learn/index.md#take-the-course`, `learn/educators.md#from-a-clean-install-to-a-class` | ok |                                                                                                                                                  |
| 4  | Reads what the course holds: 113 lessons, three levels, four paths (Ladder and Structured Text from zero, and one of each on simulated plants). | `learn/index.md#what-the-course-is`, `learn/course-outline.md` | ok | The home counts "0 of 113 lessons passed" and lists the four paths of the page.                                                                                 |
| 5  | Prints the course outline to hand out: the Course outline page of the documentation, from a browser.                                       | `learn/educators.md#print-the-course-outline`   | ok    | Fixed 2026-12-06: the page sent everyone to `bun tools/ci/learn-educator.ts outline`, which needs a checkout. It now gives the docs page for the installed app, and the command for a teacher who gets it. |
| 6  | Chooses a path for the class: opens it on the Learn home, sees its lessons, and tells the class to choose **Continue the path:**.           | `learn/educators.md#choose-a-path-for-the-class` | ok   | Fixed 2026-12-06: no page said how a class takes a path. ZPLC sets no path for a class (no roster): the docs say so. See "For the owner".                             |
| 7  | Turns on **Classroom: hide reference solutions**. The lesson panel offers no solution and says the classroom setting hides it.             | `learn/educators.md#hide-the-reference-solutions` | ok  | The setting belongs to each computer.                                                                                                                                 |
| 8  | The learner works and chooses **Export progress** on the Learn home, and gives the file to the teacher.                                    | `learn/educators.md#move-a-students-progress-to-another-computer` | ok | The file is `zplc-learn-progress.v2.json`; the home says "Progress exported."                                                                         |
| 9  | The teacher checks the file: `bun tools/ci/learn-educator.ts verify student-progress.json`. A line per lesson, then `ok: no grade record disagrees with the lesson hashes` or `failed: see the lines above`. | `learn/educators.md#get-the-two-commands`, `learn/educators.md#check-a-students-progress-file` | ok | Fixed 2026-12-06: the page now says how to run it with the installed app (Bun and the release's source code, nothing else installed; tried on a `git archive`), and quotes the last line as printed. |
| 10 | Moves the progress to another computer: the file is chosen with **Import progress** on the Learn home of that computer.                    | `learn/educators.md#move-a-students-progress-to-another-computer`, `ide/features.md#learn` | ok | Fixed 2026-12-06: the steps, "Progress imported and merged." and the six messages of a refused file are on the page.                                |
| 11 | Sees the lessons of the learner as passed on the second computer.                                                                          | `learn/educators.md#move-a-students-progress-to-another-computer` | ok | Fixed 2026-12-06: the page says the import merges (a pass on either computer stays, the progress there is kept) and the lessons show as **Passed**.       |

- **Steps**: 11
- **Gaps**: 0. **Wrong**: 0.
- **Time target**: 11 steps, about 45 minutes (`learn/educators.md#from-a-clean-install-to-a-class`, en and es): install 5, course, outline and path 15, classroom 1, the student's first lesson (its estimate, 10) and the export, the two commands and the check 10, the move 4. The automated run on the packaged app is the floor (under 10 s of machine time).
- **Automated form** (JRN-005): `packages/zplc-ide/scripts/journeys014/jrn003Teacher.ts`, steps 3 to 11, `ZPLC_JOURNEY_LOCALE=en|es`. The native Save and Open dialogs of steps 8 and 10 are answered by the runner (the CDP download folder and file-chooser interception); the app has no hook for them.
- **For the owner**: a path cannot be set or locked for a class (step 6), and verifying a progress file needs Bun and the source code (step 9): both are documented as they are; closing either needs a new surface.
- **Source**: walked on 2026-12-06 against `docs/docs/**` and `docs/i18n/es/**` and the Linux packaged app built from 3a59d6cfd (`electron-builder --linux dir`), en and es.

## JRN-001, journey 4: Assistant

Outcome: the assistant explains an error, a reviewed change in Structured Text and one in a graphical language are accepted and run, and a failed plant scenario is explained from the plant facts.

| #  | What the person does and sees                                                                                                              | Documented in                                   | Mark  | Note |
| -- | ------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------- | ----- | ---- |
| 1  | Downloads the installer (I1). | `getting-started/install.md#download` | ok | |
| 2  | Checks the download (I2). | `getting-started/install.md#verify-the-download` | ok | |
| 3  | Opens ZPLC (I3) and opens a project (for example the Blinky example). | `getting-started/index.md#run-your-first-program` | ok | |
| 4  | Selects a provider and opts in. | `ide/ai-privacy.md#set-up-the-provider` | ok | Fixed 2026-12-06: the section **Assistant** of **Preferences**, **Enabled**, **Endpoint** (any provider that serves `/v1/chat/completions`), **Model**, **Save configuration**, "Configuration saved.", **Test connection**, then **Show the Assistant**. Walked on the packaged app. |
| 5  | Enters a key. The key is stored through the operating system safe storage. | `ide/ai-privacy.md#set-up-the-provider` | ok | Fixed 2026-12-06: **API key**, **Store key**, "Key stored.", **Clear key**, and the Linux keyring rule. Walked with a dummy key in an isolated profile under xvfb, which has no keyring: "Key was not stored: AI_VAULT_UNAVAILABLE." and no key file, as the page now says. A stored key was not seen on Linux (no desktop keyring in xvfb). |
| 6  | The **Assistant** appears in the secondary sidebar. | `ide/features.md#layout-navigator-and-configuration-editors` | ok | |
| 7  | Reads the context preview and removes what must not be sent. | `ide/ai-privacy.md#quick-path` | ok | Fixed 2026-12-06: the page now names **Context preview** and its lines, **Remove the attached context**, and how to send no program; the old "Remove anything you do not want sent" promised a control the preview does not have. |
| 8  | Breaks the program, builds, and asks the assistant to explain the error in **Problems**. | `ide/ai-privacy.md#open-the-assistant-from-where-the-question-arises` | ok | **Explain with Assistant** on a row of Problems opens Debug with the diagnostic; the modes and their tooltips are documented. Not driven by the automated form; the text matches the catalogue. |
| 9  | Asks for a change in Structured Text (Edit mode). Reviews one difference per file, with the compile and scenario result of the isolated run. | `ide/ai-privacy.md#a-change-set-of-up-to-four-files` | ok | |
| 10 | Presses **Save reviewed change**. The file is written, and the person can see it in the editor. | `ide/ai-privacy.md#nothing-is-written-before-you-save` | ok | The Spanish page said **Guardar cambio revisado**; the product says **Guardar el cambio revisado**. Fixed in the es page (4 places). |
| 11 | Asks for a change in a graphical language (Ladder, FBD or SFC). The assistant edits through typed operations, the file is checked and rewritten in the editors' own form. | `ide/ai-privacy.md#a-change-set-of-up-to-four-files` | ok | Fixed 2026-12-06: a diagram's difference is shown as the difference of its JSON text in the stable form; the diagram is seen drawn after the save. |
| 12 | Saves it, builds and presses **Run** (F5) in simulation. | `tutorials/blink-without-hardware.md#5-run-it-in-the-simulator` | ok | |
| 13 | Runs a plant scenario that fails and reads the failed assertion with the time, expected and observed values. | `ide/tests.md#the-test-results-tab`, `guides/scenario-tests.md#3-run-it` | ok | The Test results tab and its failed expectation are documented now. |
| 14 | Asks the assistant to explain the failure from the plant facts (for example `fact:count:EyeFar`). | `ide/ai-privacy.md#open-the-assistant-from-where-the-question-arises`, `ide/ai-privacy.md#every-field-of-a-request` | ok | **Explain this failure**, and the `failedScenarios` and `facts` fields. |
| 15 | Sees an explanation that names the plant fact and the scan of the failure. | `ide/ai-privacy.md#open-the-assistant-from-where-the-question-arises` | ok | Fixed 2026-12-06: **Explain a failed plant scenario** says what the request carries (the failed expectation with its time, the facts) and gives an answer that names `fact:count:EyeFar` and the 8000 ms of the failure, marked as provider prose, not evidence. The docs name the time of the failure, not a scan number. |

- **Steps**: 15 (15 ok)
- **Gaps**: 0. **Wrong**: 0.
- **Time target**: about 30 minutes, in `ide/ai-privacy.md` with the count of steps (en and es). Derived: the docs give no time of their own for these parts, so the agent proposes 5 for the install, 3 for the setup and about 20 for the assistant's work with the person's reading and review. The floor: the automated form ran in 6.8 s on the packaged app.
- **Source**: walked 2026-12-06 against the docs and the Linux packaged app built from `3a59d6cfd` (`electron-builder --linux dir`), with `scripts/journeys014/jrn005Assistant.ts` on the scripted loopback model (PASS, 6.8 s) and a scratch walk for steps 4, 5 and 7. No real provider or key.

## JRN-001, journey 5: Agent over MCP

Outcome: an agent in Claude Code (or another) reads a project folder, the plant and the goal, writes a textual and a graphical program, builds, runs the scenario, finds the cause of a failure in simulation and reaches a pass, and the person sees the program appear in the application and runs it there. Rule 8: the agent flashes, deploys, forces, runs or stops nothing on a device and does nothing on a serial port, plant I/O mode or a session a person runs.

| #  | What the person does and sees                                                                                                              | Documented in                                   | Mark  | Note |
| -- | ------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------- | ----- | ---- |
| 1  | Downloads the installer (I1). | `getting-started/install.md#download` | ok | |
| 2  | Checks the download (I2). | `getting-started/install.md#verify-the-download` | ok | |
| 3  | Opens ZPLC (I3) and opens or makes the project folder. | `getting-started/index.md#run-your-first-program` | ok | |
| 4  | Gets `zplc-mcp` (a release executable that needs no Node.js or Bun) and checks it. | `guides/ai-and-mcp.md#one-action-in-the-app`, `getting-started/install.md#files-of-a-release` | ok | The installer now carries `zplc-mcp` (`resources/zplc-mcp/zplc-mcp` in the packaged app); the separate asset stays for a machine without ZPLC. |
| 5  | Connects the agent from the application. | `guides/ai-and-mcp.md#one-action-in-the-app` | ok | **Preferences**, **Connect an AI agent (MCP)**, or the palette command of the same name. Walked on the packaged app: the panel shows `.mcp.json` with the installer's `zplc-mcp`, `--workspace` and `--user-data`, and **Write config**, **Copy command**, **Run self-check**. |
| 6  | Connects the agent with the documented command: `zplc-mcp --workspace <absolute folder>`, and the client entry `mcpServers` with `command` and `args`. | `guides/ai-and-mcp.md#2-connect-an-assistant`, `guides/ai-and-mcp.md#one-action-in-the-app` | ok | **Copy command** gives `claude mcp add zplc -- ...` for Claude Code. No client product was run (JRN-007). |
| 7  | The client and the server agree on a protocol revision. | `guides/ai-and-mcp.md#the-protocol-revision` | ok | Both eras are served; the automated form speaks both. |
| 8  | The agent reads the project: `project_inspect`, `zplc://project/programs`, `zplc://project/source/{name}`, `zplc://project/io-map`. | `guides/ai-and-mcp.md#3-ask-for-evidence`, `reference/mcp.md` | ok | |
| 9  | The agent reads the plant and the goal of the scene. | `guides/ai-and-mcp.md#3-ask-for-evidence`, `reference/mcp.md` | ok | `plant_inspect`, `zplc://project/scene`, `zplc://project/plant-map`, `scenarios_list`, `zplc://lesson/current`. |
| 10 | The agent writes a program in Structured Text through MCP. | `guides/ai-and-mcp.md#3-ask-for-evidence` (Writing project files) | ok | `workspace_check_write`, `workspace_write`. |
| 11 | The agent writes a program in a graphical language through MCP. | `guides/ai-and-mcp.md#3-ask-for-evidence`, `reference/format-ld.md` | ok | `zplc://formats/{ld,fbd,sfc}` and the format pages. |
| 12 | The agent builds: `compiler_check`, `compiler_compile`. It reads the diagnostics. | `guides/ai-and-mcp.md#3-ask-for-evidence` | ok | |
| 13 | The agent runs the scenario: `tests_run`, `scenario_run`. It reads a result per scenario with the digest of its trace. | `guides/ai-and-mcp.md#3-ask-for-evidence`, `reference/mcp.md` | ok | Fixed 2026-12-06: the installer's `zplc-mcp` now finds the `zplc_runtime` installed beside it (`src/cli/installedRuntime.ts`). On the rebuilt packaged app **Run self-check** says "Ready: the server serves 26 tools for this project.", and the packaged journey 5 runs `scenario_run` on the installed server with `ZPLC_NATIVE_SIM_BIN` unset. |
| 14 | The agent finds the cause of a failure in simulation: `debug_session_start`, `debug_breakpoints`, `debug_step`, `debug_inspect`, `trace_get`. | `guides/ai-and-mcp.md#3-ask-for-evidence` (Debugging in the private simulation), `reference/mcp.md#tools` | ok | The docs give the private debugging session; on the installer it runs on the same lookup as step 13 (`nativeScenarioLifecycle`). |
| 15 | The agent reaches a pass: `tests_run` reports every scenario passed. The result is a simulation result. | `guides/ai-and-mcp.md#3-ask-for-evidence` | ok | The cause of step 13 is fixed. |
| 16 | The person sees the program appear in the application: a file changed outside ZPLC with no unsaved changes reloads by itself. | `ide/projects.md#files-and-folders-in-the-project-tree`, `guides/ai-and-mcp.md#4-review-what-the-assistant-proposes` | ok | The notice "Updated outside ZPLC: BeltToSensor.st", seen by the automated form. |
| 17 | The person runs it there with **Run** (F5) in simulation and sees the plant move. | `guides/ai-and-mcp.md#4-review-what-the-assistant-proposes`, `plant/live-plants.md` | ok | Fixed 2026-12-06: **See it in ZPLC** joins the agent's program, `plant-map.json` and **Run** (F5). |

- **Steps**: 17 (17 ok)
- **Gaps**: 0. **Wrong**: 0 (steps 13 to 15 were WRONG on 2026-12-06 until the installer's `zplc-mcp` found its `zplc_runtime`).
- **Time target**: about 30 minutes, in `guides/ai-and-mcp.md` with the count of steps (en and es). Derived: the docs give no time of their own, so the agent proposes 5 for the install, 5 to connect the agent, about 15 for the agent's work and 5 to review and run. The floor: the automated form ran in 7.0 s on the packaged app.
- **Source**: walked 2026-12-06 against the docs and the Linux packaged app built from `3a59d6cfd` (`electron-builder --linux dir`), with `scripts/journeys014/jrn005Mcp.ts` (PASS, 7.0 s; its client starts the source entry of the server) and, for steps 5 and 13 to 15, the panel of the app and the installer's `zplc-mcp` driven over standard input and output in an isolated HOME.

## Stumbles recorded (JRN-004)

`JRN-004` counts a stumble when a journey shows a message with no next step, a wait with no sign of
progress, a word the glossary does not hold, a control that does nothing, a result the person cannot place, or a
step that works only on a second try. Each one that the journeys showed and that was corrected is recorded here with
the correction and its evidence; the source walk was the packaged Linux application built from `3a59d6cfd`, walked
on 2026-12-06.

| Journey | What the person met | Criterion | Correction and evidence |
| ------- | ------------------- | --------- | ----------------------- |
| 52, the recorded run (journey 1's plant lesson) | The starter's check fails by design, so the notice **A test failed a check** stood over the plant document's **Replay** button. Pressing **Replay** did nothing until the notice was dismissed. | A control that does nothing; a step that works only on a second try. | The automated journey closes the notice first (`fd160224b`, merge `7c967935f`). The product moved the notification stack clear of the open side panel (`5474e5299`, UXV F-067, test `shellOverlays.browser.test.ts`, "an error notice covers no control of the … sidebar") and then into the status rail, where notices cover no control (`9fb5f9ec2`, ST-09; `NotificationsList.test.tsx`, "the place of the notices (ST-09)"). The known limit for notices over controls was removed with `f3b249a0d`. Evidence: host. |
| 4, the Assistant modes | In Spanish, the notice of the failed test covered the Assistant's mode buttons (**Preguntar**, **Planificar**, **Editar**): a person closed the notice before choosing a mode. | A control that does nothing; a step that works only on a second try. | The journey closes the notice before the mode (`673233a3b`). The product gave the same two corrections as journey 52 (`5474e5299`, `9fb5f9ec2`); `jrn005Assistant.ts` still records a notice that covers a mode if one appears. Evidence: host (`shellOverlays.browser.test.ts`, `NotificationsList.test.tsx`). |
| 1, step 16 | With the program of the first lesson still running, **Run** in the first plant lesson stopped with "The native runtime cannot do this in its current state (INVALID_STATE)". It ran only after **Stop** in the first lesson. | A message with no next step; a step that works only on a second try. | A project change stops only its own simulation, never a board, and Run and Compile share one build (`f82ff1f0c`, `0e6a55572`, merge `e69b453a9`). Test: `Toolbar.dom.test.tsx`, "The simulation belongs to the project that started it (JRN-008) in a DOM". The **Stop** workaround is gone from `jrn001Learner.ts`. Evidence: host. |
| 1, step 7 | **Run** pressed while **Compile** was still building started a second build, which stopped with "The project could not be opened … zplc.json" instead of running. | A misleading message with no next step; a step that works only on a second try. | Run awaits the build in progress (`e957ab3b0`), then Build and Run share one build (`0e6a55572`). Tests: `Toolbar.dom.test.tsx`, "Run while Build is building (JRN-008) in a DOM". Evidence: host. |
| 1, the Guide's lesson count | The Guide counted 127 lessons where the Learn home counted 113: a lesson offered in Structured Text and in Ladder was counted twice. | A result the person cannot place. | The Guide and the lesson panel read the course counts like the Learn home (`c0ab1949a`). Tests: `Guide.test.tsx`, "The lesson counter of the Guide is the course counter of the Learn home (M7-K5)". Evidence: host. |
| 1, step 5 | The text of a closed lesson workspace said "You choose a folder only the first time", a choice a desktop lesson never asks for. | A message that sends the person to a step that does not exist. | The text now says the workspace is made from the starter the first time, reopened with the changes after that, and no folder is chosen (`449aae8f0`). Tests: `managedWorkspace.test.ts`, "the lesson workspace on the desktop app (learn.workspaceClosed)". Evidence: host. |
| 8, 37 and 51, Watch with a force | With a force active, the Watch list at the default panel height hid the forced row under the force banner; reaching it needed resizing the panel or scrolling with the keyboard. | A result the person cannot place; a control that does nothing. | The list keeps at least the tab height, so the panel scrolls the forced row into view (`4b9a1d698`). Test: `DebugWatchPanel.browser.test.ts`, "the Watch list with a force held (F-092)". Evidence: host. |

No corrected stumble found in the walks remains without a record here. The limit of a notification over a control was
corrected by `9fb5f9ec2` and removed from the known limits; the plant I/O late and rejected counts and the other limits
of `specs/014.../spec.md` "For 2.2" are limits, not corrected stumbles.

## Gaps that remain

The list of 2026-11-25 (assistant setup, MCP writing and plant reading, Plant I/O mode, the path to the first plant lesson, a teacher from a clean install) was closed by the walk of 2026-12-06. The last one, journey 2, step 13, was closed in the documentation on 2026-12-22.

No documentation gap remains. ZPLC 2.1 still reads the late and rejected counts of Plant I/O mode without showing them: a known limit, left to 2.2 (`spec.md`, the list "For 2.2").
