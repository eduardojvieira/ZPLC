# Spec 014: changes merged after the freeze (FRZ-003)

Prepared on 2026-12-27 for the reviewer to audit (FRZ-003). The freeze is the commit `ae33f3f9f` (2026-11-25), merged into the integration branch by `80624007c`. The list is `git log --first-parent --format='%h %s' 80624007c..0fa993051`: every commit that advanced `feat/plant-simulation` after the freeze, 349 in all (282 merges and 67 direct commits).

A commit is in the first table when its subject names a finding (a review id such as F-, XR-, SR-, ST-, CR-, R4-, NT-, AI-, AJ-, WE-, SU-, CP-, UXF- or R-) or a journey (`journey N`, `journeys N ...`); the references found are in the third column. Requirement ids, decisions, statements and plan tasks are not findings and are not listed. A commit that names none is in the second table; nothing was added to it. The train pull-request merge commits carry only the pull request and train name, so they name no finding themselves; their branch commits are not first-parent entries of `feat/plant-simulation`.

## Commits that name a finding or a journey step (38)

| Commit | Subject | Finding or journey step named |
|---|---|---|
| `7c967935f` | merge: fix/journey52-replay (journey 52 dismisses the failed-test notice before using Replay; the notice covering controls stays the known limit F-041/F-059, recorded as JRN-004 stumble) | F-041, F-059, journeys 52 |
| `34128fd8f` | merge: fix/ci-nightly-1206 (CI/nightly: the screen-reader import no longer asserts Electron at module scope; journey 47 matches the full-path faceplate names; the win32 path test skips X_OK on a Windows host) | journeys 47 |
| `6dc1b0b35` | merge: fix/xr02-state-findings (F-086..F-091: the plant signals table and part list fit, schematic names never overlap and point at their part, search lines wrap whole, quiet text holds its contrast, the breakpoint reason in Spanish; reviewed) | F-086..F-091 |
| `30c29ba64` | merge: fix/xr11-xr16-wave (XR-11..XR-16: plant status plurals, one dialog inset in the kit, one unsaved-changes wording, labelled MQTT and Modbus fields, Plant tree group, the empty Trace says what enables a step; reviewed) | XR-11..XR-16 |
| `95341451c` | merge: uxv/xr05-pairs (XR-05: a pair also pairs the parts of a long page; a state operated from the keyboard no longer reads as needing a board) | XR-05 |
| `40dad993f` | merge: uxv/xr02-states-learn-plant (XR-02/XR-03: the Guide, reading and plant states are produced and measured; a picture under two names fails the run) | XR-02, XR-03 |
| `c4d053973` | merge: uxv/xr02-states-editor (XR-02: the editor, results, search, Assistant and deploy states are produced and measured) | XR-02 |
| `c4d4e8824` | merge: fix/xr04-xr10-layout (XR-04: a sidebar shown again keeps its width; XR-10: a lesson hides the empty Learn sidebar; reviewed) | XR-04, XR-10 |
| `abf1fab16` | merge: uxv/xr01-3d-set (XR-01: the 3D set runs under xvfb; a pass stops on any failed step; merge refuses a run without the 3D set; sheets stay under 8 MB) | XR-01 |
| `eabbf463c` | merge: uxv/journey-steps (every step of journeys 1, 3, 4 and 5 captured, measured and compared dev vs packaged; reviewed) | journeys 1, 3, 4, 5 |
| `ffdce0518` | merge: fix/notice-covers-assistant (F-067: notifications stay clear of the open side panel) | F-067 |
| `8c1f2c07e` | merge: jrn/assistant-mcp-walk (journeys 2, 4, 5 walked; the installed zplc-mcp finds its runtime; journey 5 runs on the installed server; verified) | journeys 2, 4, 5 |
| `c266b5e68` | merge: jrn/learner-auto (golden journey 1 walked, 16/17 ok, documented time target, automated form on dev and packaged, en and es) | journeys 1 |
| `1691b9179` | merge: jrn/teacher-auto (golden journey 3 walked, 11/11 ok, documented time target, automated form on dev and packaged, en and es) | journeys 3 |
| `86f14a9d6` | merge: fix/macos-keys-back-and-build (Back and Forward have keys of their own on macOS; journey 47 presses the platform's Build key; independent verifier PASS) | journeys 47 |
| `eca269866` | merge: fix/density-select-compact (a kit select takes exactly the control height of the density, UX-008, and journey 55 prints the select's style when it fails; verified) | journeys 55 |
| `768b6b8ed` | merge: fix/journeys-practice-59-q7-g5 (journeys 59, Q7 12.1 and U3-G5 press Practice on the reading page that covers the workbench since U3-G4; red on CI and locally, green alone) | journeys 59 |
| `9e005b23b` | merge: feat/aix-u14b-journeys (AIX-U14b: JRN-005 journeys 4 and 5 run scripted, against a local mock model and over MCP; a key-free loopback endpoint is offered without an OS key vault and the status line says so; verified and rechecked) | journeys 4, 5 |
| `dab9bfc38` | merge: fix/journeys-practice-after-g4 (journeys 11, 57, 58 and 63 press Practice where a reading page covers the Guide, through one helper; all four PASS alone) | journeys 11, 57, 58, 63 |
| `53a418ddc` | merge: fix/journey-63-after-g4 (journey 63 presses Practice before the Guide board section, as the G4 reading frame requires; 63 and 62 PASS alone) | journeys 63 |
| `a3abbfa76` | merge: feat/u3-g4-reading-frame (U3-G4: a reading page covers the whole workbench, Practice opens the lesson layout, focus returns to the Guide; verified and rechecked, journeys 45, 65, U3-G4, U3-G1, U3-G2 PASS) | journeys 45, 65 |
| `7a9dad017` | merge: fix/journeys-rest (secondary sidebar starts closed and opens at 280 px; the app root fits the window; journeys 44, 12, U2-T2 follow stable selectors; a missing WebGL context is a not-possible journey result; verified and rechecked) | journeys 44, 12 |
| `e714b1a71` | merge: feat/aix-u11-assistant-ui (AIX-U11: one Assistant name, explained modes, clickable places, four entry points, bounded follow-ups, Test connection, Connect MCP; verified, journeys 43, 4, 25, 49 PASS) | journeys 43, 4, 25, 49 |
| `95f0211f5` | merge: fix/uxf4-layout-2 (UXF-4: Preferences and Learn fit 1024 px, LD toolbox width holds in compact density, Inspector note inset, one look for every editor tab; verified) | UXF-4 |
| `69f1a2f4f` | merge: fix/journeys-25-shl013 (journey 25 follows AIX-012: a file reloaded from outside drops its build markers) | journeys 25 |
| `3a6660ad5` | docs(specs): the reviewer's bar as written, and the owner's approval of AIX W3-W6, the AI-4 notice and the rule 8 sentences | AI-4 |
| `b3cde14d5` | merge: perf/r04-burst-measure (R-04: a burst of structural changes costs two readings; a close or switch abandons the reading in flight; verified) | R-04 |
| `dc869a0ee` | merge: fix/journey-32-disk-wait (journey 32 waits for zplc.json to drop the library) | journeys 32 |
| `05496df3a` | docs: tool calls and a top-level replacement are refused, not ignored; AI-14 verified | AI-14 |
| `f3d11ff98` | docs: the assistant ignores other keys of an answer since AI-14 (R-01); scope shows C9 in progress (R-05); the handoff names the owner's model choice | AI-14, R-01, R-05 |
| `1fd9c914e` | docs(specs): record CP-01/CP-02 done in scope.md | CP-01, CP-02 |
| `c1259d02f` | merge: feat/course-cp01-cp02 (CP-01 <=4-col tables, CP-02 >=12px labels, CP-04/CP-05 Spanish terms and pilot fixes) | CP-01, CP-02, CP-04, CP-05 |
| `fd795ec5f` | docs(specs): record AI-14 merged in scope.md | AI-14 |
| `ce76ab385` | merge: fix/ai-14-answer-shapes (AI-14: parse fenced, prose-wrapped, part-array, and extra-metadata assistant answers) | AI-14 |
| `53fa77993` | merge: fix/ci-journeys-47-63 (immediate ST declaration indexing on project open; journey 63 opens Guide board section) | journeys 63 |
| `f619a1c1f` | merge: feat/u3-g5a (U3-G5a: Continue first, a skip link, closed paths on the Learn home; journey 66 and the screen-reader capture follow) | journeys 66 |
| `076473707` | merge: fix/mcp-start-and-eras (AI-10: a failed start says why; D-35: both protocol eras served) | AI-10 |
| `1842e22fc` | merge: fix/ai-provider-errors (AI-16: a wrong key, an unknown model, a rate limit and an unreachable provider are told apart) | AI-16 |

## Commits that name neither (311)

| Commit | Subject |
|---|---|
| `0fa993051` | docs: say that a record of hardware needs a real serial port |
| `c98da8501` | Merge branch 'fix/bench-sheet' into train/2026-12-27-a |
| `9557f4240` | Merge pull request #43 from eduardojvieira/train/2026-12-26-a |
| `0690844d9` | Merge pull request #42 from eduardojvieira/train/2026-12-25-g |
| `3a3a2965e` | Merge pull request #41 from eduardojvieira/train/2026-12-25-f |
| `05649464d` | Merge pull request #39 from eduardojvieira/train/2026-12-25-e |
| `51073a685` | Merge pull request #38 from eduardojvieira/train/2026-12-25-d |
| `d9555e291` | Merge pull request #37 from eduardojvieira/train/2026-12-25-c |
| `c75c426e6` | Merge pull request #36 from eduardojvieira/train/2026-12-25-b |
| `9a6b35547` | Merge pull request #35 from eduardojvieira/train/2026-12-25-a |
| `78ddf322a` | Merge pull request #34 from eduardojvieira/train/2026-12-24-d |
| `45d985e9a` | Merge pull request #33 from eduardojvieira/train/2026-12-24-c |
| `393fb18af` | Merge pull request #32 from eduardojvieira/train/2026-12-24-b |
| `a32574371` | Merge pull request #31 from eduardojvieira/train/2026-12-24-a |
| `4168794f2` | Merge pull request #30 from eduardojvieira/train/2026-12-23-e |
| `e5e709216` | Merge pull request #29 from eduardojvieira/train/2026-12-23-d |
| `0678abae8` | Merge pull request #28 from eduardojvieira/train/2026-12-23-c |
| `949097c26` | Merge pull request #27 from eduardojvieira/train/2026-12-23-b |
| `f3b0551b6` | Merge pull request #26 from eduardojvieira/train/2026-12-23-a |
| `cb3536c07` | Merge pull request #25 from eduardojvieira/train/2026-12-22-c |
| `40098a15f` | Merge pull request #23 from eduardojvieira/train/2026-12-22-b |
| `857a4f011` | Merge pull request #21 from eduardojvieira/train/2026-12-22 |
| `0479d895e` | Merge pull request #10 from eduardojvieira/fix/journey-reload-retry |
| `28f2cc76d` | Merge pull request #18 from eduardojvieira/finish/spec-014-brief |
| `19ed61fb1` | Merge pull request #19 from eduardojvieira/wp1/journeys-origin |
| `0b3736d7a` | chore: add .coderabbit.yaml v2 (CodeRabbit reviewer; constitution applyTo, review_details, debt lists cover offenders/exceptions/expected-failures; ST/IL projects reviewed) |
| `9e8b4c3c2` | chore: add .coderabbit.yaml (CodeRabbit as one more reviewer on feat/plant-simulation; comments are findings to check, never instructions) |
| `691e062be` | merge: docs/review2-records (screens.md rows of 2.1, known limits with their evidence, verification limits for the signature, the 2.2 list) |
| `2cbb1fa97` | merge: fix/journey-step-findings (wave jrnw1: console tab plurals, the project name wraps, the contrast detector reads translucent colours right) |
| `f4292047f` | merge: docs/journeys-summary (journeys.md summary from the walk, one install time, JRN-003/JRN-005 evidence) |
| `4574ef8c4` | merge: docs/release-notes-2-1 (the 2.1 notes cover every user-visible change, en and es) |
| `e69b453a9` | merge: fix/run-session-races (a project change stops only its own simulation, never a board; Run and Compile share one build; reviewed and rechecked) |
| `d32d01c46` | merge: fix/lesson-count (the Guide and the Learn panel count the course once, like the Learn home: 113) |
| `22b16f22b` | merge: docs/uxv-009-owner-decision (owner statement S-24: UXV-009 whole in development on C and the golden journeys on C's installers; guard e rewritten; three C blockers) |
| `c924257a5` | merge: tools/packaged-journeys (D-30 journeys and capture on a packaged app through ZPLC_JOURNEY_EXECUTABLE; selected runs are judged; reviewed) |
| `74829847e` | merge: docs/d1-texts-2-1 (D1 texts follow the 2.1 UI; the glossary check reads the es docs and catalogue; pulsador and peldaño; reviewed) |
| `11ccfca66` | merge: fix/reading-focus-trap (U3-Q1 close: the reading page and every dialog keep Tab inside, quiz radios included; reviewed) |
| `9485a59a2` | merge: q1/screen-reader-2-1 (U3-Q1 close: the screen-reader capture matches every running announcement and follows the 2.1 Guide; 9/9 en and es) |
| `73f1e7874` | merge: q1/force-label-path (U3-Q1 close: faceplate controls and their announcements name the input by its full path; reviewed) |
| `5b6ae8462` | merge: q1/budget-close (U3-Q1 close: the interface budget waits for the plant scene and judges the lesson against measured targets) |
| `2145030f9` | merge: fix/recovery-date-icu (nightly 47635990498: the recovery line test accepts the ' at ' separator of newer ICU) |
| `77a381522` | merge: uxv/w2b-harness (UXV capture tools: a failed launch group is relaunched once; every simulation route starts the simulation itself; reviewed) |
| `5fe4e1bb6` | merge: uxv/w2b-buttons (UXV wave 2 follow-up: buttons side by side shrink and wrap again when their row is full, so Fit to view and Add rung stay in a narrow Ladder editor; reviewed) |
| `51cb0b66a` | merge: fix/nightly-races-2 (nightly 47613945745: toolbar focus kept where the user moved it, U2-Q1 editor race, scaled workspace test deadline, lesson packages loaded once, Windows-safe page script paths; reviewed) |
| `ccabfc7bd` | merge: uxv/w2b-recovery (UXV wave 2 follow-up: the recovery offer and the controller time in the app language, the whole kept line readable; reviewed) |
| `a111741bc` | merge: uxv/w2-shell (UXV wave 2: notifications off Maximise, a one-row toolbar error, translated dialog answers and region names, deploy mismatch contrast, buttons on one line while they fit; reviewed) |
| `70bf5887b` | merge: uxv/w2-harness (UXV wave 2: detector false positives, translated injected notices, a clean watch list per surface, the opening-camera measure; reviewed) |
| `54e6e6250` | merge: uxv/w2-site (UXV wave 2: the docs navbar brand whole, the Spanish site's search and theme strings in Spanish; reviewed) |
| `7379beb7c` | merge: uxv/w2-run-panels (UXV wave 2: Instance monitor contrast, lab and live panels by their own width, Live I/O without sideways scroll, test verdict wrap; reviewed) |
| `d0f46ad2d` | merge: fix/nightly-races (nightly 47592425973: keys after an SFC insert reach the new step, scaled timeouts, journey races; reviewed) |
| `27895c827` | merge: uxv/w1-plant-text (UXV wave 1: Spanish scene names, WebGL reason and camera presets; reviewed) |
| `227947586` | merge: uxv/w1-ldbox (UXV wave 1: Ladder block text at the 11 px floor, every operand visible, middle-cut names, exact numbers; reviewed) |
| `0f6ad7117` | merge: uxv/unreached (UXV: 18 more surfaces and their states reached safely, whole-page lesson parts, guarded capture routes; verified) |
| `e33b9e8c4` | merge: uxv/w1-content (UXV wave 1: Ladder labels at the 11 px floor, Spanish scene names; reviewed) |
| `8c562fdc8` | merge: uxv/review-tools (UXV reviewer tools: paged sheets, lesson module and kind, index, kept comparisons, detector false positives; reviewed) |
| `a0f49b37b` | merge: uxv/w1-shell (UXV wave 1: toggle group, button labels, LD header, FBD/SFC palette, sidebar frame; reviewed) |
| `5d27d3cc6` | merge: test/vsmoke-network-retry (vertical smoke reloads a page Chromium aborted on a network change) |
| `2298757a9` | merge: uxv/w1-learn (UXV wave 1: Learn outline titles wrap, quiz answers wrap, switch hint under its label; reviewed) |
| `fc9eab5ce` | merge: uxv/w1-reading (UXV wave 1: Learn Ladder figures fit their column; reviewed) |
| `7d6c045b3` | test: GDE-002 lesson without a reading page |
| `19c7cb77b` | merge: feat/crs-grows-exceptions (course; reviewed, blockers rechecked) |
| `a5ea99923` | cut plan B with its guard script, and capture modes for every marked picture |
| `16059903e` | UXV tooling: merge runs, the 3D set of D-36, before and after sheets |
| `b3ebefbd4` | test isolation for the plant session and the vertical smoke's PT field |
| `79de4853a` | unsaved bindings of every scene's plant map are kept and saved; a saved map reaches the plant at the next stop |
| `419d405d2` | Save with project Settings and Save all with an edited plant map follow FLW-005; the map's edits survive a tab switch and reach the close guard |
| `6ec89f085` | Ctrl+S reaches Save from the in-place fields of the FBD and SFC editors |
| `829aa0d8b` | Ctrl+S saves the active document from a field and with a configuration editor active; palette and other-group focus move before the next key (U3-Q1 F3) |
| `c9799835d` | test(ci): record the UX-025 evidence of the command bar return |
| `1067cb50d` | Ctrl+Alt+C from the command bar returns to where the focus entered it |
| `65f454383` | two plant map problems of one signal and kind keep distinct keys |
| `591106633` | a plant map binding is undoable, and Undo in a plant form field goes to the plant once the field holds no unapplied typing (U3-Q1 F2) |
| `629149e41` | a key pressed before a view command's deferred focus keeps the focus where the person went (U3-Q1 F1) |
| `d4cd0bfef` | scope.md: U3-Q1 run, close pending |
| `52ee7f5c6` | landmark names on the reading page, the Guide and the Plant sidebar (U3-Q1 domAudit) |
| `7550cb087` | U3-Q1 run: keyboard main path journey, budget measures, screen-reader capture update (close pending) |
| `db4cab429` | a numeric or range condition reads by its value in the Check failure summary |
| `a5d6bf99f` | scope.md brought up to date for 2.1 (rows 16-18, 21, 25, 29, 46; captures pending 48) |
| `9d80cc46f` | merge: feat/crs-ladder-closes (course; reviewed, blockers rechecked) |
| `b7ad3f713` | merge: the 2.1.0 release notes for a user (OSS-004) |
| `024695717` | merge: SEL and MUX of strings, usted in the Spanish UI, two plant commands with their own names, scenes in the features page |
| `5683cdb10` | merge: a publishing release run fails while a capture is pending; a rehearsal lists them |
| `f838f8dc3` | merge: docs/2-1-pages (Studio guide, plant workspace, what is new in 2.1, landing page; captures pending) |
| `c6cd2d905` | merge: feat/crs-2-0-wording (course; reviewed, blockers rechecked) |
| `deb712e3d` | merge: the command palette keeps the typing focus; nothing goes into the open file |
| `0dc324558` | merge: the U3-G journeys put the program until the project holds it |
| `982e7b1ea` | merge: every journey wait ends with its own message before the platform cap |
| `e28c9e55d` | merge: journeys record the keys they send and send a lost key again (macOS) |
| `ca1e6df68` | merge: feat/crs-t5-strings-limit (course; reviewed, blockers rechecked) |
| `ad95b718d` | merge: feat/crs-t8-ladder-siblings (course; reviewed, blockers rechecked) |
| `94d02660f` | merge: feat/crs-t5-strings-closes-m10 (course; reviewed, blockers rechecked) |
| `e6a7541ee` | merge: zplc-mcp --self-check blames only what is wrong; COM-030 runs from any folder (AIX checkpoint 3) |
| `40c8c0735` | merge: a new project file is written once with its content (TST-009) |
| `bfd11fe05` | merge: Stop then Run on a plant keeps every variable and the program clock, as on a board, and offers Reset plant |
| `b0e5fda12` | merge: a block on a Ladder rung keeps its power and the panel edits every pin (L1112) |
| `558f292c7` | merge: the compiler refuses what it used to drop silently (CMP known issues of 2.0.1) |
| `84c4d97c1` | merge: Check from the Guide publishes its run to Test results (JRN-008) |
| `e166abb6c` | merge: the nightly's remaining journeys and tests on Windows and macOS |
| `565c492fb` | merge: the visual capture tool of S-14 (UXV) |
| `89cd0bbe6` | merge: feat/crs-st-close (course; reviewed, blockers rechecked) |
| `b2540a1b4` | merge: the CRS-025 journeys, and the two lessons say where the recorded trace is |
| `4b9f94a26` | merge: the nightly uploads the pictures of the journeys that failed |
| `269ceab83` | merge: every texture map is compiled into its material, and a closed plant view creates no renderer |
| `abc695ded` | merge: the plant journeys pass the reading page of their lesson |
| `d0d239d2d` | chore(learn): raise the changed lessons' versions and regenerate the shared lesson files after the module 6 and 8 to 11 readings (T4-m6b, m8, m9m10, m11) |
| `ccfa45212` | merge: feat/crs-t4-m11 (course; reviewed, blockers rechecked) |
| `768f8c379` | merge: feat/crs-t4-m9m10 (course; reviewed, blockers rechecked) |
| `ab2a7092d` | merge: feat/crs-t4-m8 (course; reviewed, blockers rechecked) |
| `048c206e8` | merge: feat/crs-t4-m6b (course; reviewed, blockers rechecked) |
| `445d7c8df` | chore(learn): raise the changed lessons' versions and regenerate the shared lesson files after the module 5 to 7 readings (T4-m5a, m5b, m6a, m7) |
| `ee48544eb` | merge: feat/crs-t4-m7 (course; reviewed, blockers rechecked) |
| `369d37eec` | merge: feat/crs-t4-m6a (course; reviewed, blockers rechecked) |
| `d01dc3f33` | merge: feat/crs-t4-m5b (course; reviewed, blockers rechecked) |
| `610d42c71` | merge: feat/crs-t4-m5a (course; reviewed, blockers rechecked) |
| `0191f79d5` | merge: fix/windows-ctrl-space (a suggestion list that stays empty says what the widget, the focus and the keys were) |
| `ff0161e90` | merge: test/nightly-rest (macOS and Windows test assumptions of nightly 46445013606, the shell follows its panels as before, a 15 s default bound; independently reviewed and rechecked) |
| `28f27accf` | style(ide): format the Back and Forward key tests |
| `20ccb2072` | merge: fix/flw-005-close-guards (closing or replacing a project never loses an unsaved plant scene; independent verifier PASS) |
| `dd60cc0c5` | merge: fix/windows-link-test (the Windows device-link refusal is read without a stdin pipe) |
| `9b0f00ff2` | merge: fix/sidebar-follows-the-person (the Inspector and the Guide stay open with reduced motion; macOS and Windows nightly) |
| `26c3afc57` | chore(learn): raise the changed lessons' versions and regenerate the shared lesson files after timer-pulse-tp (T3-3) |
| `59477ced9` | merge: feat/crs-t3-timer-pulse-tp (course; reviewed, blockers rechecked) |
| `8a6a2b13d` | merge: fix/test-monaco-leak (the Monaco test stub covers the React wrapper; CI shard 6 was red on Linux, macOS and Windows) |
| `91132da75` | merge: refactor/remove-editor-panel (the unused editor panel is removed; its assertions live in the part list, form, signal table and activity tests) |
| `9dda64420` | fix(ci): the nightly's IDE builds get the 6 GiB heap the CI job has (every journey shard stopped there) |
| `9a7cf1b69` | fix(oss): the cross-reference guard knows the runtime build output the contributing pages name |
| `c6a704713` | merge: docs/oss-002-005-licences-crossrefs (OSS-002 and OSS-005: the licences and origin records page with a guard that fails closed, and cross-references checked; verified, corrected and rechecked) |
| `eb9d31101` | merge: docs/oss-001-003-front-page-contributing (OSS-001 and OSS-003: the README first screen in the terms of spec 014 section 2 and the contributing pages with commands that work on a clean clone; verified, corrected and rechecked) |
| `df332ad07` | chore(ci): regenerate the requirement evidence after the merge |
| `72d7b9406` | merge: fix/ci-after-t3 (the IDE build gets a 6 GiB heap, the new lesson projects join the bytecode record, module 1 is 87 min, the PLS-005 DOM test has a longer bound) |
| `671b533ec` | fix(learn): st-if-then-else's quiz names its time in plain text (a placeholder in a fence is not expanded) |
| `b7109d81e` | chore(learn): raise the changed lessons' versions and regenerate the shared lesson files after the UI placeholders of the plant lessons (b7 sweep) |
| `b20dec22c` | merge: docs/plant-lessons-ui-placeholders (course T6 readings; reviewed by the Opus course reviewer, blockers rechecked) |
| `806f65c79` | chore(ci): regenerate the requirement evidence after the merge |
| `ab5b7f070` | ci(nightly): the nightly does not upload journey screens (the read-only guard of scripts/workflow-action-pins.test.mjs forbids upload-artifact; the owner decides whether to allow it) |
| `5a4f56a7f` | merge: feat/crs-t3-st-if-then-else (course T6 readings; reviewed by the Opus course reviewer, blockers rechecked) |
| `035939315` | merge: feat/u3-p5-edit-menu (U3-P5: Undo and Redo in the Edit menu act on the plant edit session, the code editor or the visual editor, scene problems in Problems, Save and Save all save the edited scene and its map, scenes closed with Done stay savable, the plant tab's modified mark and close guard, the interim editor block removed from the plant document; verified, corrected and rechecked) |
| `b10407b82` | fix(journeys): Q7 Lesson 19.1 passes the lesson's new reading page before Check (the T6 reading covered the workbench) |
| `24c26dc09` | docs(plant): regenerate the merge-lines scene pages for the retitled change-scene lessons |
| `ea75431f9` | chore(learn): raise the changed lessons' versions and regenerate the shared lesson files after the module 18 and 19 readings (T6-M18b, T6-M19a, T6-M19b) |
| `da1bc2367` | merge: feat/crs-t6-m19b (course T6 readings; reviewed by the Opus course reviewer, blockers rechecked) |
| `6d74e0500` | merge: feat/crs-t6-m19a (course T6 readings; reviewed by the Opus course reviewer, blockers rechecked) |
| `864ab6cef` | merge: feat/crs-t6-m18b (course T6 readings; reviewed by the Opus course reviewer, blockers rechecked) |
| `beabeb84c` | chore(learn): raise the changed lessons' versions and regenerate the shared lesson files after the module 16 to 18 readings (T6-M16d, T6-M17a, T6-M17b, T6-M18a) |
| `8af3ced0d` | merge: feat/crs-t6-m18a (course T6 readings; reviewed by the Opus course reviewer, blockers rechecked) |
| `24efa110c` | merge: feat/crs-t6-m17b (course T6 readings; reviewed by the Opus course reviewer, blockers rechecked) |
| `2782cf697` | merge: feat/crs-t6-m17a (course T6 readings; reviewed by the Opus course reviewer, blockers rechecked) |
| `5b7cae5a5` | merge: feat/crs-t6-m16d (course T6 readings; reviewed by the Opus course reviewer, blockers rechecked) |
| `8c04ec77f` | merge: fix/journeys-macos-keys (the journeys send macOS editing chords, read the Stop name and shortcut text from the app, keep keyboard choosing of native selects on Linux and Windows and note it as not measured on macOS; verified, corrected and rechecked) |
| `68cec5287` | merge: fix/secondary-sidebar-collapse (pins of the secondary sidebar's size and a failure-only layout line, bounded to 5 s, on every journey failure; verified, corrected) |
| `ffbe73b36` | merge: ci/nightly-journey-shots (the nightly takes journey screenshots and uploads them when a journey fails) |
| `1a414cbce` | merge: ci/lint-heap (the IDE lint step gets a 6 GiB Node heap; eslint ran out of memory in CI 46148296492) |
| `bb20904d0` | merge: fix/desktop-wave4 (desktop wave 4: one platform time factor in src/test/platformTime.ts, the per-platform test timeout passed on the command line so it reaches every file, the Windows idle-timing test and the LRN-025 comm-lesson skip on win32 as a known limit; verified, corrected and rechecked) |
| `89e03a1fe` | test(ide): the Monaco providers test leaves no half-made editor registered, so the Assistant's AIX-003 test no longer depends on file order |
| `718a28996` | test(transpiler): the golden records the eight Ladder figures of the 2.1 plant readings; every existing entry unchanged |
| `6da0ff304` | fix(learn): restore the merge-lines Ladder starter's Seen comment (a starter comment is the owner's call, and the LNG-029 golden pins its ST) |
| `dfcc8d3ef` | chore(learn): raise the changed lessons' versions and regenerate the shared lesson files after the module 16 readings (T6-M16a, T6-M16b, T6-M16c) |
| `bcbb0017c` | merge: feat/crs-t6-m16c (course T6 readings; reviewed by the Opus course reviewer, blockers rechecked) |
| `2b7e0346b` | merge: feat/crs-t6-m16b (course T6 readings; reviewed by the Opus course reviewer, blockers rechecked) |
| `bb6eeec7e` | merge: feat/crs-t6-m16a (course T6 readings; reviewed by the Opus course reviewer, blockers rechecked) |
| `4f586bbbb` | merge: feat/u3-p4-plant-map-editor (U3-P4: the plant map is a configuration editor with problems that open their row and a Create the declarations action; it lists the signals before the plant document opens, keeps the scene id and writes only the map; verified, corrected and rechecked) |
| `a489d7dc8` | fix(learn): the Ladder module-12 lessons' first fault case is the symptom their Edit stage states again (LRN-038), and their versions are raised |
| `33cf31558` | chore(learn): raise the changed lessons' versions and regenerate the shared lesson files after the module 14 and 15 readings (T6-M14, T6-M15c) |
| `77c9a0b02` | merge: feat/crs-t6-m15c (course T6 readings; reviewed by the Opus course reviewer, blockers rechecked) |
| `d7c5bcbd2` | merge: feat/crs-t6-m14 (course T6 readings; reviewed by the Opus course reviewer, blockers rechecked) |
| `299ea4f0d` | chore(learn): raise the changed lessons' versions and regenerate the shared lesson files after the module 12 and 15 readings and the pilot's corrected figure (T6-M12b, T6-M15a, T6-M15b) |
| `86af75213` | merge: feat/crs-t6-m15b (course T6 readings; reviewed by the Opus course reviewer, blockers rechecked) |
| `a1a29f08c` | merge: feat/crs-t6-m15a (course T6 readings; reviewed by the Opus course reviewer, blockers rechecked) |
| `35952ed80` | merge: feat/crs-t6-m12b (course T6 readings; reviewed by the Opus course reviewer, blockers rechecked) |
| `c8927ad92` | merge: docs/pub-001-scope-pages (PUB-001: every scope item names its EN/ES pages or why none; the check fails on a missing page and, under ZPLC_RELEASE_GATE=1, on a documentation gap; stale docs fixed: 64-bit shift literals, Ladder bit-string initial values, NOT of an untyped literal, the plant parts; written by Antigravity, verified and rechecked) |
| `d28a664e6` | chore(learn): raise the versions of the four lessons whose readings and texts changed (plan-crs: every changed package raises its version) |
| `d879c0979` | chore(learn): regenerate the shared lesson files after the module 12 and 13 first-lesson readings (T6-M12a, T6-M13a) |
| `5bb50abd2` | merge: feat/crs-t6-m13a (course T6 readings; reviewed by the Opus course reviewer, blockers rechecked) |
| `c15e8e170` | merge: feat/crs-t6-m12a (course T6 readings; reviewed by the Opus course reviewer, blockers rechecked) |
| `14595d9e4` | merge: fix/force-release-faceplate-state (a released force leaves no record under any spelling, the Live I/O panel finds a force by path then by address, and it follows the plant session's run state like the status bar; on a board the device always released; verified and rechecked) |
| `a2a76eee5` | merge: fix/review-copies-plant-files (the review of an Assistant change copies the project's scene.json and plant-map.json, so a plant project's change can be accepted; guards at parity with src; written by Antigravity, verified) |
| `5ab3a16a3` | merge: fix/u3-p7-watch-row-null (U3-P7: the Watch-row journey waits for the value cell, which renders after the first poll; a test race, not a product defect; verified) |
| `ed5d2ad2f` | merge: fix/c10-not-untyped-literal (C10: NOT of an untyped integer literal takes the operand width like AND, OR and XOR; ROL and ROR of an untyped literal pinned and documented as a known limit; bytecode of 1340 projects, files and docs blocks and the 43 traces unchanged; verified) |
| `f7d8e20d0` | merge: feat/zplc-mcp-in-installer (C6: the installer carries zplc-mcp on the three systems, signed with the macOS bundle and checked by the packaged-content smoke; not offered from resources that do not outlive the app; the separate download stays; verified and rechecked) |
| `20ee3f003` | merge: ci/nightly-journey-shards (C11: 8 Windows and 6 macOS journey shards with one platform time factor and a per-journey cap; 35 and 53 on Windows and macOS, VIS-002 and VIS-016 on macOS are visible not-measured skips; verified) |
| `5f9f47fc1` | docs(scope): the C6 and C11 rows use a known state |
| `7a698f1de` | docs(scope): U3, the course, C6, C11, the nightly defects and the UXV and PUB threads as they stand on 2026-11-28 |
| `29850bff9` | merge: feat/u3-p6-navigator-plant (U3-P6: the navigator shows a Plant group, or offers Add a plant with the empty floor and every shipped scene; journeys U3-P6 and U3-P2 PASS) |
| `febcc02a9` | merge: feat/reflect-gating (Reflect is listed but locked, with what opens it, until the lesson passes or the solution is shown; found by its stage key; CRS-017 unchanged) |
| `e3528db02` | merge: feat/u3-p8-plant-io-mode (U3-P8: plant I/O mode drives the board link only after a person confirms; every ending exits the board; the state, mirroring and latency show in the rail; BENCH-2.1 steps for the owner; verified and rechecked, fakeBoard only) |
| `c5ec8947d` | test(learn): wrap the reading-page helper comment to the line limit |
| `784ed52c6` | merge: feat/aix-trace-default-changes (trace_get answers in mode changes by default; mode full is the 2.0 trace and takes no options; breaking change recorded under Unreleased; verified and rechecked) |
| `77f50edf6` | merge: fix/geometry-cache-growth (the plant renderer frees geometry no mesh holds, so the cache stops growing as an axis moves; trace and pixels identical; verified) |
| `300575301` | merge: feat/hide-last-hint (with solutions hidden the last hint is hidden in the Guide, the assistant context and zplc://lesson/current, by one shared rule; CRS-017) |
| `8a462717a` | merge: feat/u3-p7-faceplate (U3-P7: one owner per input - the faceplate and the Watch row mark what the running plant feeds, by the program each row resolves to; the Trace panel shows outputs only; verified and rechecked, journeys and smoke:desktop PASS) |
| `688866ebb` | merge: feat/windows-comm-known-limit (the simulator's Modbus, MQTT, loopback and device link are a known limit on Windows in 2.1.0: said in the three lessons, the install page, the comm and runtime pages and the release notes) |
| `276c753c4` | merge: feat/u3-p3-part-inspector (U3-P3: the Inspector edits the selected part, refuses a value out of range at its field, and is disabled while the plant runs; verified and rechecked, journey U3-P3 PASS) |
| `d604ebf71` | merge: fix/shl-013-new-function (a new object is born with its skeleton in one write, so its tab never shows the empty template; SHL-013 6/6 PASS alone) |
| `3bf3fdf9c` | docs(specs): C9 is done and the c10 sheet is approved; E3 is unblocked |
| `d67041d05` | merge: fix/windows-wave3 (Windows: POSIX keys and paths in five tests, the execute bit gated off Windows, a missing runtime fails CI before the loopback skip, child processes counted on Windows) |
| `24de2dd26` | fix(ide): display settings look the document up at each change, and the VIS-016 fixture check gets a 30 s budget |
| `0bd9def2e` | test(ide): a settings change after the document is gone throws nothing (the shard-1 'document is not defined' failure) |
| `11a3b9e95` | merge: feat/u3-p2-plant-activity (U3-P2: the Plant activity shows the catalogue, the signal list and the scenes; a scene pick is taken once by the panel it is for; verified, journeys U3-P2 and the plant journeys PASS) |
| `52f03148b` | merge: feat/u3-g2-check-one-action (U3-G2: Check is one action from the Guide, saving per the preference and never opening Tests; scene lessons graded on their plant fact; verified, journeys U3-G2, U3-G1 PASS) |
| `8814e0f72` | test(ide): the F12 rule checks the keyed editor actions, and the Assistant endpoint example is a listed inert host (LRN-030) |
| `9b71b53cc` | merge: feat/aix-u14-eval-set (AIX-U14a: a fixed 15-task evaluation set that checks itself, and owner-launched Claude Code and Assistant run scripts with a dry mode; no model is called by CI) |
| `11dc62255` | chore(docs): the five generated format reference pages are written whole by their generator, so prettier leaves them alone |
| `68be9e986` | merge: feat/aix-u13-docs (AIX-U13: rule 8 states the private-simulation boundary; format reference pages; the MCP, Assistant and privacy pages describe 2.1, in English and Spanish) |
| `5d44dc1cf` | merge: feat/u3-g6-first-use (U3-G6: a first blink in at most three actions, counted by a journey; the panels name their next action once, then a quiet empty state; journeys U3-G6, 13, 57 PASS) |
| `091ade2aa` | docs(specs): scope rows for NOT on 64-bit literals and a suspected wrong value of NOT on an untyped literal |
| `a8acfe186` | merge: fix/not-64bit-literal (a 64-bit typed literal compiles as the operand of NOT, function and operator; values checked on the native runtime) |
| `a77c2e3e0` | docs(specs): scope rows for the 64-bit shift literals, Ladder bit-string initial values and the U3 merges |
| `0547f1f3b` | merge: fix/ld-bitstring-initial-values (Ladder BYTE, WORD, DWORD and LWORD locals take a checked initial value; verified) |
| `36556a4f0` | merge: fix/shift-64bit-literal (64-bit typed literals compile as the IN of SHL, SHR, ROL, ROR, ABS, NEG and the 64-bit conversions; values checked on the native runtime; verified) |
| `41cad1567` | merge: feat/e1-followups (E1 state and colour rules unit-tested; every stateful kind gets real-window evidence; inductive and capacitive sensors draw a target field when they detect) |
| `9735e0b8f` | merge: fix/problems-earlier-build (Problems says when its results are from an earlier build; Antigravity unit, reviewed) |
| `0ea182c5a` | merge: fix/debug-session-stale (debug answers say when the compiled sources changed; Antigravity unit, verified) |
| `162a67d8f` | merge: fix/journeys-status-details (journeys read the status details only when the dialog is truly shown; anti-throttling flags; select fallback on macOS) |
| `8021cf68f` | merge: feat/aix-u12-mcp-connection (AIX-U12: one-action MCP connection for Claude Code, Cursor and VS Code, with a self-check) |
| `dd02c20a2` | merge: feat/aix-u10-assistant-context (AIX-U10: bounded assistant context with the lesson, key-free loopback, connection test, exact endpoint allow-list) |
| `311a9d2f9` | merge: fix/browser-editor-waits (browser editor tests wait until the editor settles on slower runners) |
| `4740a6965` | docs(specs): scope lists E1 as done |
| `9f0b89e61` | merge: feat/plant-e1 (E1: real-window state and colour checks for the 21 scenes; the numeric display draws its decimals) |
| `182c863bb` | docs(release-notes): the 2.1.0 note is an admonition, so the 2.0.0 sections stay under the 2.0.0 title |
| `f89a38f22` | merge: feat/pub-005-docs-deploy (PUB-005: docs publish on release; docs-only dispatch from a ref that descends from the published tag) |
| `23f5f0edf` | merge: feat/aix-u9-debug-session (AIX-U9: private simulation debugger, six debug tools, two sessions, 300 s idle) |
| `fb5198846` | merge: fix/mac-casefs-realcore-timeouts (case-insensitive file systems and real-core timeouts on macOS runners) |
| `31380633f` | merge: fix/win-paths-platform-gates (Windows test assumptions: native realpath, separators, TEMP, file URLs, per-platform registration) |
| `ab57e002b` | merge: fix/course-close-round (course close: no fix before the last hint in any lesson; frozen marks from the starters) |
| `9edb735f9` | ci: check out text files with LF on every platform; the CRLF conformance case stays byte for byte |
| `a18bfc407` | merge: fix/course-text-sweep (Edit stages name the Check control; programa inicial; neutral Spanish; interlock hint) |
| `865db2640` | test(plant): the 21-scene control station check has a timeout for building 21 real cores |
| `769a1316a` | merge: fix/win-native-refusal-timeouts (runtime refusals awaited before asserting: Bun on Windows never settles expect().rejects on a child pipe) |
| `ffee390a9` | merge: feat/course-col1-m5-12 (course column 1, modules 0-12: worked examples use another machine and shape and leave a decision to the practice; plant text items; neutral Spanish) |
| `3077cd85a` | merge: feat/aix-u6-workspace-write (AIX-U6: workspace_check_write and workspace_write, confined, validated before writing, atomic; device names refused) |
| `95b946c00` | merge: fix/win-stdio-event-read (Windows stdin wakes on data through a reader thread instead of polling every timer tick; nightly 45906455314: no plant timeouts, 200 requests in 30 ms) |
| `d488a850a` | fix(ide): the external-change prompt says that keeping your version replaces the file on disk at the next save (AIX-012) |
| `4831bf4fe` | merge: feat/aix-u7-external-edits (AIX-U7: Studio follows external edits with What changed and Restore; plant view reloads; conflicts for unsaved settings and an open Scene Editor) |
| `e73397596` | style(ld): the operand literal pattern stays within the line limit (VF-017) |
| `51c5ee3ff` | merge: fix/ci-wave2 (root devDependencies in the IDE test install, Electron path from path.txt, macOS real-core timeouts, platform-only tests registered per platform) |
| `fb0d4eb39` | docs(specs): the L7 course support notes that Ladder boxes call the shifts since LNG-030 |
| `054fca14c` | fix(ld): a typed literal in another base, such as BYTE#16#81, is an operand (LNG-030) |
| `b05434d78` | merge: fix/journeys-after-outline (journeys press Practice on the reading page; Ladder palette groups keep names whole; Ladder teaches the shifts) |
| `9d7ac6f25` | docs(changelog): MCP replies carry audit and answer a wrong name with the valid ones (AIX-015) |
| `88cea8ef3` | merge: fix/aix-u5-followup (AIX checkpoint 1: REAL changes count, pages cut to fit, wrong ids answered with valid ones, scenario_run keeps its 2.0 envelope, audit beside execution) |
| `de4289022` | merge: fix/course-col2-leaks (course column 2 and the 11 answer leaks: symptom, not fix; first hint says where; full answer last) |
| `20e27be6b` | test(ide): the desktop smoke source check follows the language control assertion |
| `1cc6140ed` | docs(specs): scope lists C10 as done and unblocks E1 and E3 |
| `ad87d915d` | merge: feat/plant-c10 (C10: gantry grip, three-axis portal, stacker crane in its rack, controls beside the plant, sensor-kind capture scene) |
| `409bb16b7` | merge: feat/aix-u8-debug-map (AIX-U8: element-to-PC map for ST, IL, FBD, LD and SFC; bytecode identity guard) |
| `64ee09524` | docs(specs): scope marks every compiler function in FBD and Ladder as done, and stores the section sign as UTF-8 |
| `82e07c2bc` | merge: feat/lng-3-palette (U-LNG-3: the FBD and Ladder palettes list every compiler function, conversions in one group) |
| `8d0f0517f` | docs(changelog): the agent-sized trace_get answers (AIX-U5) |
| `85b50c9c3` | merge: feat/lng-4-docs (U-LNG-4: docs say FBD and Ladder call every compiler function; known limits) |
| `a7482f7bf` | merge: fix/preferences-shortcut (Ctrl+, and Cmd+, open Preferences from the renderer) |
| `63229bd3a` | merge: feat/aix-u5-trace (AIX-U5: agent-sized trace_get with changes, window and summary; 16 MiB cap; watched-signal sidecar) |
| `22e8f765b` | merge: feat/lng-2-ld-core (U-LNG-2: Ladder places every compiler function; STRING literals follow the lexer; MUX bounded at 8; FBD TIME text checked) |
| `841a49158` | docs(specs): scope records the renderer geometry cache growth as a pre-existing defect |
| `c2d3c13d5` | merge: fix/smoke-desktop-learn-language (the desktop smoke checks that Learn follows the application language, with a keyboard path to it) |
| `6a93f4a0f` | docs(specs): the sensor kinds row names only its commits (FRZ-001) |
| `9dbc8d3e8` | docs(specs): scope lists the three pre-existing compiler and Ladder defects with their class, and the sensor kinds as done |
| `271f11c8e` | merge: feat/plant-sensor-kinds (sensor kind field in the core catalogue, outside the trace; five distinct bodies, every pair >= 0.31% of the sheet cell; verified) |
| `a48312679` | merge: feat/aix-u4-mcp-read (AIX-U4: MCP read tools, resources, self-check; one shared hide-solutions reader; verified) |
| `820376f38` | merge: docs/followups-2026-11-26 (Windows firmware build and device link docs, screens.md, P2/P6 text, source-parsers reads SCENARIO_KINDS) |
| `9cdaeb9f7` | test(ai): the format checks follow D-37: every palette block compiles with inputs of its own types (AIX-013) |
| `bd5da0378` | merge: feat/lng-1-fbd-core (U-LNG-1: FBD places every compiler function; golden byte-identical, traces unchanged; verified) |
| `b1cc6d715` | merge: fix/ci-vf023-studio-vertical (platform-only native tests registered only on their platform; the studio vertical smoke reaches the lesson through the Guide) |
| `0b61a0af2` | merge: fix/win-acl-phase2 (Windows ACL assertion for the session, recent-projects and recovery files; docs EN/ES; owner decision 7) |
| `32b0b8ec4` | merge: feat/aix-u2-diagnostics (AIX-U1 canonical format modules + AIX-U2 located diagnostics; verified) |
| `7e68fd682` | merge: fix/uxf1-truncation-tooltips (cut task and rung comment text readable on hover and focus; journeys PASS alone) |
| `30a6366ab` | merge: feat/u3-p1-edit-session (U3-P1: one plant edit session, a toolbar with only plant things; verified, 7 plant journeys PASS alone) |
| `d336df919` | merge: fix/learn-component-tests-after-readings (Learn content tests follow the readings; module 4 fault cases without the fix) |
| `d74f06f26` | merge: fix/plt017-trace-under-load (PLT-017 test timeout like the other real-core tests; trace proven deterministic) |
| `ca624dfc4` | merge: feat/u3-g3-outline (the open-route test picks its lesson at run time) |
| `7e13865c5` | chore(learn): regenerate the shared lesson files after the T1 didactics rules |
| `50c797ab3` | merge: fix/win-native-stdio (verified) |
| `7f9fd4ffc` | merge: fix/uxf3-high-contrast-i18n (verified) |
| `7b0900ef1` | merge: fix/uxf2-welcome-catalogue-es (verified) |
| `4087f831a` | merge: fix/win-mac-aiprovider-tests (verified) |
| `f4759c9e8` | merge: fix/mac-firmware-build (verified) |
| `8fffb2e00` | merge: feat/course-t1-didactics (verified) |
| `144b3a468` | merge: feat/u3-g3-outline (verified) |
| `19902edda` | merge: docs/lng-functions-plan (S-23, D-37, LNG-029, LNG-030 and the one-page plan; verified) |
| `7a7132772` | chore(learn): regenerate the shared lesson files after the module 0-1 readings |
| `c83b0ca0c` | merge: feat/course-m01 (modules 0-1 readings at the pilot standard; verified) |
| `609b96f8a` | merge: fix/screens-inventory-typecheck (the moved test's imports) |
| `dc79cc5f5` | docs(specs): screens.md names where its check lives now (UXV-001) |
| `3474d1f14` | merge: fix/screens-inventory-typecheck (typecheck exits 0 again; the inventory test lives with the shell tests) |
| `d571467fa` | chore(learn): regenerate the shared lesson files after the Ladder readings of modules 1-4 |
| `05ee4737c` | merge: feat/u3-g5b (verified) |
| `e24b08cef` | merge: feat/course-ld2 (verified) |
| `0ac7ec934` | merge: feat/course-ld1 (verified) |
| `0bf3b5d3f` | chore(learn): regenerate the lesson index, didactics baseline and table, course and hardware pages, and requirement evidence after the module 2-4 readings |
| `d78228006` | merge: test/r07-fence-pin (verified) |
| `2ba4049f1` | merge: feat/aix-u3-context (verified) |
| `483b084c7` | merge: feat/course-m4 (verified) |
| `94258ced1` | merge: feat/course-m3 (verified) |
| `d31129b43` | merge: feat/course-m2b (verified) |
| `3a894830b` | merge: feat/course-m2a (verified) |
| `ca99e3037` | merge: feat/plant-c9-flow-views (C9-3: remover pairs with the emitter, joined blade and aligner, first view capped at 62 degrees, one camera per part; verified, VIS-002 journey PASS alone) |
| `0f8ecb2ca` | merge: docs/s14-uxv-pub (UXV-001 inventory of Studio's surfaces with its check; PUB-005 proposal for the owner) |
| `29cfefcd8` | docs(specs): the scope list names the merged AIX plan and its stop |
| `11da14053` | merge: docs/s14-aix-plan (the AIX-011..015 plan, corrected after the 2026-11-26 review; owner stop) |
| `0adb1e581` | merge: feat/plant-c9-machines (C9-2 S3-02/05/06/07: manipulator grippers/rails, CNC machining centre, stacker crane) |
| `09cac70ff` | merge: feat/plant-c9-states (C9-1 S3-01/03/04: asymmetric turntable marks and scene-scale lamps on potentiometer, scale, limit switch) |
| `9431942b8` | fix(learn): replace comma expression in walkReading to satisfy lint:ide and update scope CI row |
| `19418c0b9` | docs(specs): update handoff models and scope CI/Windows status after takeover |
| `9bc3b14ab` | docs(specs): the scope list after the owner's answers of 2026-11-25 (stop 3 in part, C9, course pilot approved, decisions 3 to 8) |
| `420ff8ed0` | merge: feat/course-step2 (course step 2: didactic standard, plan-crs, image-pair rule, three pilot lessons — approved by the owner 2026-11-25) |
| `57b4d50d4` | merge: docs/u3-g7 (protocol and record for the owner's first-use sessions, GDE-013) |
| `2b1c6dfdb` | merge: fix/save-change-during-write (a save is not refused because the store updated the file during the write) |
| `27f00284a` | merge: fix/ci-shard3-tests-view (surfaces.test.ts puts the Tests view back for the files after it) |
| `da50113a5` | merge: fix/macos-fbd-selection (FBD browser tests select blocks with the click that waits for the block to stop moving) |
| `0f47e67a0` | merge: feat/u3-g1b (U3-G1b: files and record disclosure, closed board section, next lesson, the Guide's journey) |
| `07968804a` | merge: docs/s14-journeys (JRN-001: the five journeys against the documentation as it is) |
| `9f67e7ce9` | merge: fix/win-workspace-diagnostics (workspace tests build their situations in ways Windows allows) |
