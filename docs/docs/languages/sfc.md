---
description: Build a Sequential Function Chart in the ZPLC editor with steps, transitions and qualified actions, and avoid the common mistakes.
tags: [languages, sfc]
---

# Write a Sequential Function Chart

This guide shows how to build a Sequential Function Chart (SFC) in the ZPLC editor: how steps, transitions and actions fit together, what each action qualifier does, how a scan moves through the chart, and which charts the build refuses. The full list of elements, with the proof behind each one, is the generated [Sequential Function Chart reference](../reference/language-sfc.md).

An SFC file is a model of steps, transitions and actions, not text. The build checks it and translates it to Structured Text, which is read-only output; the compiler then handles it like any other program ([Compiler workflow](../ide/compiler.md)).

## Build a chart

1. Open an SFC file of the project, or create one with **New file**. A new chart starts with one initial step named `Init`.
2. Insert a transition after the selected step, then a step after that transition. Press an element of the palette (Step, Initial step, Transition), drag it onto the canvas, or use the keys: `T` inserts a transition below the selected step and `S` a step below the selected transition, each wired to the one it follows.
3. Press `F2`, or double-click, to name a step and to write the condition of a transition. Both ask for the condition with the same list, which starts with the condition the transition has. A condition can declare its variable: [Declare the variables](#declare-the-variables).
4. Select a step and press `A`, or the button with its name above the chart, and give it the actions it runs: [Give a step its actions](#give-a-step-its-actions).
5. When several transitions leave one step, select each one, press `A` and give it a priority.
6. Build the project (`Ctrl+B`) and read the Problems tab. A problem names the step, transition or action it is about, and activating it selects that element.

Every action also works from the keyboard; the [keyboard reference](../reference/visual-editor-keyboard.md) lists the keys.

## Declare the variables

The variables of the program are in a pane above the diagram. The **Variables** button opens and closes it, and so does the key `D`; in a program that declares nothing it is open.

- **Add variable** makes a row with a name to type over. Each cell is applied by Enter or by leaving it, and Escape gives the old value back. Each change is one undo step.
- The **section** is Input, Output or Local. The **type** is one of the elementary types, a function block of the library, or a type that the project declares.
- A variable of any section has an **address** and an **initial value**.
- A variable cannot have the name of a step.
- The build judges each change before the program takes it. A name, a type, an address or a value that it would refuse is not taken, and the pane says which one it is and why. An output at the address of an input, or an input at the address of an output, is not taken either. Two variables that write the same output, and an address of another size than the type, are taken, and the pane warns about them.
- A new name follows into the diagram. Members of other blocks, text in quotes and comments that hold the same word stay as they are. The plant map, the tests and the watch table name a variable by themselves: change it there too.
- Deleting a variable that the diagram uses says in how many places first. Those places keep the name, and the build refuses them until you declare it again or change them.

You can also declare while you draw. When a transition asks for its variable, type a new name and choose **Declare _Start_ as BOOL**: the name is declared as Local, with the type of the place that asks, and it is bound in the same undo step. A declared name that begins with what you typed stays first in the list.

The global variables that the Structured Text files of the project declare are in the same list. A condition and the body of an action read them, and a body writes the ones that are not constant.

## Give a step its actions

Select one step. The button beside **Variables** has its name, and opens its list of actions.

1. **Add action** adds a new action to the step, or one that another step already runs.
2. Choose its **qualifier**. `L` and `D` show a **time** beside it, which starts at `T#1s`: write a number and its unit, and `2s` becomes `T#2s`. The other qualifiers take none.
3. Write the **name** of the action and its **body** in Structured Text, such as `Motor := TRUE;`. The build refuses an action with an empty body. What the build would refuse in a body, such as a missing `;` or a name that nobody declared, is said under it, and your text stays.
4. Put the actions in order with **Move up** and **Move down**, and take one off with **Remove from the step**. An action that no step runs stays in the program and **Add action** offers it, unless its body is empty.

The value that a body writes stays when the action stops. With `Motor := TRUE;` under `N`, `L` or `D`, the motor stays on after the action ends, because nothing writes it again. To turn it off when the step is left, add a second action to the step with the qualifier `P0` and the body `Motor := FALSE;`. To turn it off after a time while the step is still active, use one action with `N` and a condition, such as `Motor := Run.T < T#5s;`, and keep the action with `P0`. An action that is only the name of a `BOOL` variable, as in other tools, is not supported.

An action is one thing, whatever the number of steps that run it: a change of its name or its body is a change in all of them, and the pane says how many there are.

Select one transition to set its **priority**. The number is shown beside the condition. Among the transitions that leave one step, the lowest number is evaluated first. A transition with no number counts with its place in the file, from 0, so give a number to all of them or to none.

## The elements of the palette

| Element      | What it is                                                                         |
| ------------ | ---------------------------------------------------------------------------------- |
| Initial step | The step that is active when the program starts.                                   |
| Step         | A state of the machine. It can run actions while it is active.                     |
| Transition   | The condition that moves the chart from the steps before it to the steps after it. |

A transition condition is a `BOOL` expression in Structured Text. Inside a condition or an action body, `Step.X` is TRUE while the step named `Step` is active, and `Step.T` is the time the step has been active, which stops counting at 24 hours. An `L`, a `D` or a condition that waits for a longer time never sees it pass. A selection divergence is several transitions that leave one step; a simultaneous divergence or convergence is one transition that enters or leaves several steps.

## Action qualifiers

| Qualifier | The action runs                                                                                 |
| --------- | ----------------------------------------------------------------------------------------------- |
| `N`       | while the step is active                                                                        |
| `S`       | from the first scan of the step until some step with `R` resets it, also after the step is left |
| `R`       | no longer once this step is active: it clears the state that `S` stored for the action          |
| `L`       | while the step is active, for at most the time given                                            |
| `D`       | while the step is active, once the time given has passed                                        |
| `P`, `P1` | for one scan, when the step becomes active                                                      |
| `P0`      | for one scan, when the step is left                                                             |

The qualifiers `SD`, `DS` and `SL` are not supported: the build refuses them with a message.

## How a scan moves through the chart

One scan runs in this order, so a sequence crosses at most one transition per scan and every step that became active runs its actions for at least one scan.

1. The time `.T` of each step is updated.
2. The actions run on the state the scan started with.
3. Every transition is evaluated against that same state. Among the transitions that leave one step, the first that holds wins; its order is the priority number if it has one, and the order in the file otherwise.
4. The transitions that fired are applied together: all the steps they leave become inactive, then all the steps they enter become active.

A chart of more than 14 steps builds and runs on the native runtime.

## Common mistakes

| Mistake                                                 | What happens                                                                                           | What to do                                             |
| ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ | ------------------------------------------------------ |
| Two steps with the same name                            | The build refuses it, because `Step.T` would be ambiguous.                                             | Give every step a distinct name.                       |
| A variable named like a step                            | The build refuses it for the same reason.                                                              | Rename the variable or the step.                       |
| `L` or `D` with no time                                 | The build says that the qualifier needs a time, such as `T#2s`.                                        | Write a `TIME` literal.                                |
| A time on `N`, `S`, `R` or `P`                          | The build says that the qualifier does not support time.                                               | Leave the time empty.                                  |
| An action name that does not resolve                    | The build names the step and the action.                                                               | Define the action, or fix the name.                    |
| An empty transition condition                           | The build refuses it.                                                                                  | Write a `BOOL` expression; `TRUE` always fires.        |
| A transition that does not reference a known step       | The build refuses it and names the transition.                                                         | Reconnect it to existing steps.                        |
| Two transitions leave a step with no priority of theirs | A warning, unless one condition is the other with NOT: the order in the file decides which goes first. | Give both a priority.                                  |
| An action body in a language other than Structured Text | Only Structured Text actions are supported.                                                            | Write the body in Structured Text.                     |
| A step that no transition enters                        | It has no place for a breakpoint to stop.                                                              | Set the breakpoint on a step that a transition enters. |

## Watch it run

While a program runs in the simulation, the editor shows which steps are active and for how long, and for each transition whether its condition holds and whether it fired in this scan. A breakpoint on a step stops where a transition enters it, and a breakpoint on a transition stops where it fires; `F9` toggles it on the selected element. A state that the debug map does not give is shown as unavailable, never as idle. See [Text and visual editors](../ide/editors.md) for the details.

Evidence level: host. The conformance cases of the reference run steps, qualifiers, branches and a chart of more than 14 steps on the native runtime, and `packages/zplc-ide/src/transpiler/transpiler.test.ts` covers the translation and its refusals. No board was used.
