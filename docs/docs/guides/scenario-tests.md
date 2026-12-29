---
slug: /guides/scenario-tests
id: scenario-tests
title: Write and run scenario tests
sidebar_label: Scenario tests
description: 'Check what a program does with a scripted scenario: write the file, run it in ZPLC or from the command line, and read the result.'
tags: [how-to, tests, scenarios, simulation]
---

# Write and run scenario tests

A scenario sets inputs at chosen times, lets your program run on the simulator's virtual clock and checks what the outputs do. Write one to say what a program must do, and to learn when a change breaks it.

:::note What a scenario proves
A scenario runs your program on the native simulator with a virtual clock. It is a host result: it says what the logic does, not how a board behaves, and it checks only the signals you name.
:::

## 1. The program

Take a start and stop latch. `Run` comes on when `Start` is pressed, stays on after `Start` is released, and goes off when `Stop` is pressed.

```st runnable expect="Run=FALSE" scans=5 scan_ms=10
PROGRAM Pump
VAR_INPUT
    Start AT %I0.0 : BOOL;
    Stop AT %I0.1 : BOOL;
END_VAR
VAR_OUTPUT
    Run AT %Q0.0 : BOOL;
END_VAR

Run := (Start OR Run) AND NOT Stop;
END_PROGRAM
```

The inputs sit at input addresses because a scenario writes inputs into the process image, where the program reads them. With nothing set, `Run` stays `FALSE`. The scenario sets the inputs.

## 2. The scenario

A scenario is a JSON file in the `tests` folder of the project, named `<name>.scenario.json`. **New test**, in the **Tests** view, writes a first one for you to change. A signal is written `Program.variable`, here `Pump.Start`.

```json zplc-scenario
{
  "schemaVersion": 1,
  "id": "PumpLatch",
  "tickMs": 10,
  "durationMs": 300,
  "events": [
    { "atMs": 50, "set": { "Pump.Start": true } },
    { "atMs": 100, "set": { "Pump.Start": false } },
    { "atMs": 200, "set": { "Pump.Stop": true } }
  ],
  "expectations": [
    { "kind": "FOR", "fromMs": 0, "forMs": 40, "condition": { "Pump.Run": false } },
    { "kind": "WITHIN", "fromMs": 50, "withinMs": 20, "condition": { "Pump.Run": true } },
    { "kind": "FOR", "fromMs": 110, "forMs": 80, "condition": { "Pump.Run": true } },
    { "kind": "WITHIN", "fromMs": 200, "withinMs": 20, "condition": { "Pump.Run": false } }
  ]
}
```

- `tickMs` is the simulated time of one cycle. `durationMs` is a multiple of it.
- Each event writes BOOL inputs at a time that is a multiple of `tickMs`.
- Each expectation has a kind (`AT`, `FOR`, `WITHIN`, `NEVER` and the others in the [scenario file format](../reference/scenario-file.md)), a time window, and the output values the signals must hold.

The documentation check runs this scenario against the program above, so it is a scenario that passes.

## 3. Run it

**In ZPLC**, choose **Tests** in the activity rail and press **Run all**, or **Run** on the row of one test. The **Test results** tab opens with the verdict in one sentence, such as "1 of 1 tests passed", then the failed tests: for each failed expectation its time, the value expected and the value observed, with links to the scenario step and to that time in the trace. A program that stops with a fault during the test, such as a division by zero, is reported with the cause, the program and the line. The full record of the run is behind **Details**, and [Tests and test results](../ide/tests.md) explains every part. A test runs in a simulator of its own: it leaves the program you are running alone, and your forces do not reach it ([Force a value](./force-values.md)).

![The Test results tab after a run, with its verdict and the Simulation result badge](/img/screens/guide-scenario-tests.png)

**From a terminal**, with the command line of the project (build the runtime once with `bun run setup`):

```bash
bun run simulate path/to/your/project
```

It runs every scenario of the project headless, prints `test passed` or `Test execution failed [SCENARIO_ASSERTION_FAILED]`, and exits with 0 on a pass and 1 on a failure. Add `--json` to read each expectation that failed, with the value expected and the value observed. To run one scenario by its `id`, use `zplc-cli scenario-run <workspace> <scenario-id>`. The [command line reference](../reference/cli.md) lists every option.

## 4. Make it useful

- **State what must never happen** with `NEVER`. For two outputs that must not be on together, assert it. The **Interlocks** view of the Tests activity lists each pair you declared under `safety.incompatibleOutputs` as covered or not, from your `NEVER` expectations.
- **Check an edge** with `RISING` and `FALLING` when the moment matters more than the level.
- **Use a plant model** (`motor-v1`, `conveyor-v1`, `tank-v1`, `pedestrian-v1`) when the program needs feedback from the process. The model drives the program's inputs from its outputs, and it requires `tickMs` 10.
- **Count in a plant scene.** A scenario that runs a plant scene may state a number for a plant fact: an exact whole number for a count (`"fact:delivered:Bin": 5`), or an inclusive range for a measure (`"fact:level:Tank": { "min": 0.4, "max": 0.6 }`, either bound alone is allowed). A numeric output or local variable of the program takes the same two forms: an exact whole number for an integer variable and an inclusive range for a real one. A number on a measure, a range on a count, and a number on a boolean signal or fact are refused with a message that names the line. Every other condition stays `true` or `false`.
- **Keep scenarios short.** A scenario holds at most 256 events and 256 expectations, and the files of a project are bounded. The limits are in the reference.

## What is verified, and what is not

| Part                                                                                                       | Verified                                              | Level |
| ---------------------------------------------------------------------------------------------------------- | ----------------------------------------------------- | ----- |
| The scenario above passes against the program above, and the check fails when an expectation does not hold | The documentation check runs it on the native runtime | Host  |
| The scenario reader refuses a malformed file and enforces its limits                                       | Unit tests of the test engine                         | Host  |
| The real scan time of a board, a physical input, a safety validation                                       | Not tested                                            | None  |

A passing scenario means the logic did what you wrote on the virtual clock. Read [Safety and limitations](../safety-and-limitations.md) before you rely on it.

## See also

- [Scenario file format](../reference/scenario-file.md): every field, expectation kind and limit.
- [Blink without hardware](../tutorials/blink-without-hardware.md): the same test in a first project.
- [Learn](../learn/index.md): lessons graded by a scenario.
