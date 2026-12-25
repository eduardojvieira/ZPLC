---
slug: /ide/messages
id: messages
title: 'Messages and words of ZPLC'
sidebar_label: 'Messages and words'
description: 'What the notifications, the Output and Problems tabs and the errors tell you, and the words the interface uses.'
tags: [ide, user-guide]
---

# Messages and words of ZPLC

What ZPLC tells you and where it says it, and what each word of the interface means.

## Notifications, messages and failures

- **Notifications.** The result of a build, a save, a deploy, a connection change and a test run appears in the status rail, under the command bar, as a notification that covers no control. Each says what happened and has **Details**, which opens the panel that holds the evidence: **Output** for a save, a successful build, a deploy and a connection, **Problems** for a failed build, **Test results** for a test run. A failure says what to do next: a failed build names the file and the line and offers **Go to the problem**. A long operation shows a progress bar, and a build and a test run also show **Cancel**: a cancelled build keeps no artifact, and a cancelled run stops its native runtime. A success or an information notice goes by itself after a few seconds; a failure, a warning and a cancellation stay until you dismiss them.
- **Output.** Output shows one line per step you asked for: the build, the run, a save. Errors, warnings and successes are always shown. The other lines are hidden at this normal level, and the tab says how many, for example "12 detailed lines hidden". The **Detailed output** switch shows everything.
- **Problems.** The Problems view lists errors first, then warnings, then information, and activating a problem opens its file at its line and column, or the project settings when the problem is about them. A warning that both the last build and the live check of Structured Text give is there once. When you edit a file, the results of the last build go, because they are about the earlier text. The live check goes on showing the warnings of the Structured Text files: one that you corrected goes, and one that moved is at its new line. The other warnings, such as those of a diagram or of a file that is not compiled, come back with the next build. A message written to **Output**, or a problem found, while another view is visible puts a count on that view's tab until you open it.
- **Empty, loading and error states.** A panel with nothing to show says why and offers the next step. A loading indicator appears only when an operation takes longer than 300 ms. An error state names what went wrong and has a recovery button.
- **A failure stays in its region.** If the editor, the lower panel or the toolbar throws while it draws, that region shows what stopped and a **Retry** button, and the rest of the window keeps working, so you can still save. If the failure is outside every region, the whole window shows the same message with **Retry** and a way to close the project.

Evidence level: host. `packages/zplc-ide/src/store/notifications.test.ts` and `packages/zplc-ide/src/components/ErrorBoundary.test.tsx` cover the models, and journeys 20 and 36 of `bun run test:journeys` break regions and builds in the real application and follow **Details** to its panel. A deploy notification needs a device and is not covered by a journey.

## The words of the interface

ZPLC uses one word for each idea, in both languages, on the command bar, the status line, the notices and the results. The file formats keep their own names: a test is stored as a scenario file.

| Idea                            | English           | Spanish                 | Instead of                                           |
| ------------------------------- | ----------------- | ----------------------- | ---------------------------------------------------- |
| What you work on                | Project           | Proyecto                | workspace, saved workspace                           |
| Running on this computer        | Simulation        | Simulación              | simulator session, native runtime, host, Local POSIX |
| A physical controller           | Board             | Placa                   | hardware, device, controller                         |
| Where Run goes                  | Target            | Destino                 | mode                                                 |
| Turning sources into a program  | Build             | Compilar                | compile, canonical build                             |
| Sending a program to a board    | Deploy            | Cargar                  | upload, load                                         |
| A scripted check of a program   | Test              | Prueba                  | scenario, host scenario, workspace test              |
| The graded check of a lesson    | Check             | Comprobar               | scenario verified, lesson evidence                   |
| The machine a program drives    | Plant             | Planta                  | lab                                                  |
| A result obtained in simulation | Simulation result | Resultado en simulación | host evidence only, not hardware or HIL evidence     |
| A result obtained on a board    | Board result      | Resultado en placa      |                                                      |

Terms of the implementation (POSIX, native, host, workspace, adapter, artifact, bytecode, SHA-256, VM) belong under **Details**, in the Inspector, in the Terminal and in the detailed Output. A CI check fails the build when one of them appears in the text of the command bar, the status line, a notice or the verdict of a test or a lesson check, and when any surface but the badge of a result states its boundary.
