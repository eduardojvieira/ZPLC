---
slug: /tutorials/blink-without-hardware
id: blink-without-hardware
title: Blink without hardware
sidebar_label: Blink without hardware
description: 'From a fresh install of ZPLC to a toggling simulated output and a passing scenario test, with no board.'
tags: [tutorial, simulation, structured-text]
---

# Blink without hardware

In about ten minutes you will copy a small Structured Text program, build it, run it in the simulator and watch an
output switch on and off every half second. Then you will run the scenario test that comes with it, break the program on
purpose and see the test fail. You need no PLC and no board: everything happens on your computer.

:::note Before you start
You need ZPLC installed. If you have not done that, follow [Install ZPLC](../getting-started/install.md) first.
:::

## What you will do

1. Start ZPLC and find the example.
2. Copy the example into an empty folder.
3. Read the program.
4. Build it.
5. Run the program in the simulator.
6. Watch the output `LED_Output` change.
7. Run the scenario test of the project.

## 1. Start ZPLC

Open ZPLC. The Welcome screen offers **Open project**, **New project** and **Learn**, and under **Examples** a list of
example projects grouped by what they teach. **Blinky (structured text)** is in the group **Language tour**.

![The Welcome screen of ZPLC, scrolled to the group Language tour, which holds Blinky (structured text)](/img/tutorials/blink-1-welcome.png)

## 2. Copy the example

1. Under **Examples**, in the group **Language tour**, choose **Blinky (structured text)**.
2. Choose an empty folder as the destination. ZPLC copies the example there and opens it. If a file with the same name is
   already in the folder, the copy stops and writes nothing.

The folder holds three things: `zplc.json`, the project (its target, its task and its program); `src/main.st`, the
program; and `tests/blinky-st.scenario.json`, the scenario test.

![The project Blinky just copied: its objects in the Project view, with the program open in the editor](/img/tutorials/blink-copied.png)

## 3. Read the program

The program is already open in the editor. If you closed it, open it from the **Project** view: choose **Files**, then
`src` and `main.st`.

![The program Blinky open in the editor of ZPLC](/img/tutorials/blink-2-program.png)

Without its comments, the program is this:

```st runnable expect="LED_Output=TRUE" scans=75 scan_ms=10
PROGRAM Blinky
VAR
    BlinkTimer : TON;
    LedState : BOOL := FALSE;
END_VAR

VAR_OUTPUT
    LED_Output AT %Q0.0 : BOOL;
END_VAR

BlinkTimer(IN := TRUE, PT := T#500ms);

IF BlinkTimer.Q THEN
    LedState := NOT LedState;
    BlinkTimer(IN := FALSE, PT := T#500ms);
END_IF;

LED_Output := LedState;
END_PROGRAM
```

A timer of type `TON` counts 500 ms while its input `IN` is TRUE. When it is done, `BlinkTimer.Q` is TRUE for one scan:
the program flips `LedState` and restarts the timer. `LED_Output` is the variable placed at the output address `%Q0.0`,
and it follows `LedState`. The documentation check compiles this program and runs it on the simulator's virtual clock:
after 75 scans of 10 ms, 750 ms, `LED_Output` is TRUE.

## 4. Build it

1. Open the **Build** menu of the toolbar and choose **Compile** (Ctrl+B, or Cmd+B on macOS).
2. Look at the **Output** tab of the bottom panel. It says `Built the project: 302 bytes`, with the size of the
   code and the number of tasks, and a notification says **Build succeeded**. The **Problems** tab lists nothing.

![The Output tab after the build, with the size of the program, and the notification Build succeeded](/img/tutorials/blink-3-built.png)

If the build fails, **Problems** lists each error with its line and column.

## 5. Run it in the simulator

1. In the command bar, check that the target selector says **Simulation**.
2. Press **Run** (F5). ZPLC saves the project, builds it if the build is out of date, starts the simulator that is
   bundled with the application and runs the program. A simulation needs no **Connect**.

The status line shows **Running** and the scan interval, 10 ms; its **Details** button shows the count of cycles. The simulator is the runtime of ZPLC built for your
computer. It runs your program on a timer, and it does not model the electrical side of a board or its real timing.

![The toolbar and status line with the simulation running the program](/img/tutorials/blink-running.png)

## 6. Watch the output change

1. Open the **Watch** tab. It begins with **Live I/O**, the inputs and outputs of the running program, and the Watch table
   is below it. Press **+** (**Add to watch**) in the table, type `LED_Output` and press **Add**.
2. Look at the **Value** column. It changes between `TRUE` and `FALSE` about every half second.

![The Watch tab with LED_Output TRUE while the program runs](/img/tutorials/blink-4-output-true.png)

![The same table half a second later, with LED_Output FALSE](/img/tutorials/blink-5-output-false.png)

If the Watch table is cut off, drag the divider above the bottom panel upward. Press **Stop** (Shift+F5) when you have
seen it change.

## 7. Run the scenario test

A scenario is a short script that sets inputs, lets the program run for a fixed time and checks the outputs. This one
sets no input: it checks that the output is off for the first 490 ms, on until 1000 ms, off again, and so on for 2.1
seconds of simulated time. The [scenario file format](../reference/scenario-file.md) lists every field.

1. Open the **Test results** tab. The run takes the open project: there is no file to choose.
2. Press **Run tests**.

The tab says **1 of 1 tests passed**, with the **Simulation result** badge beside it. If a test fails, the tab lists it
under **Failed tests** with what each check expected and what it observed. The **Details** disclosure, closed by default,
keeps the full record of the run. The test ran your saved program on the simulator, headless and on a virtual clock, so
it takes a moment and does not wait 2.1 seconds. A simulation result is not evidence of hardware, timing, HIL or
certification.

![The Test results tab reporting 1 of 1 tests passed as a simulation result](/img/tutorials/blink-6-scenario.png)

You can run the same test without the application, from a terminal at the root of a checkout of the repository once
`bun run setup` has built the runtime:

```bash
bun run simulate packages/zplc-ide/projects/blinky_st
```

## Change the program, and see the test fail

Edit `src/main.st`: change both `T#500ms` to `T#250ms`, save, and build again. The output now switches twice as often.
The documentation check runs this version too: after 30 scans, 300 ms, the output is already TRUE.

```st runnable expect="LED_Output=TRUE" scans=30 scan_ms=10
PROGRAM Blinky
VAR
    BlinkTimer : TON;
    LedState : BOOL := FALSE;
END_VAR

VAR_OUTPUT
    LED_Output AT %Q0.0 : BOOL;
END_VAR

BlinkTimer(IN := TRUE, PT := T#250ms);

IF BlinkTimer.Q THEN
    LedState := NOT LedState;
    BlinkTimer(IN := FALSE, PT := T#250ms);
END_IF;

LED_Output := LedState;
END_PROGRAM
```

Run the scenario again. The tab now says **0 of 1 tests passed**, and **Failed tests** begins with the check at 250 ms:
`Blinky.LED_Output: expected false, observed true`. The scenario still expects the output to be off at that time. That is what a scenario is for: it says what the program must do, and it tells you when a
change breaks it. Change the times back to `T#500ms`, or edit the scenario, and it passes again.

## What this shows, and what it does not

| Claim                                                              | Evidence                                                                                                                                           | Level                                                                                       |
| ------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| The program compiles, runs on the simulator and its output toggles | The documentation check runs the code of this page                                                                                                 | Host                                                                                        |
| The seven steps work in the real application                       | The end-to-end journey `Blink without hardware (the tutorial)` of `bun run test:journeys` performs them, and it takes the screenshots of this page | Host                                                                                        |
| The scenario passes and fails as described                         | ZPLC runs `tests/blinky-st.scenario.json` on the simulator's virtual clock                                                                         | Host                                                                                        |
| Anything about a board                                             | Nothing on this page                                                                                                                               | Not yet verified on hardware: see [Hardware support](../reference/capabilities-evidence.md) |

A pass here is a host result on the simulator's virtual clock.

## Next steps

- [Your first board](./first-board.md): a program that blinks an LED on a Raspberry Pi Pico or an ESP32-S3.
- [Write and run scenario tests](../guides/scenario-tests.md): write a scenario of your own.
- [The ZPLC application](../ide/index.md): the editors, the Watch table, forcing and breakpoints.
- [Learn](../learn/index.md): lessons that grade your program against a scenario.
- [Safety and limitations](../safety-and-limitations.md): before you rely on ZPLC for anything real.
