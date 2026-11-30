## Several jobs at the same time

Some machines do several jobs together and must wait until all of them are done. A sterilising cabinet purges its air, warms its shelves and lights a lamp at the same time, and it starts its cycle only when every job is finished.

In a simple sequence the activity sits in one step. Here the chart has to be in several steps at once, and then to go on only when all of them are finished.

## Starting several branches, then joining them

A sequential function chart has two elements for this.

- A **simultaneous divergence** is one transition that leaves a step and makes **several steps active at once**. Each of them starts a **branch**, and the branches run side by side. It is not a selection: a selection takes at most one path, and a simultaneous divergence takes all of them.
- A **convergence** is one transition that leaves **several steps**. It is looked at only while all of those steps are active. When they are, and its condition is TRUE, all of them end together and the next step becomes active.

Each branch has its own steps and its own times. A branch that finishes first stays in its last step and **waits** there, so that the convergence can see it, while the other branches go on.

## Worked example

A sterilising cabinet has a fan, a heater and a UV lamp. `Start` begins three jobs together: the fan purges for 3 s, the heater warms for 5 s and the lamp shines for 4 s. When all three are done and the door is closed, `Cycle` switches on for 2 s.

| From                              | To                       | Condition         |
| --------------------------------- | ------------------------ | ----------------- |
| `IDLE`                            | `PURGE`, `WARM` and `UV` | `Start`           |
| `PURGE`                           | `PURGE_OK`               | `PURGE.T >= T#3s` |
| `WARM`                            | `WARM_OK`                | `WARM.T >= T#5s`  |
| `UV`                              | `UV_OK`                  | `UV.T >= T#4s`    |
| `PURGE_OK`, `WARM_OK` and `UV_OK` | `RUN`                    | `DoorClosed`      |
| `RUN`                             | `IDLE`                   | `RUN.T >= T#2s`   |

The action of `IDLE` writes all four outputs OFF. The actions of `PURGE`, `WARM` and `UV` switch `Fan`, `Heater` and `Lamp` ON. The action of each `_OK` step switches the output of its branch OFF, and the action of `RUN` switches `Cycle` ON.

ZPLC ran this chart with a scan of 0.1 s. `Start` was pressed at 1 s for one scan, and the door was closed at 8 s. `Fan`, `Heater` and `Lamp` all came ON at 1.1 s. Then each branch ended in its own time: `Fan` went OFF at 4.2 s, `Lamp` at 5.2 s and `Heater` at 6.2 s. `Cycle` did not start then, because the door was still open. It came ON at 8.1 s, one scan after the door closed, and went OFF at 10.2 s. The three branches stayed in their `_OK` steps until then.

```timing
span: 12000
signals:
  - { name: Start, edges: [1000, 1100] }
  - { name: Fan, edges: [1100, 4200] }
  - { name: Lamp, edges: [1100, 5200] }
  - { name: Heater, edges: [1100, 6200] }
  - { name: DoorClosed, edges: [8000] }
  - { name: Cycle, edges: [8100, 10200] }
caption: Each branch ends in its own time, and the cycle waits for the last branch and for the door
```

With the door closed from the start, `Cycle` came ON at 6.3 s: one scan after the slowest branch, `Heater`, ended, and not at 4.3 s, when the first branch ended.

## Common mistakes

- Making the convergence leave only one of the steps that wait. In a run with the door closed from the start, where it left only `PURGE_OK`, `Cycle` came ON at 4.3 s while `Lamp` was still ON until 5.2 s and `Heater` until 6.2 s.
- Leaving in the chart a branch that cannot end. In a run where the condition of the lamp branch was never TRUE, `Fan` and `Heater` went OFF at 4.2 s and 6.2 s, `Lamp` stayed ON, and `Cycle` never came ON in 20 s.
- Taking a simultaneous divergence for a selection. Several transitions that leave one step to different steps are a selection and take one path. One transition that lists several next steps takes all of them.

> [!NOTE]
> The branches run side by side, but the chart still checks them one scan at a time. A convergence fires on the scan in which it sees all its steps active and its condition TRUE, and its next step shows its outputs one scan later.

## Check yourself

```quiz
question: In the cabinet the door is closed from the start. When does Cycle come ON?
options:
  - { text: 'At 6.3 s, one scan after the heater branch ends', correct: true, feedback: 'Yes. In the run, Heater went OFF at 6.2 s and Cycle came ON at 6.3 s.' }
  - { text: 'At 4.3 s, when the first branch ends', feedback: 'The convergence waits for all three branches. At 4.3 s the heater and the lamp were still ON.' }
  - { text: 'At 1.1 s, together with the three jobs', feedback: 'At 1.1 s the three branches had just started. Cycle stayed OFF until all of them ended.' }
```

```quiz
question: The three branches end by 6.2 s at the latest and the door closes at 8 s. What happens to the branches that ended first?
options:
  - { text: 'They wait in their last steps until the door closes', correct: true, feedback: 'Right. In the run, Cycle came ON at 8.1 s, one scan after the door closed, so the three waiting steps were still active.' }
  - { text: 'They start again, because the door is still open', feedback: 'Nothing in the chart sends a branch back. The waiting steps stay active.' }
  - { text: 'They end, and the cycle never starts', feedback: 'The cycle did start: Cycle came ON at 8.1 s.' }
```

## What you will do in the practice

The chart of the practice starts a fill branch and a heat branch together, and each branch ends in its own time, the fill first. What follows the two branches is missing. You will make the mixer start only when both branches are done, then press {{ui:learn.check}}. A cycle starts when `Start` is pressed at {{t:10}} ms.
