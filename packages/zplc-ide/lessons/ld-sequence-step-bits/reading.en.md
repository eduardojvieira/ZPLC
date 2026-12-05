## What this is for

Many machines do not do everything at once. They do one thing, then the next, then the next. A car wash soaps the car, then rinses it, then dries it. A washing machine fills, washes, drains and spins. A bottling line fills, caps and labels. Each of these is a **sequence**: a list of **steps** that happen one after another, in a fixed order.

A PLC is very good at sequences, and the usual way to write one is called **step bits**. This page explains them from zero. At the end you will extend a sequence for a tank that fills, mixes and drains.

## The idea: one bit per step

A **bit** is a variable that is either on (`TRUE`) or off (`FALSE`). A **step bit** is a bit that means "the machine is in this step right now".

Think of a board game with one token. The token sits on exactly one square. To move, you pick the token up and put it on the next square. The step bits are the squares, and the token is whichever bit is on. The most important rule of a sequence follows from this picture:

> [!NOTE]
> **Exactly one step bit is on at a time.** If two are on, the machine is in two places at once, and something is wrong.

Each step does a job by driving outputs. In a car wash, the soap step turns on the soap sprayer. The output is simply a copy of the step bit, so when the step ends, the sprayer stops by itself.

## How a step ends: the transition

The move from one step to the next is called a **transition**. A transition has a **condition**: something that must be true for the move to happen. The condition is often a timer finishing (the soap has run for long enough), a sensor (the tank is full) or a button.

In Ladder, a transition is written as two small rungs with the same condition:

1. one rung **sets** the next step bit;
2. one rung **resets** the current step bit.

A **set** coil turns its bit on and leaves it on, even after the power that reached it disappears. A **reset** coil turns it off and leaves it off. Because both rungs use the same condition, both actions happen in the same scan, so the token is picked up and put down at the same instant.

```ld-figure
src: reading/car-wash.ld.json
rung: 2
caption: Soap to rinse, part 1. When the soap step is active and its timer is done, set the rinse step.
```

```ld-figure
src: reading/car-wash.ld.json
rung: 3
caption: Soap to rinse, part 2. The same condition resets the soap step.
```

If you forget the second rung, the soap step never ends. The sprayer would keep running while the rinse starts, and two step bits would be on together.

## The timer inside a step

How does a step know that its time is over? With a timer. A **TON** (on-delay timer) turns its output `Q` on after its input has been on for the time `PT`, the **preset**. Here the input of each timer is the step bit itself. While the soap step is active, `SoapTimer` runs. When the step ends, the timer is cut off and starts again from zero next time.

That is why a step bit is so convenient: it starts the timer, drives the output and is reset by the transition, all with the same name.

## Starting the sequence

Something has to put the token on the first square. A start rung does it: when `Go` is pressed **and no step is active**, set the first step bit. The "no step is active" part, written with normally closed contacts, is what stops a second press from starting a second sequence in the middle of the first. A normally closed contact conducts while its bit is off.

## Try it

Press and release `Go`. Watch the soap sprayer for two seconds, then the rinse sprayer for two seconds. Press `Go` again in the middle of the soap step and see that nothing changes.

```ld-try
src: reading/car-wash.ld.json
inputs:
  - { name: Go, kind: push }
outputs: [Soap, Rinse]
timing: [Go, Soap, Rinse]
caption: Press Go once, then press it again while the soap sprayer is on.
```

## What happens over time

Each timer has a preset of `T#2s`. When you press `Go`, the soap step starts and runs for `T#2s`. In the same scan in which the soap time ends, the rinse step turns on and the soap step turns off. There is no gap and no overlap.

ZPLC ran this program with a scan of 0.01 s. `Go` was pressed at 0.5 s, and `Soap` came ON in the same scan. At 2.51 s, `Soap` went OFF and `Rinse` came ON in the same scan, and `Rinse` went OFF at 4.52 s. A second press of `Go` at 1.5 s, in the middle of the soap step, changed nothing.

```timing
span: 6000
signals:
  - { name: Go, edges: [500, 1000] }
  - { name: Soap, edges: [500, 2510] }
  - { name: Rinse, edges: [2510, 4520] }
marks:
  - { from: 500, to: 2510, label: SoapTimer }
  - { from: 2510, to: 4520, label: RinseTimer }
caption: Soap and rinse follow each other. Go can be released at once, because the step bit holds the sequence.
```

Notice that `Go` is released long before the soap step ends. The step bit remembers that the sequence is running, so the button does not need to be held.

## Worked example

Follow the token through one wash of the car wash above. ZPLC runs the eight rungs from top to bottom on every scan: rung 1 starts the wash, rungs 2 and 3 move from soap to rinse, rung 4 ends the rinse, rungs 5 and 6 are the timers, and rungs 7 and 8 drive the sprayers. The times are those of the run shown above.

| Time   | What happens in the scan                                                                                                                  | `StepSoap` | `StepRinse` | `Soap` | `Rinse` |
| ------ | ----------------------------------------------------------------------------------------------------------------------------------------- | ---------- | ----------- | ------ | ------- |
| before | No step bit is on, so rungs 7 and 8 keep both sprayers off.                                                                               | OFF        | OFF         | OFF    | OFF     |
| 0.5 s  | `Go` is pressed and both normally closed contacts of rung 1 conduct: it sets `StepSoap`. Rung 7, lower in the same scan, turns `Soap` on. | ON         | OFF         | ON     | OFF     |
| 1.5 s  | `Go` is pressed again. The normally closed contact of `StepSoap` is open, so rung 1 does nothing.                                         | ON         | OFF         | ON     | OFF     |
| 2.51 s | `SoapTimer.Q` is on. Rung 2 sets `StepRinse` and rung 3 resets `StepSoap`. Rungs 7 and 8 then turn `Soap` off and `Rinse` on.             | OFF        | ON          | OFF    | ON      |
| 4.52 s | `RinseTimer.Q` is on. Rung 4 resets `StepRinse` and sets no other step: the wash is over.                                                 | OFF        | OFF         | OFF    | OFF     |

```ld-figure
src: reading/car-wash.ld.json
rung: 4
caption: The last step ends with a reset only. No step is on afterwards, so rung 1 can start a new wash.
```

Read each row for the rule of the token. Before 0.5 s and after 4.52 s no step bit is on: the machine is idle and waits for `Go`. In every other row exactly one step bit is on. In the row at 2.51 s the two transition rungs act in the same scan, so the outputs written below them never see both steps on.

## Common mistakes

> [!WARNING]
> Two step bits on at once is the classic sequence bug. In a run of the car wash without the rung that resets the soap step, `Soap` and `Rinse` were both ON from 2.51 s, and `Soap` never went OFF. In another run, where the start rung did not check that no step is active and `Go` stayed pressed, both were ON together again from 2.52 s.

- Writing the transition condition without the step bit. The transition then no longer depends on which step is active.
- Driving an output directly from a timer instead of from the step bit. In a run where `Soap` followed `SoapTimer.Q`, the sprayer was ON for one scan, at 2.5 s, and not for the two seconds of the step.
- Putting the output rungs before the transition rungs. In a run with them first, `Soap` came ON at 0.51 s instead of 0.5 s, and `Rinse` at 2.52 s instead of 2.51 s: the outputs showed the steps of the previous scan. Put them after.

> [!WARNING]
> A sequence is not a safety function. An emergency stop is wired in hardware and never depends on the PLC program, and ZPLC makes no safety claim. A real machine also needs a way to stop and reset the sequence safely.

## Check yourself

```quiz
question: The soap step is active and its timer has just finished. A transition has a set rung for the rinse step but no reset rung for the soap step. What happens?
options:
  - { text: 'Both steps stay on together.', correct: true, feedback: 'Right. Nothing turns the soap bit off, so the token is on two squares.' }
  - { text: 'The rinse step never starts.', feedback: 'It does start, because its set rung works. The problem is that the soap step does not end.' }
  - { text: 'The program refuses to run.', feedback: 'The program is valid. This is a logic error, so it runs and misbehaves.' }
```

```quiz
question: Why is Go released early without stopping the sequence?
options:
  - { text: 'The step bit remembers that the sequence is running.', correct: true, feedback: 'Right. A set coil keeps its bit on after the power that set it is gone.' }
  - { text: 'The timer holds the button down.', feedback: 'A timer does not act on inputs. It only times its own input.' }
```

## What you will do in the practice

In the practice you get a tank with three steps: fill, mix and drain, each with its own step bit and timer. The transition from fill to mix is written, and the transition from mix to drain is missing. You will make the sequence move from mix to drain, and then check that the three outputs never overlap.
