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

## Scaling with boxes in a rung

An analog input card turns a voltage or a current into a whole number (`INT`). The tank reports `0` to `27648` for `0` to `1 m`, and each panel knob reports `0` to `1000`. Scale every raw value once, to engineering units (`REAL`: metres, percent), and do the control in those units.

Ladder has no formula line. Each operation is a **box** placed in a rung: its inputs on the left, its result on the right, written into a variable. The power of the rung enables the box: with a rung that starts at the left rail and has no contact, the box runs on every scan.

- **MOVE** copies a value into a variable. Moving the `INT` `LevelRaw` into a `REAL` variable gives the same value as a `REAL`.
- **DIV**, **MUL**, **SUB** divide, multiply and subtract their two inputs.
- **LIMIT** takes a lower edge (`MN`), a value (`IN`) and an upper edge (`MX`), and gives the value held inside the two edges.
- **GE**, **LE** and the other comparison boxes give a BOOL. Two of them one after the other in a rung must both be TRUE to reach the coil, like two contacts in series.

The order matters. A **DIV** box fed with two `INT` values divides whole numbers and drops the fraction: `13824` divided by `27648` gives `0`, not `0.5`. Move the raw value into a `REAL` variable **first**, then divide it by a `REAL` constant such as `27648.0`.

Rungs run from top to bottom on each scan. A box that reads a scaled value must sit below the rung that writes it, or it works with the value of the previous scan.

## Worked example

A drying oven reads its temperature from a sensor, `TempRaw`, `0` to `4000` for `0` to `200` °C, so 20 counts for each degree. A dial, `TargetRaw`, gives `0` to `500` for `0` to `200` °C, so 2.5 counts for each degree. The oven drives a heater at 4 percent for each degree below the target, held between 0 and 100 percent, and lights `CoolWarn` while the oven is more than 10 °C below the target. Its program has eight rungs, one box each:

| Rung | Box   | Inputs                  | Writes          |
| ---- | ----- | ----------------------- | --------------- |
| 1    | MOVE  | `TempRaw`               | `TempF`         |
| 2    | DIV   | `TempF`, `20.0`         | `TempC`         |
| 3    | MOVE  | `TargetRaw`             | `TargetF`       |
| 4    | DIV   | `TargetF`, `2.5`        | `TargetC`       |
| 5    | SUB   | `TargetC`, `TempC`      | `ErrC`          |
| 6    | MUL   | `4.0`, `ErrC`           | `Power`         |
| 7    | LIMIT | `0.0`, `Power`, `100.0` | `HeaterPct`     |
| 8    | GT    | `ErrC`, `10.0`          | coil `CoolWarn` |

Follow one reading through the rungs. With `TempRaw` at `2000` and `TargetRaw` at `300`, rung 1 gives `2000.0` and rung 2 gives `100.0` °C. Rungs 3 and 4 give `300.0` and `120.0` °C. The error of rung 5 is `20.0`, rung 6 gives `80.0` and the limit of rung 7 leaves it at `80.0` percent. `20.0` is greater than `10.0`, so `CoolWarn` is on.

Later the oven is hot: `TempRaw` is `2600`, which is `130.0` °C. The error is now `-10.0`, rung 6 gives `-40.0`, and rung 7 sends `0.0` percent to the heater. `CoolWarn` goes off.

This oven passes no knob on to a second output, and its lamp looks at one side of the target only. In the practice, a second knob goes to the discharge valve in percent, and the green lamp stays on while the level is within 5 percent of the set point on both sides.

## Common mistakes

- Dividing before the MOVE. A **DIV** box fed with `LevelRaw` and `27648` works on whole numbers and gives `0` for every level below 1 m: the program reads an empty tank, keeps the inlet open and the tank spills.
- Comparing raw counts. `LevelRaw` spans `27648` and `SetPointRaw` spans `1000`: a comparison of the two raw values mixes two scales.
- Leaving out the **LIMIT** box. Above the set point the error is negative, and far below it the product is greater than `100.0`.
- Checking one side of the band only, or using a fixed distance in metres instead of 5 percent of the set point.
- Placing the rung that uses the level in metres above the rung that writes it.

> [!NOTE]
> A proportional inlet has no memory: when the drain opens, the level settles a little below the set point, because only a remaining error keeps the inlet open. The integral and derivative terms of the `PID_Compact` block remove that offset; the plant course in Structured Text has a lesson about it.

## Check yourself

```quiz
question: A DIV box gets LevelRaw, an INT at 13824, and the INT constant 27648. What does it write?
options:
  - { text: '0, because two whole numbers are divided and the fraction is dropped', correct: true, feedback: 'Right. Move the raw value into a REAL variable first, then divide by 27648.0.' }
  - { text: '0.5, because the result variable is a REAL', feedback: 'The division has already dropped the fraction before the result is written.' }
  - { text: '1, because the division rounds 0.5 up', feedback: 'A division of whole numbers drops the fraction toward zero, it does not round.' }
```

```quiz
question: In the oven of the worked example, TempRaw is 2600 and TargetRaw is 300. What does rung 7 send to HeaterPct?
options:
  - { text: '0.0, because the error is -10.0 and the LIMIT box holds -40.0 at its lower edge', correct: true, feedback: 'Right. 130.0 °C is above the 120.0 °C target, so the heater gets 0 percent.' }
  - { text: '-40.0, because 4.0 times -10.0 is -40.0', feedback: 'That is what rung 6 writes into Power. The LIMIT box of rung 7 never gives less than 0.0.' }
  - { text: '40.0, because the heater uses the size of the error', feedback: 'The SUB box keeps the sign: an oven above its target gives a negative error.' }
```

## What you will do in the practice

The starter `src/TankLevel.ld.json` declares the three `INT` inputs (`LevelRaw`, `SetPointRaw`, `DrainRaw`) and the four outputs (`FillCmd`, `DrainCmd`, `LevelShown`, `Green`), and has no rungs. You will scale the level and the set point to metres with boxes, drive `FillCmd` at 800 percent for each metre of error, held between 0 and 100 percent, pass `DrainRaw` to `DrainCmd` in percent, show the level on `LevelShown`, and light `Green` while the level is within 5 percent of the set point. The scenario raises the set point to 0.5 m at {{t:200}} ms and opens the drain potentiometer to 40 percent at {{t:40000}} ms.

Nine `REAL` variables are declared for the work in between, so you declare none: `LevelF`, `SetF` and `DrainF` hold the raw values as `REAL`; `LevelM` and `SetM` hold metres; `Err` is the error; `Band`, `Lo` and `Hi` are the 5 percent of the set point and the two edges of the green band.

Save your program and press {{ui:learn.check}}.
