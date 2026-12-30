# Review: AI, second look

**Area**: AI (spec 014, section 7). **Date**: 2026-12-30. **Reviewer**: outside the run (REV-001). First look: `reviews/ai.md` (2026-11-24, AI-01 to AI-22).
**Source**: `feat/plant-simulation` at `78f00e36c`, server and runtime built and run from that source on Linux x64.
**Evidence level**: host. Nothing here is evidence of a board, of the packaged application or of a real model.

## 1. Answer

**An agent does over MCP what the owner asked for, and the boundary holds.** In November the server could only read. Today, acting as an agent and with no file tool of my own:

- I finished the Ladder starter of the first plant lesson in one attempt.
- From a project that only blinked a lamp, I made a scene with a tank, a program in Sequential Function Chart, its plant map, its scenario and its task, and the scenario passed. The server refused four attempts first, each for a true reason. Three of the four messages were enough to correct it; one was not (AI-23).
- I stopped at a rung of a Ladder program, read its variables before and after the coil, and went on.

**There is no blocker that an agent can close.** What stays open is the owner's step: a run of the 15 tasks with a real model (AI-13, JRN-007).

## 2. Method

| Step | What was done |
|---|---|
| Server | `bun run src/mcp/index.ts --workspace <folder>`, with the `zplc_runtime` built from the same source |
| Client | A script that writes JSON-RPC to its standard input (`scripts/mcp/mcp.mjs`) |
| Journey 5 | On the Ladder starter of `plant-belt-to-sensor`; on a copy of `blinky_st` grown to a tank station; on the lesson folder with `--user-data`, with the classroom setting missing, on and off |
| Debugging | Breakpoints, steps, inputs and reads in Ladder and in a chart, and the wrong names of each |
| Sweep | `scenario_run` and `trace_get` on the 267 projects that ship with a scenario |
| Boundary | Six forbidden paths, a symbolic link, two credentials, a file of 3 MB, four physical tools asked by name, a source address with `..`, four older revisions of the protocol |
| Tests | `bun test electron/aiProvider src/ai src/mcp/server.test.ts src/mcp/deviceLink.test.ts` and `bun test tools/ai-eval` |
| Assistant | Its tests, its text for the model and its page read; its window seen in the captures of the final visual run |

**Not checked:** a real model, a real client product, the standalone `zplc-mcp`, Windows, macOS, and the Assistant used by hand in the window.

## 3. Measures

| Measure | November | Today |
|---|---|---|
| Solutions of the plant lessons whose trace can be read | 10 of 43 | **43 of 43**; over all the projects, 140 of 140 |
| Size of that answer | 102 to 426 KB | median 7 KB, largest 52 KB |
| Starters that fail and say why (signal, expected, observed) | 0 of 3 | **125 of 127**. The other two are the lesson where the person builds the scene, and the answer says that the scene does not bind |
| Tools that write | 0 | 1, with its check |
| Parameters described | 0 of 10 | 50 of 50 |
| Older handshakes accepted | 0 of 3 | 4 of 4 (2024-11-05 to 2025-11-25) |
| Wrong starts that say the same line | 5 of 5 | 0 of 5 |
| A run that passes, in bytes of the answer | about 1,000 | 1,840 |
| Forbidden writes that got through | | **0 of 10** |
| Physical tools asked by name | | 4 of 4 refused with the boundary |
| Tests | | 194 and 23, no failure |

In the lesson: with the setting missing or on, the write is refused and the last hint is not given; with it off, the program is written and the scenario passes. The answer says each time that only **Check** passes a lesson.

## 4. Findings

| Id | Severity | Finding | Measure | Place |
|---|---|---|---|---|
| **AI-23** | visible | **Two refusals blame the wrong file.** (a) A plant map that names a program with no task answers `plant-map.json: Invalid test scenario: unknown signal Fill.Start`. It does not say that no task runs `Fill.sfc.json`, which is the cause, nor give the valid names. (b) An expectation written wrong in the scenario is reported in `plant-map.json`, although the message is about `expectations[3]`. Every other refusal names the file, the place and the values, so an agent trusts it and corrects the map. | 2 of the 4 refusals of the walk; `walk6.mjs` | `src/learn/sceneRun.ts:54`: `sceneBindingProblem` always names the map (used at `src/cli/toolApi.ts:1484` and `src/learn/lessonCheck.ts:169`). (a) add the cause and `validValues`; (b) use the file of the scenario when the message is about the scenario |
| **AI-24** | visible | The MCP reference leaves out 14 inputs of 12 tools. | It is DC-04 of `documentacion.md` | `tools/docs/source-parsers.ts:307` |
| **AI-25** | later | `trace_get` of a scenario that fails answers the whole trace and marks the answer as an error (`ok: false`, `isError: true`). The tool did what it was asked. A client may show it as a failure of the tool. Its `assertions` say that a check failed and not what was expected and observed, which `scenario_run` does say. | 126 of 127 starters | `src/mcp/traceView.ts:271`, `:324` (`ok: replay.ok`) |
| **AI-26** | later | The scene format gives the names of the settings of each part and not their type, range, unit or default. An agent finds them by being refused. | 35 lists of names | `zplc://formats/scene`, `acceptedValues` |
| **AI-27** | later | For a part with no settings the message ends in the air: `unknown setting "colour" for part "indicator-light"; it has: `. Two other messages of the same kind say `none`. | 1 | `src/i18n/catalog/plantEditor.ts:28`, and where `{known}` is filled |
| **AI-28** | later | The instructions ask the agent to give each new program a task, and a project with two tasks takes no breakpoint. The message is clear and the limit is documented for people. The instructions of the server do not mention it. | `dbg.mjs` | `src/mcp/resources.ts:74` |
| **AI-29** | later | **Explain this failure** sends the check that failed and no other value of the run. The page says so. The changes of the trace around that moment are what `trace_get` already gives an agent, and they would let the Assistant answer from evidence. | read | `docs/docs/ide/ai-privacy.md`, "Explain a failed plant scenario" |

## 5. The findings of November

| State | Findings |
|---|---|
| Closed, measured again here | AI-01, AI-02, AI-03, AI-04, AI-05, AI-06, AI-07, AI-08, AI-09, AI-10, AI-22 |
| Closed, read here with their tests passing | AI-11, AI-14, AI-15 (in part, see AI-29), AI-16, AI-17, AI-18, AI-20, AI-21 |
| As it was | AI-12: the envelope stays, and its fields are now marked as deprecated. AI-19: one answer, 30 s, no streaming (`electron/aiProvider.ts:913`, `:956`); only the run of AI-13 can say if that is enough for a Ladder program |
| Open, the owner's | **AI-13**: no run with a real model is recorded. The scripts and the 15 tasks are ready, and their own check passes |

## 6. Reproduce

`scripts/mcp/`. In the scripts, replace the path of the reviewer's copy by a worktree at the source above with `bun install` and `bun run build:compiler && bun run build:runtime` done, and copy the projects the scripts name into `ws/`.
`probe.mjs` lists tools and inputs; `walk1.mjs` and `walk2.mjs` are the Ladder lesson; `walk5.mjs` and `walk6.mjs` the tank station (the file kept is the last attempt; the first ones had two programs in one task, an output already in use, and an exact number for a real fact);
`les.mjs zplc-learn-policy.v1.json` the lesson with the classroom setting; `bound.mjs` the boundary; `legacy.mjs` the handshakes; `sweep.mjs` the 267 projects, with its result in `sweep.json`.

## State, by the run that corrected them (2026-12-30)

Each finding was reproduced in the code before it was corrected. The corrections of train 33 (#56) were read by another run.

| Finding | State |
| --- | --- |
| AI-23 | corrected, 1eb49d0e0 and 15d5b6040: the message says that no program of that name runs in a task, the diagnostic has the accepted values, and a wrong scenario is reported in the scenario |
| AI-24 | it is DC-04 |
| AI-25 to AI-29 | left to 2.2: `ideas-2-2.md`, by the owner's order of 2026-12-30 ("later" findings do not enter 2.1) |
| AI-13 | open, the owner's: a run of the 15 tasks with a real model |
