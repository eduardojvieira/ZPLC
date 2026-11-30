## A step knows how long it has been active

Many machines wait a fixed time inside a step. A horn sounds for a few seconds before a press moves, and a clamp holds a part before the ram comes down.

In a sequential function chart every step keeps a clock of how long it has been active. You write it as the name of the step followed by `.T`, for example `HOLD.T`. The clock starts from zero each time the step becomes active, and it reads zero while the step is not active. A condition can compare it with a time: `HOLD.T >= T#2s` is TRUE once the step has been active for two seconds. A timed step needs no timer block.

The condition of a transition can also join the clock with another signal, with AND. The transition then fires only when the step has been active long enough and the signal is TRUE.

## Worked example

A stamping press has a clamp and a ram. `Start` makes the clamp close. After the clamp has held the part for 2 s, and only if `GuardClosed` is TRUE, the ram comes down for 3 s. Then everything opens again.

| From    | To      | Condition                        |
| ------- | ------- | -------------------------------- |
| `IDLE`  | `HOLD`  | `Start`                          |
| `HOLD`  | `PRESS` | `HOLD.T >= T#2s AND GuardClosed` |
| `PRESS` | `IDLE`  | `PRESS.T >= T#3s`                |

The action of `IDLE` writes `Clamp` and `Ram` OFF, the action of `HOLD` writes `Clamp` ON and `Ram` OFF, and the action of `PRESS` writes both ON.

ZPLC ran this chart with a scan of 0.1 s and `GuardClosed` TRUE all along. `Start` was pressed at 1 s for one scan: `Clamp` came ON at 1.1 s and `Ram` at 3.2 s, 2.1 s later: the 2 s of the condition and one scan. Both went OFF at 6.3 s. A second `Start` at 12 s gave the same times: `Clamp` ON at 12.1 s, `Ram` ON at 14.2 s and both OFF at 17.3 s. The clock of `HOLD` and the clock of `PRESS` started from zero again.

```timing
span: 20000
signals:
  - { name: Start, edges: [1000, 1100, 12000, 12100] }
  - { name: Clamp, edges: [1100, 6300, 12100, 17300] }
  - { name: Ram, edges: [3200, 6300, 14200, 17300] }
marks:
  - { from: 1100, to: 3200, label: HOLD }
  - { from: 3200, to: 6300, label: PRESS }
  - { from: 12100, to: 14200, label: HOLD }
  - { from: 14200, to: 17300, label: PRESS }
caption: The ram comes down after the clamp has held for 2 s, and the second cycle takes the same times
```

In another run `GuardClosed` was closed only at 6 s. The condition of the time had been TRUE since 3.1 s, but the guard was not, so the clamp went on holding. `Ram` came ON at 6.1 s, one scan after the guard closed, and both went OFF at 9.2 s.

## Common mistakes

- Reading the clock of the wrong step. In a run where the transition out of `HOLD` read `PRESS.T >= T#2s AND GuardClosed`, `Clamp` came ON at 1.1 s and stayed ON, and `Ram` never came ON in 20 s: `PRESS` was not active, so its clock stayed at zero.
- Expecting the next step at the exact time. The condition becomes TRUE at 3.1 s, but `Ram` shows its output at 3.2 s, one scan later.
- Expecting the clock to go on from the last cycle. It starts from zero each time the step becomes active, so two cycles take the same time.
- Forgetting the other part of the condition. When `GuardClosed` was closed late, the clamp held for 8.1 s instead of 5.2 s.

> [!NOTE]
> The times of this page are examples for a fast scan. A real press takes its times from the requirements of the machine.

## Check yourself

```quiz
question: In the press, the guard is closed all along and Start is pressed at 1 s. When does Ram come ON?
options:
  - { text: 'At 3.2 s', correct: true, feedback: 'Yes. In the run, Clamp came ON at 1.1 s and Ram at 3.2 s: the 2 s of the condition and one scan.' }
  - { text: 'At 3.1 s, exactly 2 s after the clamp', feedback: 'The condition becomes TRUE at 3.1 s, but the ram shows its output one scan later, at 3.2 s.' }
  - { text: 'At 1.1 s, together with the clamp', feedback: 'The ram waits for the clock of HOLD. In the run, Ram was OFF until 3.2 s.' }
```

```quiz
question: The guard closes at 6 s, after the clamp has held for more than 2 s. When does Ram come ON?
options:
  - { text: 'At 6.1 s, one scan after the guard closes', correct: true, feedback: 'Right. The time of the step was already long enough, so the guard decided. In the run, Ram came ON at 6.1 s.' }
  - { text: 'At 3.2 s, because 2 s have passed', feedback: 'The condition has two parts joined with AND. While the guard is open, the transition does not fire.' }
  - { text: 'Never, because the time has already passed', feedback: 'The clock keeps counting while the step is active. Ram came ON at 6.1 s.' }
```

```quiz
question: By mistake, the transition out of HOLD reads PRESS.T instead of HOLD.T. What does the ram do?
options:
  - { text: 'It never comes ON', correct: true, feedback: 'Yes. PRESS is not active, so its clock reads zero and the condition never becomes TRUE. In the run, Ram stayed OFF for 20 s.' }
  - { text: 'It comes ON at once', feedback: 'The condition needs the clock of PRESS to reach 2 s, and PRESS is not active. In the run, Ram stayed OFF.' }
  - { text: 'It comes ON after 2 s, as before', feedback: 'The clock of PRESS does not count while PRESS is not active.' }
```

## What you will do in the practice

The chart of the practice is a gate with a warning horn: IDLE, WARN and OPEN. Once the horn has sounded for {{t:30}} ms, the gate motor must start, one scan later; the return from OPEN, after {{t:40}} ms in that step, is already drawn. You will make the chart wait, then press {{ui:learn.check}}. `Start` is pressed at {{t:10}} ms.
