# Review: documentation

**Area**: documentation (spec 014, section 7). **Date**: 2026-12-30. **Reviewer**: outside the run (REV-001).
**Source**: `feat/plant-simulation` at `78f00e36c`. **Evidence level**: host.

## 1. Answer

**The documentation is true today, and part of it stops being true on two dates that are close: the day the bench passes and the day the release is published.** Nothing in the gates
will say so. DC-01, DC-02 and DC-03 have to be in the candidate C, because after C only captures may change (`cut-plan.md`, guard a).

The rest is in good state: 374 pages in each language, no broken link, no missing picture, no page without its pair, counts that agree everywhere, and names of buttons and menus that exist in the product.

## 2. Method

- Script over every page, both languages: pairs, headings, tables, lists, links between pages, pictures (`scripts/doccheck.py`).
- Script that takes each name in bold of the pages about the application and looks for it in the code (1,437 names in English, 1,455 in Spanish), and each English name in a Spanish page whose text in ZPLC is another (`scripts/ui.py`).
- Counts of lessons, modules, paths, scenes, tools, resources, conversions, boards and examples: the same in every page, and the ones of lessons, tools, resources, conversions and examples counted in the source.
- Limits that the pages state, against the constants of the code: 512 KiB and 16 MiB of a trace, 300 s of a debug session, 60 s of a check, 50 to 2000 ms of plant I/O, 280 px of a sidebar, 8 trace signals.
- Read whole, in English: What is new, the notes of 2.1.0, Getting started, Blink without hardware, Your first board, Flash the firmware, Plant I/O mode, Hardware support, the MCP guide and reference. Read in part: Install, Deployment, AI and privacy, and the Spanish pair of the tutorials.
- The effect of a `serial-hil` record on every reader of the level, by running them (`scripts/lv.test.ts`, `scripts/rec.json`).

**Not checked:** the generated reference of the C interface, `hardware-software-review.md`, the Spanish text sentence by sentence, the page as published, the pictures (they are taken again from C, PUB-003).

## 3. Findings

### DC-01. After the bench, ZPLC says of a board that ran that it never ran (blocker, from the day the first record enters)

The bench gives `serial-hil`. The generator of the documentation knows that level. **Every other reader lowers it to `cross-build`**, and the text of `cross-build` says "It has not been flashed or run on the board". Measured with a record of that level for the Pico:

| Reader | Answer |
|---|---|
| `zplc_boards.py`, and with it Hardware support and Supported boards | `serial-hil`, 1 record |
| ZPLC, **Target**: evidence tier and number of records (`src/boards/supportLevel.ts:41`, `:56`) | `cross-build`, **0 records** |
| Manifest of the release (`scripts/release/firmware-images.ts:437-439`, `manifestLevel`) | `cross-build` |

What a person then reads:

- in ZPLC, on the card of the firmware: "It has not been flashed or run on the board." (`src/i18n/catalog/boards.ts:6`, `:44`);
- in the notes of the release, for the image of the board: "it has not been flashed or run on it" (`scripts/release/release-notes.ts:161`);
- in Hardware support: "One vocabulary is used everywhere: in the documentation, in the ZPLC application (...)", which is no longer so.

The reason written in the code is that ZPLC refuses a level it does not know. ZPLC 2.1 and its manifest go in the same installer, so 2.1 can learn it.

**Fix:** the third level in the two types and in every list of two: `electron/firmwareImagesProtocol.ts:16`, `:89`; `src/boards/supportLevel.ts`; `src/boards/firmwareImage.ts:16-19`; `src/config/boardProfiles.ts:27`, `:126`;
`src/cli/toolApiToolchain.ts:36`, `:41`; `src/mcp/resultSchemas.ts:156`, `:208`; `src/components/settings/toolchainPresentation.ts:150`, `:305`; `scripts/release/{firmware-images,release-notes,run-results}.ts`. Its text, in both languages, says what `capabilities-evidence.md`
already says: a program ran that image on the real board through its serial port, and nobody measured an output from outside. A test with a `serial-hil` record that goes through every reader and fails when two of them disagree.

**If the bench cannot wait for that**, the smallest honest change is to take the second sentence out of the text of `cross-build` in the two places. The level would still be shown one step lower than it is.

### DC-02. The sentences that the bench makes false (blocker, from the day the first record enters)

`check_capability_claims.ts` does not catch them: a sentence that limits is never an error for it. The draft of the final report already plans the change ("los textos que dicen que nadie probó una placa"); this is the list. Only the Raspberry Pi Pico and the ESP32-S3 change. The other five boards stay as they are.

Pages in English; the Spanish pair has each one in the same section. Generated pages (`boards.md`, the table of `capabilities-evidence.md`) change by themselves.

| Page of `docs/docs` | Lines | What it says today |
|---|---|---|
| `index.md` | 20 | "what nobody has checked yet" |
| `getting-started/index.md` | 23-25, 75 | "All of them are at the cross-build level", "no one has flashed or run it", "nobody has executed them on a board yet" |
| `tutorials/first-board.md` | 6, 13, 15-21, 54, the note under step 3, 137-140 | the red box "Not executed on a board", the note about the pictures and four rows of the table |
| `tutorials/blink-without-hardware.md` | 180 | the row about a board can link to the level |
| `guides/flash-firmware.md` | 14-16, 77-79, 107-108 | "Nobody has recorded a flash". The browser flasher stays unproven: the bench writes with `esptool` |
| `guides/force-values.md` | 112 | "Not run on a board" |
| `guides/retained-variables.md` | 85 | "no board has been measured" (step `power-cycle-retain`) |
| `safety-and-limitations.md` | 18, 49 | no measured jitter (step `scan-jitter-10min`), a power cycle not measured (step `power-cycle-retain`) |
| `plant/io-mode.md` | 4, 14, 28, 32, 90, 149, 155, 159 | "No board has hardware evidence for plant I/O mode yet" and its echoes |
| `learn/hardware-track.md` | 6, 60 | "No board has a hardware record yet", "no scan-jitter record" |
| `platform-overview/index.md` | 60 | "No board has a record today" |
| `integration/index.md` | 30 | "no board has a hardware record" |
| `ide/deployment.md` | 81 | "The catalogued profiles have zero HIL evidence references today" |
| `operations/recovery.md` | 28 | "no HIL evidence references" |
| `development/firmware-testing.md` | 162 | "no file of level `hil` exists" |
| `development/hardware-in-the-loop.md` | 253 | "No board has hardware evidence" |
| `contributing/roadmap.md` | 30, 49 | the bench record as a thing to come |
| `development/hardware-software-review.md` | 13, 894 | "No scenario has been run on a physical board" |
| `runtime/persistence.md` | 72, 101, 169 | "none has been through a power cut under test" |
| `runtime/scheduler.md` | 139 | "No board has been measured" |
| `runtime/connectivity.md` | 112 | "No board has been measured" |
| `release-notes/whats-new.md` | 162-164 | "no board has a passing hardware record yet" |
| `release-notes/index.md` | 210, 497-502, 513, and the limit on the serial link | the same, in the known limits of 2.1.0. The part of 2.0.0 is history and stays |

Outside `docs/docs`: `CHANGELOG.md:51`, `:346`, `:500`, `:504` and the six lines of the README of DC-03.

Two rules for the new text. It names the level `serial-hil` and links Hardware support, and it does not say that an output reaches a terminal. And, as the owner asked for the site on 2026-12-22, it invites a person to try and to report, and does not open a page with a red box about what nobody did.

**A guard:** a test that fails when a board has a record of any level and one of those phrases is still in a page. The patterns are in `scripts/neg.py`.

### DC-03. The README will be out of date the minute the release is published (blocker at publication)

It is the first page a visitor of the repository reads, and `cut-plan.md` does not name it.

- `README.md:12` and `:31`: "2.1.0 installers and `SHA256SUMS` are published when the release is cut". From the publication on, it has to say that they are there. A sentence that is true before and after: "The newest stable release is on GitHub releases, with its `SHA256SUMS`."
- `README.md:12`, `:26`, `:45`, `:53`, `:139`: "Every board is cross-build only; no physical board run is recorded". The same change as DC-02.

### The rest

| Id | Severity | Finding | Measure | Place |
|---|---|---|---|---|
| **DC-04** | visible | **The MCP reference leaves out the inputs that matter most.** The page says that it is read off the source, and `scenario_run`, `simulation_start` and `debug_session_stop` appear with no input at all. An agent sees the right schema; a person who reads the page does not. | 14 inputs missing in 12 of 26 tools: `scenarioId` (5), `sessionId` (5), `expectedBaseSha256` and `removeFromManifest` (2 each) | `tools/docs/source-parsers.ts:307`: the pattern reads only `name: z.…`, and those fields are written with a shared constant (`scenarioId: SCENARIO_ID`). A test that compares the table with `tools/list` closes it |
| **DC-05** | visible | **The Spanish pages name the test results with words that ZPLC does not show.** They say "1 de 1 pruebas pasaron", "Ejecutar las que fallaron", "Pruebas que pasaron (N)"; ZPLC says "1 de 1 pruebas aprobadas", "Ejecutar las fallidas", "Pruebas aprobadas (1)". One of the two pages is the first tutorial. | 6 lines | `tutorials/blink-without-hardware.md:130`, `:136`, `:173`; `ide/tests.md:22`, `:42`, `:44` (Spanish). The truth is `src/i18n/catalog/u2Tests.ts:131`, `:157`, `:170` |
| **DC-06** | later | The three prompts of the MCP server (`implement_program`, `debug_failing_scenario`, `explain_with_evidence`) are in no page. | 0 mentions; `server_self_check` answers `promptCount: 3` | `reference/mcp.md`, `guides/ai-and-mcp.md` |
| **DC-07** | later | The Spanish install page gives the messages of Windows in English and the troubleshooting page gives them in Spanish. A person with Windows in Spanish sees "Windows protegió su PC". | 6 lines against 1 | `getting-started/install.md:25`, `:114`, `:117`, `:279`, `:280`; `guides/troubleshooting.md:30` (Spanish) |

## 4. What is good

- 374 pages in each language, 0 without a pair. Two differ in shape: the Spanish `hardware-software-review.md` is shorter on purpose and says where the whole text is, and `modbus.md` has one link more.
- 113 lessons, 20 modules, 4 paths, 21 scenes, 26 tools, 26 resources, 240 conversions, 7 boards: the same number in every page.
- The Spanish pages use the name of each control as ZPLC shows it, but for DC-05.
- The page of plant I/O mode is an example of how to write about something that is not proven yet.
- The cut plan already refuses a tag with a picture pending, so the 21 pages of scenes without their picture close there.

## State, by the run that corrected them (2026-12-30)

Each finding was reproduced in the code before it was corrected. The corrections of train 33 (#56) were read by another run.

| Finding | State |
| --- | --- |
| DC-01 | corrected, 3a8a4fb86 and 5a272fea1; the review of the correction found one thing more: the bench runs an image of its own, and the text says so |
| DC-02 | prepared, enters with the records of the bench |
| DC-03 | the sentence about the release corrected, ff669cb56; the lines about the boards enter with DC-02 |
| DC-04 | corrected, 8a7cdf658 and 90b6551a4, with a test that compares with the registered tools |
| DC-05 | corrected, ff669cb56; a fourth page had it too (guides/scenario-tests.md) |
| DC-06, DC-07 | left to 2.2: `ideas-2-2.md`, by the owner's order of 2026-12-30 ("later" findings do not enter 2.1) |
