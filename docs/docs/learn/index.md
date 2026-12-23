---
slug: /learn
id: index
title: Learn
sidebar_label: Learn
description: 'The ZPLC course: 113 lessons in 20 modules, a Ladder path for readers who have never programmed a PLC, reading pages with Try it blocks, simulation only with an optional hardware track.'
tags: [learn, lessons, examples]
---

# Learn

Learn is a course in PLC programming that runs inside the ZPLC application, in English and in Spanish. You need no board, no network and no earlier knowledge: every lesson but one, which checks a board, runs in the simulator on your computer, and none of them starts a physical operation. If you own a supported learner board, an optional [hardware track](./hardware-track.md) repeats 34 of the lessons on it.

## What the course is

|           |                                                                                                                                  |
| --------- | -------------------------------------------------------------------------------------------------------------------------------- |
| Lessons   | 113, in 20 modules (0 to 19), about 53 hours in all; 14 of them in two languages (Structured Text or Ladder)                     |
| Levels    | Foundation 32, intermediate 39 and advanced 42                                                                                   |
| Languages | Structured Text, Ladder, Function Block Diagram, Sequential Function Chart and Instruction List, each introduced by a lesson     |
| Tracks    | Simulation, which 112 of them offer, and Hardware, which 34 of them offer                                                        |
| Practice  | Each lesson has at least six stages, two levels of hint, a reference solution on request and a scenario that grades your program |

The [course outline](./course-outline.md) lists every module and lesson with its languages, tracks and time. The [course modules](./modules/index.md) and the [lesson plants](./plants.md) describe the simulated machines.

## Start from zero: the Ladder path

If you have never programmed a PLC, take the Ladder path, _Ladder diagram from zero_. It is made of 26 of the lessons, from what a PLC is to the tested program of a machine, and it ends with a final project and a look at the other four languages. Ladder reads like the relay circuits it replaced, which is why most people start with it.

Each lesson of the path opens with a **reading page**, which covers the workbench while you read. It explains one idea in plain words, shows Ladder figures and timing diagrams, and has **Check yourself** questions that are not graded or saved. Where an idea is easier to see than to read, the page has a **Try it** block: a small Ladder program that runs live beside its diagram. Hold a push button or flip a switch, press **Run**, and watch the lamps and the rung change. **Pause** and **Reset** let you start over. The block runs on its own simulation in the page and never touches your project.

When you are ready, choose **Practice**: the page closes, the starter program opens in the editor and, when the window has room for it, the lesson guide opens beside it, in the secondary sidebar. **Read again**, in the guide, brings the page back. The path is also on the Learn home, with how many of its lessons you have passed and a button to continue where you stopped. [The lesson guide](./guide.md) describes the reading page, the guide and its buttons control by control.

## Start from zero: the Structured Text path

If you would rather write code than draw rungs, take the Structured Text path, _Structured Text from zero_. It is made of 33 of the lessons, from what a PLC is to a small machine that you write from its description, and it follows the order in which each lesson needs only what the ones before it taught: logic, memory, timers and counters, numbers, states, interlocks, function blocks, structures and arrays, and the protocols. It also teaches the parts a longer program needs: a user function, a loop over an array, structures, global variables and strings. It is on the Learn home, next to the Ladder path.

## The plant paths

Two more paths follow the plant lessons of modules 12 to 19: _Structured Text on simulated plants_ and _Ladder diagram on simulated plants_. A path carries each lesson in its own language only: a lesson that comes in two languages appears once in each path, in the language of that path, and the lessons that are only FBD, SFC or IL stay in their modules. In a path, a lesson opens when the lesson before it is passed. In the full course, passing either version of a two-language lesson opens what follows it.

On the Learn home the paths are under **Learning paths**. Open one and choose **Continue the path**: it starts the first lesson of the path that is not passed yet. The first lesson of _Structured Text on simulated plants_ is _Move a box to a sensor_; when its workspace opens, the **Plant** document opens by itself beside the program, with the 3D view of its belt.

In the full course that lesson waits for its chain of prerequisites in the [course outline](./course-outline.md): _Your first blink in simulation_ (10 minutes), _Scan cycle and one-scan memory_ (10), _TON oscillator and output feedback_ (20, in Ladder), _Boolean logic: a two-hand control with a guard_ (15), _Seal-in in Ladder: a motor that holds itself on_ (20, in Ladder), _Latching an alarm: set and reset, and which one wins_ (15) and _Safe motor start-stop_ (20): 110 minutes by the times of the outline. **Unlock all lessons** opens it at once.

## Take the course

1. On the Welcome screen choose **Learn**. The Learn home opens with no project and no network, and lists the modules in order with their level, what each requires and how long it takes.
2. Choose **Start the course**. The reading page of the first lesson opens; choose **Practice**. ZPLC makes the workspace of the first lesson in its own folder and opens it. There is no folder to choose and no copy step. The lesson guide, in the secondary sidebar, stays beside the editor, also when you switch to the Project view, and the **Learn** activity of the rail shows the course outline when no lesson is open.
3. Work through the stages of the lesson: Objective, Predict, Edit, Run, Observe and Reflect. Edit the workspace, save it and press **Check**. ZPLC runs your saved program against the scenario of the lesson and says in the guide whether it passes the lesson and, when it does not, what failed: the time, the value the lesson expected and the value it was. It also publishes the run to the **Test results** tab (**Details** → **Scenario evidence (recorded test result)**) without leaving the Guide. The lesson is complete when every assertion passed.

Every lesson offers two levels of hint, and ZPLC records each level you open. The reference solution opens only on request, and your progress records that you saw it. A teacher can hide the solutions: see [Educators](./educators.md). A lesson stays locked until the lessons it requires are passed; to take them in any order, turn on **Unlock all lessons** in the home. The full description of what Learn does and keeps is in [ZPLC workbench](../ide/features.md#learn), and the [course glossary](./glossary.md) fixes the English and Spanish terms.

## Your first blink, without hardware

The first lesson ends in a blinking output in simulation. Its starter, `src/FirstBlink.st`, already blinks `Lamp`, but `HalfPeriod : TIME := T#2000ms` keeps it two seconds in each state, and the lesson asks for half a second. The guide leads you through it: **Objective** names the file and the speed, **Predict** asks for `Lamp` at 250, 750, 1250 and 1550 ms, **Edit** has you change `T#2000ms` to `T#500ms`, save and press **Check**, **Run** has you watch the lamp, **Observe** reads the trace of the run, and **Reflect** opens once the lesson is passed.

To see it run, choose **Build** and then **Compile** on the toolbar, and wait until the **Output** tab reports the build. Then press **Run** (F5). A simulation has no **Connect**: **Run** saves the project, builds it when the build is out of date and starts the program. Open the **Watch** tab: the [**Live I/O** faceplate](./faceplate.md) lists the outputs of the program, and the lamp of the lesson turns on and off.

Every lesson but one can be completed this way, with no board: the lesson index refuses a foundation or intermediate lesson that cannot. The exception, _Verify my board_, exists to check a board. On Windows, the Modbus and MQTT lessons of module 10 cannot be checked either (see [Offline](#offline)). Evidence level: host. A scripted run of the application on the development host (journey 57 of `packages/zplc-ide/scripts/journeys.ts`) follows exactly these visible controls from a fresh profile and sees the output change. How long a person takes is not measured: that needs a timed test with first-time users.

## From the install to the first plant lesson

The way of a learner, from the download to the first plant lesson passed with its plant running, has 17 steps: the [install](../getting-started/install.md) (download, check, first launch), **Learn**, the first lesson (start, read, build, run, watch, edit and check), the lessons before the plant, the plant path, and the plant lesson (start, the plant beside the program, write, run and check).

The target is about 2 hours 15 minutes: about 5 minutes for the install, 10 for the first lesson, 100 for the six lessons between it and the plant lesson, and 20 for the plant lesson, by the times of the [course outline](./course-outline.md). With **Unlock all lessons** the way skips the six lessons, and the target is about 35 minutes. These are targets, not measurements of people.

## Offline

The simulation track needs no network, and that includes module 10: its Modbus and MQTT blocks talk to a server and a broker that the simulation starts on your computer and stops with it. The simulator on Windows has no Modbus or MQTT blocks, so there the lessons that use them can be read and written but not checked ([known limit](../getting-started/install.md#known-limit-on-windows-simulator-communication)). The window loads no font, script or stylesheet from another host, and the one request ZPLC can make on its own, the check for a newer release, is off until you turn it on in the preferences.

Evidence level: host. A scripted run of the application on the development host on Linux (journey 58 of the same file) starts, runs and checks the first lesson and a Communications lesson while every request to another host is refused, and a test of the production build finds no remote load in it. An installed package was not run without a network.

## Beyond the lessons

- **Example projects.** The Welcome screen bundles 140 examples, grouped by topic (first steps, motors, process control, the five languages and boards) and by level, each showing its language and, for a hardware example, its board. A hardware example either ships a scenario or says why it has none. They live in `packages/zplc-ide/projects/`. Choose one under **Examples** to copy it into a folder of your own, or follow [Blink without hardware](../tutorials/blink-without-hardware.md).
- **Scenario tests.** A scenario is a short script that sets inputs, lets the program run for a fixed time and checks the outputs. [Write and run scenario tests](../guides/scenario-tests.md) shows how, the [scenario file format](../reference/scenario-file.md) lists every field, and the [command line](../reference/cli.md) runs them without the ZPLC application.
- **Language reference.** The [Structured Text reference](../reference/language-st.md) says, element by element, what works today, and the [language guides](../languages/index.md) cover the five IEC 61131-3 languages.

## What the course does not show

The lessons and the examples are host and simulation exercises: they do not show how a program behaves on a physical board. Each lesson lists the tracks it supports and, for a track it does not support, says why and what to do instead. In the hardware track, a lesson shows the wiring for your board and a check on the board that you start; no run on a physical board has been recorded yet. See the [hardware track](./hardware-track.md) for how a board is chosen and how a run on it is checked.
