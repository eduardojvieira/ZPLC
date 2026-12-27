---
title: 'The lesson guide'
sidebar_label: 'The lesson guide'
description: 'Where a lesson lives in ZPLC: the course outline of the Learn activity, the reading page and Practice, the lesson layout, and the guide in the secondary sidebar with its stages and its action bar.'
tags: [learn, lessons, guide]
---

# The lesson guide

A lesson in ZPLC has three places. The **course outline**, in the Learn activity of the rail, is where you choose a lesson. The **reading page** explains the idea of a lesson before you practise it. The **guide**, in the secondary sidebar on the right, stays beside your program while you work: it holds the stages, the hints, the result of the last check and the buttons of the lesson. Its title in the sidebar is **Lesson**.

The course itself, its paths and its modules are described in [Learn](./index.md).

## Choose a lesson: the course outline

Choose **Learn** on the activity rail. While no lesson is open, the primary sidebar shows the **Course outline**: the learning paths first, then the modules, each of which opens and closes. Each lesson shows its state as an icon and a word, and the lesson you are working on says **Current lesson**.

{/* capture-pending: screens/learn-outline-en.png (U3-D2) */}

- **Filter.** Type in **Filter lessons by title or id** to keep only the lessons that match. When none does, the outline says so.
- **Keyboard.** The outline is a tree: Up and Down move between rows, Right opens a module and Left closes it, Home and End go to the first and the last row. A letter typed on a row goes to the filter.
- **Locked lessons.** A locked lesson says what unlocks it when you point at it or move the focus to it, for example "Unlocks when you pass …". Choosing it opens nothing, and the reason is announced.

Choosing a lesson opens its reading page when it has one; otherwise ZPLC opens the project of the lesson and the guide. While a lesson is open, the guide holds it, and the Learn activity shows no outline.

## Read first: the reading page

The reading page covers the workbench while you read. While [the plant feeds a board](../plant/io-mode.md#what-ends-it-in-zplc-and-what-does-not), the status bar stays above the page with **Stop feeding the board**. Its header has **Back to course**, which opens the Learn home, and **Practice**. Under them it names the module, the time the lesson takes and, in a path, its place, such as "Lesson 3 of 26".

The page explains one idea in plain words, with Ladder figures and timing diagrams; a timing diagram also opens as a table, **Signal changes as a table**. **Check yourself** questions are not graded or saved. A **Try it** block is a small Ladder program that runs beside its diagram: hold a push button or flip a switch, press **Run**, and watch the lamps and the rung change. **Pause** and **Reset** let you start over. A Try it block runs its own simulation inside the page and never touches your project.

While the page is open, Tab stays inside it. Escape closes it and gives the keyboard to the guide.

## Practice and the lesson layout

**Practice** closes the reading page and arranges the workbench for the exercise; if the project of the lesson is not open yet, it opens it first. The arrangement is the **lesson layout**:

- the starter program of the lesson opens in the editor area;
- the plant document opens beside it when the lesson has a plant or a scene;
- the secondary sidebar shows the guide, except while the editor is maximised. In a window 1100 pixels wide or less the primary sidebar shows it: the switch **Learn | Lesson** at its top changes between the lessons and the guide, and the guide goes back beside the editor when you widen the window.

**Lesson layout** (View menu and command palette) arranges the workbench this way again at any time. **Read again**, in the guide, brings the reading page back.

When a lesson opens on the Learn activity, ZPLC hides the primary sidebar, except when the window is 1100 pixels wide or less or the editor is maximised; the activity rail opens it again, and leaving the lesson brings it back unless you have shown or hidden it yourself since. This hide is not saved as your choice.

## What the guide shows

{/* capture-pending: screens/guide-en.png (U3-D2) */}

From the top:

1. **The lesson.** Its title, its place ("Lesson 3 of 26" in a path, else "Lesson 3 of 8 in module 2"), its objectives and your progress. A locked lesson says which lessons it waits for. On Windows, a lesson that needs Modbus or MQTT says it is not available there and why: the simulator on Windows has no Modbus or MQTT blocks, so the lesson can be read and written but not checked.
2. **The stages.** One stage at a time, from Objective to Reflect, with "Stage 2 of 6", **Back**, **Next** and a numbered button for each stage. **Show expected checkpoint** opens what the stage should lead to. Reflect stays **Locked** until the lesson passes or you choose to see the solution, and the guide says so. ZPLC saves the stage you have open in a small file in the user-data directory for the assistant and MCP; it stays while the lesson is open, even when the guide is hidden or after ZPLC closes, and is removed when the lesson closes or another project opens.
3. **Hints.** **Hint 1** and **Hint 2** open one at a time, and your progress records each one you open. **Ask the Assistant for a hint** is there only while an AI provider is configured. Once you have chosen to see it, the **Reference solution** is shown here.
4. **The result of the last check.** The guide moves to it when a check ends. One sentence with the verdict, then what failed, each with its time: the value the lesson expected and the value it was, or the change that did not come ("Lamp never changed from ON to OFF"). Where a scenario states a number or a range for a plant fact (a `fact:` signal), a failed check shows that number or range ("between 2 and 5", "at least 2", "at most 5") and the number the plant had at that time; the lessons that ship with ZPLC do not use this yet, because their scenarios check only true or false. **Show test results** opens the results panel on Test results.
5. **Files and record of this lesson.** The scenario that grades the lesson and the last check recorded, or "No check recorded yet." After a failed check it also has the address of each failure in the recorded trace.
6. **On your board**, for a lesson that offers the hardware track. See the [hardware track](./hardware-track.md).

## The action bar

The buttons of the lesson stay at the bottom edge of the guide, whatever the scroll position:

- **Check** runs your saved program against the scenario of the lesson. While it runs, the button reads **Checking…** and **Cancel** stops it. Like Run, Check first saves the documents with unsaved changes, or asks, as the preference **Before running and building** says; if you decline, it does not start and the guide says why. **Check the lesson** in the Build menu and the command palette does the same.
- **Restore the starter** asks first, then puts the project of the lesson back as it started.
- **Read again** brings the reading page back, for a lesson that has one.
- **Solution** asks first, then shows the reference solution in the guide and records that you saw it. It is not offered when a teacher hid the solutions ([Educators](./educators.md)) or once the solution is shown.
- **Next lesson**, after a pass, names the next lesson of the path and opens it.

Where ZPLC cannot run the lesson check, the first button is **Open Tests** instead of Check.

## Keyboard

Every control of the outline, the reading page and the guide is reached with Tab. `Ctrl+Alt+C` (`Cmd+Option+C` on macOS), **Go to the command bar**, moves the keyboard to the command bar from anywhere, for example from the guide to **Run**; a second press, or Escape, takes it back to where it was. **Lesson layout** and **Check the lesson** have no key and are in the command palette. The full list is in the [workbench shortcuts](../ide/commands.md).

## Evidence

Evidence level: host. `packages/zplc-ide/src/components/guide/Guide.test.tsx` renders the guide and checks its stages, its locked Reflect, its hints, its result and its action bar; `packages/zplc-ide/src/commands/commands.test.ts` checks that **Go to the command bar** is `Ctrl+Alt+C` and that no other command takes it. How long a person takes to find a control is not measured, and the guide has not been checked with a screen reader.
