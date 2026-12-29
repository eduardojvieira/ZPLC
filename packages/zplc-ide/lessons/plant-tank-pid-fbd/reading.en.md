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

## A loop drawn as a diagram

A function block diagram shows a program as blocks joined by wires. Each block has its inputs on the left and its outputs on the right. A wire runs from one output to one input and carries the value of that output on every scan. One output may feed several inputs; each input takes one wire at most.

- A **variable block** reads or writes a variable. Writing a whole number into a `REAL` variable gives the same value as a `REAL`: that is how the starter converts the raw `INT` of the tank, as an `INT_TO_REAL` block would.
- A **constant block** gives one fixed value, such as `27648.0` or a gain.
- An operation block, such as **DIV**, computes from its inputs.
- A function block, such as **PID_Compact**, keeps its state between scans: its sum of the error and its last error.

The diagram computes on every scan from the inputs to the outputs. An input left open is not an error: it keeps the default of the block, which is zero for a gain. A missing wire therefore changes what the loop does without any message.

The `PID_Compact` block takes the same inputs as the call of the previous lesson: `SP` and `PV`, the gains `KP`, `KI` and `KD`, the scan time `DT`, and the limits `OUT_MIN` and `OUT_MAX`. Its output `OUT` goes to the valve. It is ZPLC's own block, not an equivalent of the Siemens instruction with the same name: its inputs are other ones, it does not tune itself and it has no anti-windup, so the integral goes on growing while the output is at a limit.

## Worked example

An oven diagram reads its temperature `TempRaw`, `0` to `4000` for `0` to `200` °C, and holds it with a block `OvenPid`. Follow one value from the sensor to the heater.

| Where                        | Value    | Why                                           |
| ---------------------------- | -------- | --------------------------------------------- |
| `TempRaw`                    | `2000`   | the raw whole number of the sensor            |
| variable block `TempRawR`    | `2000.0` | the same value written into a `REAL` variable |
| DIV of `TempRawR` and `20.0` | `100.0`  | 20 counts for each degree, so 100 °C          |
| `PV` of `OvenPid`            | `100.0`  | the wire from the DIV output                  |

With the dial at 120 °C on `SP`, the error is `20.0`. With `KP` at `4.0` and the two other gains at zero, `OUT` is `80.0` percent, inside the limits `0.0` and `100.0`.

Now look at the inputs left open. Leave `KD` unwired: the derivative term is zero, and the oven overshoots as if `KD` had never been set. Leave `DT` unwired: it is zero, so the block adds nothing to its sum of the error and computes no derivative. The integral and derivative terms both stay at zero, even with `KI` and `KD` wired, and the loop is P alone. Each missing wire shows only in what the temperature does.

The oven has one block between the sensor and the heater, and its values are not the tank's. In the practice the tank needs the scaled level and set point and all six constants on the block.

## Common mistakes

- Leaving a gain or `DT` unwired. The block uses zero, and the loop runs with fewer terms than you meant.
- Wiring the raw level, or `LevelRawR` before its division, to `PV`. The set point is in metres and the level would be in counts.
- Keeping the constant `0.0` on the `FillCmd` output after wiring `OUT`. An output takes one wire; delete the old one first.
- Crossing two constants, such as `KI` into `KD`. Each constant must reach the input with its name.

## Check yourself

```quiz
question: KI and KD are wired, but DT is left open. What does the loop do?
options:
  - { text: 'It works as P alone, because DT is zero, so the integral sum does not grow and there is no derivative', correct: true, feedback: 'Right. An open input keeps the default of the block, and both terms need DT.' }
  - { text: 'The diagram refuses to run until DT is wired', feedback: 'An open input is not an error: it keeps the default of the block.' }
  - { text: 'It uses the scan time of the task by itself', feedback: 'The block knows the time between calls only through DT.' }
```

```quiz
question: In the oven of the worked example, TempRaw is 3000. What reaches PV?
options:
  - { text: '150.0, because 3000.0 divided by 20.0 is 150.0', correct: true, feedback: 'Right. 20 counts for each degree.' }
  - { text: '3000.0, because the variable block already made it a REAL', feedback: 'The variable block only changes the type. The DIV block turns counts into degrees.' }
  - { text: '0, because a whole number divided by 20.0 drops the fraction', feedback: 'TempRawR is a REAL, so the division keeps the fraction.' }
```

## What you will do in the practice

In the starter `src/TankLevel.fbd.json` the level, the set point and the drain are already converted to metres and percent, the display and the green light are wired, and the block `Pid` is placed with its six constants beside it, unwired. A constant `0.0` feeds `FillCmd`, so the inlet never opens. You will wire the scaled set point to `SP`, the scaled level to `PV` and each constant to its input, delete the constant `0.0` and wire `Pid.OUT` to `FillCmd`. The scenario raises the set point to 0.5 m at {{t:200}} ms, opens the drain potentiometer to 40 percent at {{t:40000}} ms and lowers the set point to 0.3 m at {{t:70000}} ms. Save your program and press {{ui:learn.check}}.
