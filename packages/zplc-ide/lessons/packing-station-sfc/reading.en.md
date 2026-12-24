## From a description to a chart

A description of a machine does not come as a sequence. It says what the machine does, what stops it, what happens when something goes wrong. To draw that as a chart you have to decide which part of each sentence is a **step** and which is a **transition**. The method of the previous capstone still holds: list the signals, write one sentence for each behaviour, list the tests, and build one sentence at a time. This lesson adds how to read the sentences as a chart.

## Steps and transitions in a description

- A **step** is a situation of the machine in which its outputs have fixed values and the machine waits for something. "The barrier is going up" is a step: Raise is ON, and the machine waits for the end of the travel.
- A **transition** is what ends a situation and starts another. "The photocell is blocked" and "the travel time is over" are not situations of the machine. They are conditions, and each one belongs on a transition between two steps.

So not every sentence of a description becomes a step. A sentence that begins with "when" or "if" is usually a transition, and the situations before and after it are the steps. A sentence about what an output does is the action of a step. Every step needs a way out, and each way out is a transition with a condition that can become TRUE.

When a step has more than one way out, two of them can be TRUE on the same scan. The chart checks the transitions of a step in an order, and the first one that is TRUE wins. In the file of the chart, each transition may carry a number in its `priority` field, and the lowest number is checked first. Without a priority, the order of the transitions in the file decides. The chart editor adds steps, transitions and conditions. It draws the actions of a step but does not add or change them, it does not declare variables, and it does not draw the priority: you write those in the file with a text editor.

## How often an action runs

An action has a **qualifier** that says when it runs.

| Qualifier | The action runs                        |
| --------- | -------------------------------------- |
| `N`       | on every scan while its step is active |
| `P1`      | once, when its step becomes active     |
| `P0`      | once, when its step is left            |

An `N` action that writes `Raise := TRUE;` writes it again on every scan, which changes nothing. A `P1` or a `P0` action runs once for each time its step is entered or left.

## Worked example

A barrier gate raises on a request and lowers again. It has one request input, `Request`, and a photocell, `Blocked`, that is TRUE while something stands under the barrier. The outputs are `Raise` and `Lower`. The description says:

- A request raises the barrier. Raising takes a fixed time.
- Once it is up, the barrier waits a fixed time and lowers, but never while the photocell is blocked.
- If the photocell is blocked while the barrier is lowering, the barrier goes up again.
- When the barrier has lowered for a fixed time, the gate is closed and waits for the next request.

Four situations appear: closed, going up, up and going down. They are the steps CLOSED, OPENING, OPEN and CLOSING. The sentences about the request, the photocell and the times are the transitions. Each step writes both outputs, so each one says the whole state of the gate.

| Step             | Raise | Lower | Leaves to | When                               |
| ---------------- | ----- | ----- | --------- | ---------------------------------- |
| CLOSED (initial) | OFF   | OFF   | OPENING   | `Request`                          |
| OPENING          | ON    | OFF   | OPEN      | `OPENING.T >= T#100ms`             |
| OPEN             | OFF   | OFF   | CLOSING   | `OPEN.T >= T#50ms AND NOT Blocked` |
| CLOSING          | OFF   | ON    | OPENING   | `Blocked`, priority 1              |
| CLOSING          | OFF   | ON    | CLOSED    | `CLOSING.T >= T#100ms`, priority 2 |

CLOSING has two ways out. They are numbered because both can be TRUE on the same scan, and the barrier must then go up, not close on top of whatever is under it.

ZPLC ran this chart against a scenario with a request and two blocked photocells. In the run, Request was pressed at {{t:20}} ms, and OPENING became active one scan later, at {{t:30}} ms. OPEN followed at {{t:140}} ms. Blocked was TRUE from {{t:150}} to {{t:230}} ms, and OPEN stayed active all that time. CLOSING became active at {{t:240}} ms, one scan after Blocked fell. Blocked came on again at {{t:270}} ms, during CLOSING, and at {{t:280}} ms the chart was back in OPENING. The second OPENING led to OPEN at {{t:390}} ms, to CLOSING at {{t:450}} ms and to CLOSED at {{t:560}} ms.

```timing
span: 640
signals:
  - { name: Request, edges: [20, 30] }
  - { name: Blocked, edges: [150, 230, 270, 290] }
  - { name: CLOSED, edges: [0, 30, 560] }
  - { name: OPENING, edges: [30, 140, 280, 390] }
  - { name: OPEN, edges: [140, 240, 390, 450] }
  - { name: CLOSING, edges: [240, 280, 450, 560] }
caption: "A photocell that is blocked holds the gate in OPEN and sends it back from CLOSING to OPENING"
```

The priority matters only when both conditions arrive together. In another run, Blocked came on again at {{t:340}} ms instead of {{t:270}} ms, on the scan in which `CLOSING.T` reached {{t:100}} ms. With the priorities of the table, the chart was in OPENING at {{t:350}} ms. With the two priorities swapped, it was in CLOSED at {{t:350}} ms, with the barrier lowered over the photocell. With no priority at all, the order of the two transitions in the file gave the same two results.

## Common mistakes

- Making a step for every sentence of the description. "Blocked sends the barrier back up" is a way out of CLOSING, not a situation of its own.
- A step with no way out, or a way out whose condition never becomes TRUE. The step stays active for ever.
- Two ways out of one step with no order between them, when both can be TRUE on the same scan. The result then depends on the order of the file, which nobody decided.
- Writing an output in only one step. When that step ends its action stops running and the output keeps its last value.
- Expecting an `N` action to run once. It runs on every scan while its step is active.

> [!NOTE]
> A chart shows the order of a machine, not its safety. A guard or an emergency stop is wired so that it stops the machine whatever step is active.

## Check yourself

```quiz
question: 'In the gate, the photocell is blocked on the same scan on which the closing time runs out. The reopening transition has priority 1 and the one to CLOSED has priority 2. Which step is active on the next scan?'
options:
  - { text: 'OPENING', correct: true, feedback: 'Yes. Both conditions are TRUE, the lowest number is checked first, and its transition fires. In the run the chart was in OPENING at 350 ms.' }
  - { text: 'CLOSED', feedback: 'That would happen if the two priorities were swapped. Here the photocell has the lower number.' }
  - { text: 'CLOSING again', feedback: 'A transition whose condition is TRUE fires. The step does not stay active when one of its ways out is TRUE.' }
```

```quiz
question: 'Which part of the gate description is a step, not a transition?'
options:
  - { text: 'The barrier is going up, with Raise ON', correct: true, feedback: 'It is a situation in which the outputs have fixed values and the machine waits. It is the step OPENING.' }
  - { text: 'The photocell is blocked', feedback: 'It is a condition. It belongs on a transition, not in a step of its own.' }
  - { text: 'The travel time is over', feedback: 'It is a condition on the clock of a step, such as OPENING.T >= T#100ms. It belongs on a transition.' }
```

## What you will do in the practice

The chart of the practice has the steps IDLE and RUN and the two transitions between them. The description of the packing station has five requirements, and they ask for more situations than the starting chart has. Decide which behaviours are steps and which are transitions. Complete the chart in `src/Station.sfc.json`, then press {{ui:learn.check}}. The scenario lasts {{t:1040}} ms.
