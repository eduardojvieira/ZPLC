# Site content outline

What the landing page and the download page say, section by section, with the file that backs every claim. It is a design note, not a
page of the site: Docusaurus serves `docs/docs/` and `docs/src/pages/`, never `docs/design/`. The texts are in `docs/src/texts/`, one file
for each language (SR-23 of `specs/014-zplc-2-1-release-quality/site-redesign.md`). The capability-claims guard
(`tools/docs/check_capability_claims.ts`) and the product-name guard (`tools/ci/product-name.ts`) read every source of `docs/src`, and
`tools/docs/check-site-pages.ts` reads the built pages.

## What the owner decided

- 2026-10-24: a page that sells and shows what ZPLC does; building and learning with equal weight; no notice about evidence on the site.
- 2026-12-22 (S-26): the notice is not needed on the page, and the page encourages people to download and try (SR-04, SR-24).
- 2026-12-22 (STOP 1): direction A, one run; second, the chart of steps of direction B with its two branches; third, the gallery of
  machines of direction C with their tasks and signals. The first screen also says that the same program can be taken to a board of one's
  own to try it. The run starts by itself once, and ends by inviting the visitor to download ZPLC and write a program of their own.

## What the pages must not say

| Never claim                                                                    | Why                                                                                                            |
| ------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------- |
| That a board "runs", "supports", "works", "is ready" or "was tested"           | Every board is `cross-build` (rules `board-capability`, `hardware-tested`); boards are build targets           |
| What was not tested, or that something was only built                          | SR-04: the notice stays on the pages where a person decides about a board                                      |
| Real-time, deterministic scan, a scan time, jitter                             | No board has a measured scan time (rules `timing`, `timing-figure`)                                            |
| How many minutes something takes                                               | The times of `journeys.md` are estimates, not measures (SR-24)                                                 |
| A safety rating, SIL, certification, "industrial-grade", "production-ready"    | `docs/docs/safety-and-limitations.md` (rule `safety`)                                                          |
| That Modbus, MQTT or a cloud service "works", "is supported" or "was verified" | Checked against stand-ins only (rules `communication-protocols`, `cloud-verified`)                             |
| A browser version, Homebrew, AUR, winget, the Microsoft Store, notarization    | Removed or not published (rules `browser-simulator`, `distribution-channel`, `notarized-or-developer-signed`)  |
| A count that differs from the repository                                       | The guard compares boards, lessons, examples, standard functions and standard function blocks with the sources |

## Landing page, in order

### 1. The first screen: one run

| Claim                                                                                                  | Evidence                                                                                                                             |
| ------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------ |
| Free and open source, on one's own computer                                                            | `LICENSE`; `docs/docs/getting-started/install.md`                                                                                    |
| Five IEC 61131-3 languages, a simulated plant in 3D, a course from zero                                | `docs/docs/languages/index.md`; `docs/docs/plant/index.md`; `docs/docs/learn/index.md`                                               |
| The same program can go to a board, to try it                                                          | `docs/docs/tutorials/first-board.md`, where the link leads and where the notice is                                                   |
| The four rungs, the plant, the values, the edges of the signals, and that the run was recorded in ZPLC | `docs/static/img/landing/run/`: the pictures and `run.json`, from one run of the lesson belt-to-sensor (`tools/docs/landing-run.ts`) |
| "Shown at double speed"                                                                                | `SPEED` in `docs/src/components/LandingPage/recordedRun.js`, over the times of `run.json`                                            |
| What each rung does                                                                                    | `packages/zplc-ide/projects/plant_belt_to_sensor_ladder/src/BeltToSensor.ld.json`                                                    |

"Learn in ZPLC" leads to the page of the first lesson, which says at its top that the lesson opens in the application (SR-06).

### 2. Your first program, step by step

| Step or transition                                              | Evidence                                                                                           |
| --------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| 0, one installer with the editors, the simulator and the course | `docs/docs/getting-started/install.md`                                                             |
| 1, the lesson opens beside its guide                            | `docs/docs/learn/lessons/first-blink-simulation.md`; `docs/docs/ide/features.md` (Learn)           |
| 2, one number, a simulated lamp, live values on each line       | the same lesson, "Change one value in Structured Text"; `docs/docs/ide/features.md`                |
| 3, Check says which moment failed and what it expected          | `docs/docs/ide/features.md` (Learn); `packages/zplc-ide/src/learn/lessonCheck.ts`                  |
| 4, belts, lifts, a tank and a warehouse, 21 scenes              | `packages/zplc-ide/plant-scenes/`; `docs/docs/plant/scenes.md`                                     |
| 5, the runtime on a board, the program loaded, a report         | `docs/docs/tutorials/first-board.md`; `.github/ISSUE_TEMPLATE/board_report.yml`                    |
| Seven boards that the runtime builds for, by name               | `docs/src/data/boards.json`, written by `tools/docs/generate_board_reference.py` from the manifest |
| The picture of step 3                                           | `docs/static/img/learn/lesson-checked-*.png` (journey 59)                                          |

### 3. The machines

Five of the 21 scenes. The signals are the points of `packages/zplc-ide/plant-scenes/<scene>/plant-map.json`
(`docs/src/components/LandingPage/machineList.js`, compared by `landing.test.js`). The tasks are the goals of
`docs/docs/plant/scenes/<scene>.md`, shortened. The pictures are those of the pages of the scenes, `docs/static/img/plant/scenes/`.

### 4. New in the release, and for who already builds controllers

| Row                                                               | Evidence                                                                                                |
| ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| A plant in 3D; a lesson is graded from its model                  | `docs/docs/release-notes/whats-new.md` (The plant)                                                      |
| 113 lessons in 20 modules, and their paths                        | `packages/zplc-ide/src/generated/lessonIndex.json`; `docs/docs/release-notes/whats-new.md` (The course) |
| An assistant writes files that pass their check, and debugs apart | `docs/docs/release-notes/whats-new.md` (AI and agents); `docs/docs/guides/ai-and-mcp.md`                |
| Five languages in one project                                     | `docs/docs/languages/index.md`                                                                          |
| A breakpoint on a line, a rung, a block or a step                 | `docs/docs/guides/simulate-and-debug.md`                                                                |
| Scenario tests in the application and in CI                       | `docs/docs/guides/scenario-tests.md`                                                                    |
| Portable C99, a port is 18 functions                              | `docs/docs/runtime/port-interface.md`                                                                   |

### 5. The last word

The download and the course again, the licence, and the source, contributing and discussions.

## Download page

The installer of the visitor's system and what it asks on its first start; beside it, what comes after the installation: steps 1 to 3 of
the chart, with the way to its two branches. Then every installer, how to check a file, and what else the release holds. The file names
come from the release tag and `docs/src/components/DownloadPage/downloads.js`, which `tools/docs/download_page.test.ts` compares with the
release pipeline.

## What left the landing page, and where it is

| It left                                                 | It is in                                                                     |
| ------------------------------------------------------- | ---------------------------------------------------------------------------- |
| The hardware layer, terminal by terminal                | `docs/docs/runtime/port-interface.md`                                        |
| The table of boards with target and network             | `docs/docs/reference/boards.md`                                              |
| One tab for each editor, with its capture               | `docs/docs/languages/`, `docs/docs/ide/editors.md`                           |
| The debugging features one by one                       | `docs/docs/guides/simulate-and-debug.md`, `docs/docs/guides/force-values.md` |
| The course, module by module, and its four small plants | `docs/docs/learn/course-outline.md`, `docs/docs/learn/plants.md`             |
| The data sheet                                          | `docs/docs/reference/`                                                       |
