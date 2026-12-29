## The machine

This station is a batch process tank: liquid enters through a top inlet valve, waits in the tank, and leaves through a bottom outlet valve. Real plants use timed batch tanks for rinsing, dosing and soaking, where a timer either sets how long a valve stays open or limits how long the program waits for a level switch.

![The timed-tank scene as the 3D view opens it. A tall clear tank stands on short feet in the centre, with a level scale from 0 to 1 up its front. An inlet valve is on the pipe at its top, and a drain valve on the pipe at its foot, which ends over a grating in the floor. On the left, one long panel carries a green push button at its near end and, at its far end, a red mushroom emergency stop on a yellow base. On the right, closer, stands a stack light with three lamps on a post. Four labels give each part its name, its kind and its variables and signals.](images/machine.en.png)

The station has four parts. The tables say what each one is in a real plant and what its signal means to your program. The PLC variable is the name the program uses: the plant map of the lesson binds each signal of the scene to it.

| Part          | Kind           | What it is in a real plant                                                                                                 |
| ------------- | -------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `Tank1`       | Tank           | A process tank filled through an inlet valve and emptied through an outlet valve, with instruments that measure its level. |
| `StartButton` | Push button    | A button on the operator panel that is pressed only while a finger holds it.                                               |
| `EStop1`      | Emergency stop | The red mushroom button that stops the machine; it stays in until someone twists it to release it.                         |
| `StackLight1` | Stack light    | A tower of coloured lamps that shows from afar what the machine is doing.                                                  |

| Variable    | Signal                | Direction & type  | Meaning                                                                                                      |
| ----------- | --------------------- | ----------------- | ------------------------------------------------------------------------------------------------------------ |
| `LevelLow`  | `Tank1.levelLow`      | PLC input · BOOL  | TRUE while the level is at the low mark or below it.                                                         |
| `LevelHigh` | `Tank1.levelHigh`     | PLC input · BOOL  | TRUE while the level is at the high mark or above it.                                                        |
| `Fill`      | `Tank1.fill`          | PLC output · BOOL | The inlet valve: open or closed (BOOL), or how far it is open (REAL).                                        |
| `Drain`     | `Tank1.drain`         | PLC output · BOOL | The outlet valve: open or closed (BOOL), or how far it is open (REAL).                                       |
| `Start`     | `StartButton.pressed` | PLC input · BOOL  | TRUE while the button is held down.                                                                          |
| `EStopOk`   | `EStop1.ok`           | PLC input · BOOL  | TRUE while the button is released (its normally closed contact); FALSE when it is pushed or its wire is cut. |
| `Green`     | `StackLight1.green`   | PLC output · BOOL | TRUE lights the green lamp.                                                                                  |
| `Amber`     | `StackLight1.amber`   | PLC output · BOOL | TRUE lights the amber lamp.                                                                                  |
| `Red`       | `StackLight1.red`     | PLC output · BOOL | TRUE lights the red lamp.                                                                                    |

Notice `EStopOk`: an emergency stop uses a normally closed contact, so the signal is TRUE while the machine is allowed to run and FALSE when someone pushes the mushroom button or a wire breaks.

## Steps, timers and a time limit in rungs

A batch cycle moves through numbered steps in order, from an idle step `0`. Keep the step in one `INT` variable. In Ladder three kinds of rungs build the cycle:

- **A transition rung**: the conditions of the move, then a **MOVE** box that writes the next step number. An **EQ** box compares the step with a number and gives TRUE while they are equal, so it works like a contact that says "the cycle is in this step".
- **A timer rung**: an EQ box of the step feeds the `IN` of a **TON** block. The block turns its output `Q` on after `IN` has been TRUE for its preset `PT`.
- **An output rung**: an EQ box of the step drives the coil of one output. Each output is written in one rung only.

A TON block in a rung is called on every scan, whether or not power reaches it. When the cycle leaves the step, the EQ box goes FALSE, `IN` is FALSE at the next call, and the timer starts from zero the next time. Use one TON block for each timed step: one block shared by two steps in a row never sees `IN` FALSE and never restarts.

Two kinds of timed steps appear in process plants:

- **A timed step with no sensor.** The timer is the measurement: when its `Q` turns on, the transition rung moves the cycle on.
- **A sensor step with a time limit.** The step normally ends on a sensor, such as a low-level switch. A timer runs beside it with a generous preset, and the transition takes the sensor **or** the timer, two contacts in parallel. If the sensor never switches, the machine does not wait forever.

An emergency stop wins over every transition. Put its rung first, with the `EStopOk` contact in normally closed form feeding a MOVE of `0`: `EStopOk` is TRUE while the stop is released, so a normally closed contact passes power only while the stop is pressed.

## Worked example

A parts washer runs a two-step cycle when an operator presses `CycleBtn` while the guard is closed (`GuardClosed` is TRUE). It runs `WashPump` for 4 seconds, then `AirKnife` until a moisture sensor, `AirDry`, reports a dry part, or for 10 seconds at most. Opening the guard ends the cycle at once, stops both actuators and lights `FaultLamp`. Its step is the `INT` `Phase`:

| Rung | Conditions                                              | Box or coil              |
| ---- | ------------------------------------------------------- | ------------------------ |
| 1    | `GuardClosed`, normally closed                          | MOVE `0` to `Phase`      |
| 2    | `GuardClosed`, EQ `Phase` `0`, `CycleBtn`               | MOVE `1` to `Phase`      |
| 3    | EQ `Phase` `1`                                          | TON `WashT`, `PT` `T#4s` |
| 4    | EQ `Phase` `1`, `WashT.Q`                               | MOVE `2` to `Phase`      |
| 5    | EQ `Phase` `2`                                          | TON `DryT`, `PT` `T#10s` |
| 6    | EQ `Phase` `2`, then `AirDry` in parallel with `DryT.Q` | MOVE `0` to `Phase`      |
| 7    | EQ `Phase` `1`                                          | coil `WashPump`          |
| 8    | EQ `Phase` `2`                                          | coil `AirKnife`          |
| 9    | `GuardClosed`, normally closed                          | coil `FaultLamp`         |

Follow one cycle. `CycleBtn` is pressed with the guard closed: rung 2 writes `1`, `WashT` starts and rung 7 runs the pump. After 4 seconds `WashT.Q` is on, rung 4 writes `2`, and on the next scan rung 3 calls `WashT` with `IN` FALSE, so it is back at zero for the next cycle. `DryT` starts and rung 8 runs the air knife. The part is dry after 3 seconds: `AirDry` passes power in rung 6 and `Phase` goes back to `0` long before `DryT` reaches 10 seconds. Had the sensor failed, `DryT.Q` would have ended the step after 10 seconds.

Now the guard opens while `Phase` is `2`. Rung 1 writes `0` on that scan, rungs 7 and 8 drop both actuators, and rung 9 lights `FaultLamp`. Closing the guard again leaves the washer idle until the next press.

This washer has two active steps and no lamp that stays on after a finished cycle. In the practice the tank has a hold step between filling and draining, an amber lamp while the cycle runs, and a green lamp that stays on after a finished cycle until a new one starts or the emergency stop is pressed.

## Common mistakes

- Sharing one TON block between two timed steps in a row. Its `IN` stays TRUE across the move, so it never restarts and the second step ends at once.
- Writing one output in two rungs. The lower rung wins on every scan and the upper one seems to do nothing.
- Using a normally open `EStopOk` contact in the stop rung. `EStopOk` is TRUE while released, so the cycle would be sent back to idle while the machine is allowed to run.
- Putting the time limit in series with the sensor. The step would end only when both are on, and a failed sensor would hold it for ever.
- Leaving the finished-cycle lamp on after an emergency stop or after a new cycle starts. An aborted or new cycle is not finished.
- Closing the valves with `EStopOk` and leaving the step as it was, or remembering a `Start` that was pressed during the stop. In both cases a valve opens by itself when the stop is released.

> [!NOTE]
> A timed step measures time, not volume. If the supply pressure drops or a valve opens more slowly, the same 3.5 seconds puts less liquid in the tank. That is why real tanks use a level sensor whenever they can, and keep a timer as a limit.

## Check yourself

```quiz
question: Why does each timed step get its own TON block?
options:
  - { text: 'So that the EQ box of each step drives IN FALSE when the cycle leaves it, and the timer starts from zero next time', correct: true, feedback: 'Right. A TON restarts only after a call with IN FALSE.' }
  - { text: 'Because a rung cannot hold more than one block', feedback: 'The limit is not the rung. A shared timer never sees IN FALSE between two steps in a row.' }
  - { text: 'Because two TON blocks cannot run in the same scan', feedback: 'Any number of TON blocks run in the same scan, each with its own elapsed time.' }
```

```quiz
question: In the parts washer, the guard opens while Phase is 2. What happens on that scan?
options:
  - { text: 'Rung 1 writes 0, both actuators stop and FaultLamp lights', correct: true, feedback: 'Right. The stop rung comes first, so every rung below it sees Phase at 0.' }
  - { text: 'AirKnife runs on until DryT reaches 10 seconds', feedback: 'Rung 1 writes 0 at once, and rung 8 then drops the air knife.' }
  - { text: 'Phase stays at 2 so the cycle resumes when the guard closes', feedback: 'Phase is 0, so the washer waits for the next press of CycleBtn.' }
```

## What you will do in the practice

The starter `src/TimedTank.ld.json` declares the four inputs and the five outputs and has no rungs. You will build the cycle of the tank in rungs: each press of Start while the emergency stop is released and the tank is idle fills for 3.5 seconds, holds for 2 seconds, drains until `LevelLow` or 20 seconds, and lights `Green` when finished; `Amber` stays on while the cycle runs, and the emergency stop ends the cycle and lights `Red`. The scenario presses Start at {{t:200}} ms, operates the emergency stop at {{t:1000}} ms, presses Start at {{t:2000}} ms with the stop still pushed in, releases the stop at {{t:3000}} ms and presses Start again at {{t:4000}} ms. It pushes the stop a second time at {{t:16000}} ms, while the tank drains, releases it at {{t:17000}} ms and presses Start again at {{t:18000}} ms. After each release the valves must stay closed until that press. At {{t:36000}} ms the drain valve sticks closed: the cycle that starts at {{t:36500}} ms can never reach `LevelLow`, and only the twenty-second limit ends it.

The internal variables are declared too. `Step` holds the number of the step: 0 idle, 1 fill, 2 hold, 3 drain. The timers `FillT` and `HoldT` time the fill and the hold, and `DrainT` limits the drain. `DrainLimit` is for the output of `DrainT`, and `Done` remembers that a cycle has finished.

Save your program and press {{ui:learn.check}}.
