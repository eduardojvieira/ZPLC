## The machine

This station is a continuous level-control tank: instead of on/off level switches and fixed valves, a level transmitter reports the liquid height as a raw integer, and proportional valves open to any percentage from 0 to 100 %. Two potentiometers on the operator panel set the target level and a manual drain disturbance, a numeric display shows the level in metres, and a green lamp indicates when the level is on target.

![The tank-level-control scene as the 3D view opens it. A tall clear tank stands on short feet in the centre, with a level scale from 0 to 1 on its right side. A proportional inlet valve is on the pipe at its top, and a proportional outlet valve on the pipe at its foot. On the left stand two potentiometers on pedestals: SetPoint in front and DrainPot behind it. On the right stand a stack light with three lamps and, on a taller pedestal, the numeric display LevelDisplay with red digits. Five labels give each part its name, its kind and its variables and signals.](images/machine.en.png)

The station has five parts. The tables say what each one is in a real plant and what its signal means to your program. The PLC variable is the name the program uses: the plant map of the lesson binds each signal of the scene to it.

| Part           | Kind            | What it is in a real plant                                                                                                 |
| -------------- | --------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `Tank1`        | Tank            | A process tank filled through an inlet valve and emptied through an outlet valve, with instruments that measure its level. |
| `SetPoint`     | Potentiometer   | A knob on the operator panel that sets a value, such as a speed or a setpoint.                                             |
| `DrainPot`     | Potentiometer   | A knob on the operator panel that sets a value, such as a speed or a setpoint.                                             |
| `LevelDisplay` | Numeric display | A small display on the operator panel that shows a number the program sends.                                               |
| `StackLight1`  | Stack light     | A tower of coloured lamps that shows from afar what the machine is doing.                                                  |

| Variable      | Signal               | Direction & type                        | Meaning                                                                |
| ------------- | -------------------- | --------------------------------------- | ---------------------------------------------------------------------- |
| `LevelRaw`    | `Tank1.level`        | PLC input · INT, 0 to 27648 = 0 to 1 m  | The level of the liquid in the tank.                                   |
| `FillCmd`     | `Tank1.fill`         | PLC output · REAL, 0 to 100 %           | The inlet valve: open or closed (BOOL), or how far it is open (REAL).  |
| `DrainCmd`    | `Tank1.drain`        | PLC output · REAL, 0 to 100 %           | The outlet valve: open or closed (BOOL), or how far it is open (REAL). |
| `SetPointRaw` | `SetPoint.value`     | PLC input · INT, 0 to 1000 = 0 to 1 m   | Where the knob is turned to.                                           |
| `DrainRaw`    | `DrainPot.value`     | PLC input · INT, 0 to 1000 = 0 to 100 % | Where the knob is turned to.                                           |
| `LevelShown`  | `LevelDisplay.value` | PLC output · REAL, 0 to 1 m             | The number to show.                                                    |
| `Green`       | `StackLight1.green`  | PLC output · BOOL                       | TRUE lights the green lamp.                                            |

Notice the raw spans: the tank transmitter reports `0` to `27648` (a common industrial analog-input range) for `0` to `1 m`, while both panel potentiometers report `0` to `1000`. The valves and display expect `REAL` values in percent or metres.

## Three terms: proportional, integral, derivative

In the previous lesson the inlet opened in proportion to the error, the set point minus the level. That loop has an offset: when the drain takes water out, only a remaining error keeps the inlet open, so the level settles below the set point. A **PID** loop adds two more terms to the proportional one.

- **P, proportional**: `KP` times the error now. A large error opens the inlet wide, a small one opens it a little.
- **I, integral**: `KI` times the sum of the error over time. While any error remains, this term keeps growing, so it keeps opening the inlet until the error is gone. It removes the offset, and it can push the level past the set point.
- **D, derivative**: `KD` times how fast the error changes. When the level rises quickly toward the set point, this term pulls the output back and damps the overshoot.

`PID_Compact` is a function block that computes the three terms and adds them. Its inputs are the set point (`SP`) and the process value (`PV`) in the same unit, the three gains (`KP`, `KI`, `KD`), the scan time in seconds (`DT`), and the lower and upper limits of the output (`OUT_MIN`, `OUT_MAX`). Its output `OUT` is held inside those limits. Call the block on every scan, outside any `IF`, so that its sum of the error and its last error stay up to date. It is ZPLC's own block, not an equivalent of the Siemens instruction with the same name: its inputs are other ones, it does not tune itself and it has no anti-windup, so the integral goes on growing while the output is at a limit.

`DT` must be the time between two calls. The task of this lesson runs every {{t:10}} ms, so `DT` is `0.01`. A wrong `DT` changes the weight of the integral and derivative terms without any message.

## Worked example

An electric oven holds 150 °C. Against its heat losses it needs the heater at 30 percent. Here is what each tuning does, worked out from the formula.

With P alone, the output is `KP` times the error. To give 30 percent, the loop needs an error of 30 divided by `KP`, so the oven settles that far below 150 °C:

| `KP` (percent per °C) | Error that gives 30 % | Oven settles at |
| --------------------- | --------------------- | --------------- |
| 2                     | 15 °C                 | 135 °C          |
| 5                     | 6 °C                  | 144 °C          |
| 10                    | 3 °C                  | 147 °C          |

A larger `KP` shrinks the offset, but it never removes it: with no error, P gives nothing. A `KP` that is too large makes a small disturbance swing the heater between 0 and 100 percent.

Now add an integral term with `KI` at `0.5` and keep `KP` at `10`. At 147 °C the error is 3 °C, so each second the integral term grows by `0.5` times `3`, that is 1.5 percent. The heater goes above 30 percent, the oven warms, and the error shrinks. The integral term stops growing only when the error is zero; then it alone gives the 30 percent and P gives nothing. On the way there the oven tends to go past 150 °C, because the integral term is still large when the error reaches zero. A small `KD` slows the output as the temperature rises fast, and damps that overshoot.

The oven is not the tank: the tank has a drain that changes during the run and a level that adds up the flow, and you choose its gains from what its level does.

## Common mistakes

- Calling `PID_Compact` inside an `IF`. On the scans it is not called, its sum of the error and its last error stop, and the output jumps when the call comes back.
- Giving `SP` and `PV` in different units, such as the set point in metres and the raw level in counts.
- A `DT` that is not the time between two calls. With `DT` ten times too large, the integral term grows ten times too fast.
- Starting with a large `KI`. The integral term grows while the level is still far from the set point and makes it overshoot; start with `KP` alone, then add a small `KI`.
- Forgetting `OUT_MIN` and `OUT_MAX`. The inlet takes 0 to 100 percent.

## Check yourself

```quiz
question: A loop with P alone needs 30 percent of output to hold its set point, and KP is 5 percent per unit. Where does it settle?
options:
  - { text: '6 units below the set point, because 5 times 6 is the 30 percent it needs', correct: true, feedback: 'Right. With P alone, only a remaining error gives an output.' }
  - { text: 'At the set point, because P is large enough', feedback: 'At the set point the error is zero, so P gives zero output, not 30 percent.' }
  - { text: '30 units below the set point', feedback: 'The output is KP times the error: 30 percent needs an error of 30 divided by 5.' }
```

```quiz
question: What removes the offset that P alone leaves?
options:
  - { text: 'The integral term, which keeps growing while any error remains', correct: true, feedback: 'Right. It stops growing only when the error is zero.' }
  - { text: 'The derivative term, which reacts to the error', feedback: 'The derivative term reacts to how fast the error changes. A steady offset does not change, so D gives nothing.' }
  - { text: 'A larger OUT_MAX', feedback: 'OUT_MAX only limits the output. The offset comes from P needing an error to give any output.' }
```

## What you will do in the practice

The starter `src/TankLevel.st` already scales the level and the set point to metres (`LevelM`, `SetM`) and declares the instance `Pid` of `PID_Compact`, but `FillCmd` stays at 0 percent and the tank stays empty. You will call `Pid` so that the inlet holds the level at the set point, choose `KP`, `KI` and `KD` from what the level does, pass the drain potentiometer to the discharge valve, show the level on the display and light `Green` while the level is within 5 percent of the set point. The scenario raises the set point to 0.5 m at {{t:200}} ms, opens the drain potentiometer to 40 percent at {{t:40000}} ms and lowers the set point to 0.3 m at {{t:70000}} ms. Save your program and press {{ui:learn.check}}.
