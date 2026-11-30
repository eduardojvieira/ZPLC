## A machine in a few steps, and a fault that locks it

Many machines can be described with a few steps: stopped, running and fault. Each step says what every output does, and the transitions say what moves the machine from one step to another.

The fault step is a **lockout**. The machine stays there until someone presses a reset, and the reset must not work while the cause of the fault is still present. Otherwise the machine would start again into the same fault.

Two exits from one step can be TRUE on the same scan, for example a stop button and a fault sensor. The **priority** of each transition decides: the lowest number is tested first and, when its condition is TRUE, it fires and the other one does not. Without numbers, or with equal numbers, the order of the chart file decides.

## Worked example

A pump station has a horn, a pump and a fault lamp. `Start` sounds the horn for 2 s, and then the pump runs. Overpressure or a dry pump must stop the pump and light the lamp, and the lamp stays on until `Reset` is pressed with both causes gone. `Stop` returns the station to rest. If a fault and `Stop` arrive on the same scan, the fault must win.

| From       | To         | Condition                                   | Priority |
| ---------- | ---------- | ------------------------------------------- | -------- |
| `STOPPED`  | `STARTING` | `Start`                                     | none     |
| `STARTING` | `RUNNING`  | `STARTING.T >= T#2s`                        | none     |
| `STARTING` | `ALARM`    | `Overpressure OR DryRun`                    | 3        |
| `STARTING` | `STOPPED`  | `Stop`                                      | 8        |
| `RUNNING`  | `ALARM`    | `Overpressure OR DryRun`                    | 3        |
| `RUNNING`  | `STOPPED`  | `Stop`                                      | 8        |
| `ALARM`    | `STOPPED`  | `Reset AND NOT Overpressure AND NOT DryRun` | none     |

The action of each step writes the three outputs: `STOPPED` all OFF, `STARTING` only `Horn` ON, `RUNNING` only `Pump` ON and `ALARM` only `Lamp` ON.

ZPLC ran this chart with a scan of 0.1 s. `Start` was pressed at 1 s: `Horn` came ON at 1.1 s and went OFF at 3.2 s, when `Pump` came ON. `Overpressure` rose at 6 s: `Pump` went OFF and `Lamp` came ON at 6.1 s. `Reset` was pressed at 7 s, with `Overpressure` still present, and nothing changed. `Overpressure` ended at 8 s, `Reset` was pressed again at 9 s, and `Lamp` went OFF at 9.1 s.

```timing
span: 11000
signals:
  - { name: Start, edges: [1000, 1100] }
  - { name: Horn, edges: [1100, 3200] }
  - { name: Pump, edges: [3200, 6100] }
  - { name: Overpressure, edges: [6000, 8000] }
  - { name: Reset, edges: [7000, 7100, 9000, 9100] }
  - { name: Lamp, edges: [6100, 9100] }
caption: The first Reset is ignored while the overpressure lasts, and the second one releases the lockout
```

Three more runs tested the rest. With `Stop` and `Overpressure` arriving on the same scan at 6 s, `Lamp` came ON at 6.1 s and stayed ON. With the two numbers swapped, 8 for the fault and 3 for `Stop`, `Lamp` never came ON and the station went to rest. With `Overpressure` at 2 s, while the horn sounded, `Lamp` came ON at 2.1 s and `Pump` never came ON.

## Common mistakes

- Giving a fault an exit from the running step only. In a run where only `RUNNING` led to `ALARM`, an overpressure at 2 s, during the horn, let `Pump` come ON at 3.2 s. It went OFF one scan later, when the chart took the alarm.
- Forgetting that the reset must check every cause. The reset of the example waits for both: in a run where `Overpressure` ended at 8 s but `DryRun` stayed TRUE until 11 s, `Reset` at 9 s was ignored and `Lamp` went OFF at 12.1 s, after a second `Reset` at 12 s.
- Giving the stop and the fault no numbers. The order of the chart file then decides. With `Stop` and `Overpressure` on the same scan, `Lamp` came ON when the fault transition was stored first, and never came ON when the `Stop` transition was stored first.
- Writing the fault action without switching the pump off. In a run where the action of `ALARM` wrote only `Lamp`, `Pump` stayed ON together with the lamp, because nothing wrote it OFF.

> [!NOTE]
> A lockout step in a chart is not a safety function. A guard or an emergency stop is wired so that it stops the machine whatever step is active.

## Check yourself

```quiz
question: The pump station runs. Stop and Overpressure arrive on the same scan, and the fault has the lower number. What happens?
options:
  - { text: 'The alarm: Lamp comes ON and the pump stops', correct: true, feedback: 'Yes. In the run, Lamp came ON at 6.1 s and stayed ON.' }
  - { text: 'The station goes to rest, because Stop was pressed', feedback: 'Pressing Stop does not matter on its own. The number decides, and the fault has the lower one. With the numbers swapped, the station went to rest.' }
  - { text: 'Both steps become active', feedback: 'At most one of the transitions leaving a step fires on a scan.' }
```

```quiz
question: The lamp is ON and Overpressure is still TRUE. Reset is pressed. What happens?
options:
  - { text: 'Nothing: the lamp stays ON', correct: true, feedback: 'Right. In the run, Reset at 7 s was ignored and the lamp went OFF only after the second Reset at 9 s.' }
  - { text: 'The lamp goes OFF and the station goes to rest', feedback: 'The transition out of ALARM needs the causes to be gone. In the run, the first Reset did nothing.' }
  - { text: 'The station starts again', feedback: 'Only Start leaves STOPPED, and the station is in ALARM.' }
```

## What you will do in the practice

The chart of the practice moves a sorting conveyor between STOPPED, RUNNING and FAULT. A jam while the belt runs is not handled yet. The belt must stop and `FaultLamp` must light when the plant reports a jam, and the jam must win over `Stop` when both arrive on the same scan. Then press {{ui:learn.check}}. `Start` is pressed at {{t:10}} ms.
