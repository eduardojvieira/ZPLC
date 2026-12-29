## The machine

This station joins two parts into one: a lid arrives on `LidBelt`, a base arrives on `BaseBelt`, the next belt in the line, and a two-axis pick-and-place unit lifts the lid with a vacuum pad and sets it onto the base. Once the lid is in place, the stop blade on the base belt opens and the finished assembly rides out onto `ExitBelt` to the remover.

![The two-axis assembly scene as the 3D view opens it. Three belt conveyors stand in one line that crosses the picture at an angle and carries towards the left and away: LidBelt on the right, BaseBelt in the middle, and ExitBelt on the left, which ends at the bin Remover1. Cyan corner marks show where LidEmitter puts a lid, at the right end of LidBelt, and where BaseEmitter puts a base, on BaseBelt. LidEye and LidBlade are at the left end of LidBelt; BaseEye and BaseBlade are at the left end of BaseBelt. Behind these two belts stands the frame of Pick1, a two-axis pick and place, whose blue vertical axis hangs over LidBelt. StartButton stands in front of the right end of LidBelt, and StackLight1 beside the bin. Each part has a label with its name, its kind and the variables and signals of the program that are wired to it.](images/machine.en.png)

The image and the tables show thirteen of its parts. The tables say what each one is in a real plant and what its signals mean to your program. The PLC variable is the name the program uses: the plant map of the lesson binds each signal of the scene to it.

| Part          | Kind                    | What it is in a real plant                                                                                    |
| ------------- | ----------------------- | ------------------------------------------------------------------------------------------------------------- |
| `LidBelt`     | Belt conveyor           | A motor-driven belt that carries goods along a line, the base of most packing and sorting lines.              |
| `BaseBelt`    | Belt conveyor           | A motor-driven belt that carries goods along a line, the base of most packing and sorting lines.              |
| `ExitBelt`    | Belt conveyor           | A motor-driven belt that carries goods along a line, the base of most packing and sorting lines.              |
| `LidEmitter`  | Item emitter            | Stands for whatever feeds the line: the machine before it, an operator, or a magazine that releases one item. |
| `BaseEmitter` | Item emitter            | Stands for whatever feeds the line: the machine before it, an operator, or a magazine that releases one item. |
| `LidBlade`    | Stop blade              | A plate that rises across the belt to hold items back until they are let through.                             |
| `BaseBlade`   | Stop blade              | A plate that rises across the belt to hold items back until they are let through.                             |
| `LidEye`      | Diffuse optical sensor  | A photoelectric sensor that sends out light and sees it bounce back off an object in front of it.             |
| `BaseEye`     | Diffuse optical sensor  | A photoelectric sensor that sends out light and sees it bounce back off an object in front of it.             |
| `Pick1`       | Two-axis pick and place | A two-axis handling unit that picks an item up with a gripper and sets it down somewhere else.                |
| `Remover1`    | Item remover            | Stands for whatever takes items away at the end of the line: the next machine, a bin, or an operator.         |
| `StartButton` | Push button             | A button on the operator panel that is pressed only while a finger holds it.                                  |
| `StackLight1` | Stack light             | A tower of coloured lamps that shows from afar what the machine is doing.                                     |

| Variable    | Signal                | Direction & type  | Meaning                                                                      |
| ----------- | --------------------- | ----------------- | ---------------------------------------------------------------------------- |
| `RunLid`    | `LidBelt.run`         | PLC output · BOOL | TRUE runs the belt forward.                                                  |
| `RunBase`   | `BaseBelt.run`        | PLC output · BOOL | TRUE runs the belt forward.                                                  |
| `RunExit`   | `ExitBelt.run`        | PLC output · BOOL | TRUE runs the belt forward.                                                  |
| `EmitLid`   | `LidEmitter.emit`     | PLC output · BOOL | Each rising edge releases one item onto the line.                            |
| `EmitBase`  | `BaseEmitter.emit`    | PLC output · BOOL | Each rising edge releases one item onto the line.                            |
| `HoldLid`   | `LidBlade.extend`     | PLC output · BOOL | TRUE raises the blade across the belt; FALSE lowers it.                      |
| `HoldBase`  | `BaseBlade.extend`    | PLC output · BOOL | TRUE raises the blade across the belt; FALSE lowers it.                      |
| `LidReady`  | `LidEye.detect`       | PLC input · BOOL  | TRUE while an object is in the beam.                                         |
| `BaseReady` | `BaseEye.detect`      | PLC input · BOOL  | TRUE while an object is in the beam.                                         |
| `XAtMin`    | `Pick1.xAtMin`        | PLC input · BOOL  | TRUE when the X axis is at its start limit.                                  |
| `XAtMax`    | `Pick1.xAtMax`        | PLC input · BOOL  | TRUE when the X axis is at its end limit.                                    |
| `YAtMin`    | `Pick1.yAtMin`        | PLC input · BOOL  | TRUE when the Y axis (up) is at its lowest.                                  |
| `YAtMax`    | `Pick1.yAtMax`        | PLC input · BOOL  | TRUE when the Y axis (up) is at its highest.                                 |
| `Gripped`   | `Pick1.gripped`       | PLC input · BOOL  | TRUE while the gripper holds an item.                                        |
| `XPlus`     | `Pick1.xPlus`         | PLC output · BOOL | TRUE moves the X axis forward while it is held.                              |
| `XMinus`    | `Pick1.xMinus`        | PLC output · BOOL | TRUE moves the X axis back while it is held.                                 |
| `YPlus`     | `Pick1.yPlus`         | PLC output · BOOL | TRUE moves the Y axis up while it is held.                                   |
| `YMinus`    | `Pick1.yMinus`        | PLC output · BOOL | TRUE moves the Y axis down while it is held.                                 |
| `Grip`      | `Pick1.grip`          | PLC output · BOOL | TRUE closes the gripper (vacuum on, or jaws closed).                         |
| —           | `Remover1`            | —                 | Not wired to the PLC.                                                        |
| `Start`     | `StartButton.pressed` | PLC input · BOOL  | TRUE while the button is held down.                                          |
| `Green`     | `StackLight1.green`   | PLC output · BOOL | TRUE lights the green lamp.                                                  |
| `Amber`     | `StackLight1.amber`   | PLC output · BOOL | TRUE lights the amber lamp.                                                  |
| `ModeBtn`   | `ModeButton.pressed`  | PLC input · BOOL  | TRUE while the button is held down. It changes between automatic and manual. |
| `JogXPlus`  | `JogXPlus.pressed`    | PLC input · BOOL  | TRUE while held. In manual it moves the pad toward the base belt.            |
| `JogXMinus` | `JogXMinus.pressed`   | PLC input · BOOL  | TRUE while held. In manual it moves the pad toward the lid belt.             |
| `JogYPlus`  | `JogYPlus.pressed`    | PLC input · BOOL  | TRUE while held. In manual it moves the pad up.                              |
| `JogYMinus` | `JogYMinus.pressed`   | PLC input · BOOL  | TRUE while held. In manual it moves the pad down.                            |

Notice how `Pick1` is driven in this scene: four direction outputs (`XPlus`, `XMinus`, `YPlus`, `YMinus`) move the axes while TRUE, and four limit switches (`XAtMin`, `XAtMax`, `YAtMin`, `YAtMax`) report when an axis has reached either end.

Five of the push buttons are not in the image: `ModeBtn`, `JogXPlus`, `JogXMinus`, `JogYPlus` and `JogYMinus`. They are the subject of this lesson.

In the run of the solution, the three assemblies take about 32 s, from the Start press to the green lamp.

## Two modes, two kinds of press

A machine like this runs on its own in **automatic**: the program drives the cycle, and a press of Start begins it. But an operator sometimes has to move the pad by hand, for example to put it where a person can reach it. For that the machine has a **manual** mode. There, a **jog** button moves one axis only while the button is held: the pad stops when the finger lifts, and when the axis reaches its limit switch.

So the same panel carries two kinds of press. A jog is a press that lasts as long as the finger does. A mode change is a press that must count once, however long the finger stays down. A button gives the program the same signal for both, so the program has to treat them differently.

## A press lasts many scans

The program runs one scan every 0.01 s in the scenario of this lesson, a hundred scans a second. A finger holds a button for a fraction of a second: the scenario of this lesson holds the mode button for 0.4 s, which is about 40 scans. A rung with a plain contact on the button conducts on every one of them.

A **rising edge** is the scan in which an input has just gone from FALSE to TRUE. It lasts one scan, however long the button stays down. In Ladder, a **positive-edge contact** `(P)` gives it: it conducts for the one scan in which its variable rises, and not on the scans after, while the variable stays TRUE.

```timing
span: 600
signals:
  - { name: Button, edges: [100, 500] }
  - { name: Edge, edges: [100, 110] }
caption: A press of 0.4 s lasts about 40 scans; its rising edge lasts one scan
```

When something must happen once per press, drive it from the edge. When something must last while the button is held, drive it from the button itself.

## Worked example

A ticket machine at a car-park barrier has a button `Take` and a sensor `Empty` that is TRUE when the roll has run out. A press of `Take` must release exactly one ticket, however long the driver keeps the button down. When the roll is empty, the press must do nothing. The program also counts the tickets it has released, in a local variable `Given`.

```ld-figure
src: reading/ticket-machine.ld.json
caption: Rung 1 releases a ticket on the rising edge of Take unless Empty, and rung 2 counts it
```

Read it from the top. In rung 1 the positive-edge contact on `Take` conducts for the one scan in which `Take` rises, so the coil `Release` is TRUE for one scan, unless `Empty` opens the normally closed contact. In rung 2 a contact on `Release` adds one to `Given`, so `Given` goes up by one per ticket.

```ld-try
src: reading/ticket-machine.ld.json
inputs:
  - { name: Take, kind: push }
  - { name: Empty, kind: switch }
outputs: [Release]
timing: [Take, Release]
caption: Hold Take for a while with Empty off, then switch Empty on and press Take again
```

Press Run, then press and hold `Take` with `Empty` off: `Release` is TRUE for a single scan, however long you hold the button. Switch `Empty` on and press `Take` again: `Release` stays FALSE. In a run of this example, a press of 0.4 s with `Empty` FALSE released one ticket, and a second press with `Empty` TRUE released none.

This machine has one button and one meaning for it. The station of the practice has several buttons and not every press means the same thing, so which signal does what is for you to decide from how the machine must behave.

## Common mistakes

- Driving a job that must happen once from the level of the button. If rung 1 had a plain contact on `Take` instead of the positive-edge contact, `Release` would be TRUE on every scan of the press, and in the run a press of 0.4 s counted 40 tickets instead of one.
- Driving a job that must last while the button is held from its edge. The edge lasts one scan, so the coil would be TRUE for one scan too, not as long as the finger.
- Letting Start act in every mode. In the starting program, a Start press while the machine is in manual starts the cycle at once: in the scenario, when Start is pressed at 5.2 s, the belts run and a lid and a base are put on their belts.

> [!NOTE]
> A real manual mode also limits the speed of a jog. Here the pad always moves at the speed the scene gives it, 0.4 m/s, so the speed is not part of the practice.

## Check yourself

```quiz
question: 'In the ticket machine, Take is held for 0.4 s while Empty is FALSE. How many tickets does Given count?'
options:
  - { text: 'One', correct: true, feedback: 'Yes. The edge contact conducts for one scan, so Release is TRUE once and Given goes up by one.' }
  - { text: 'About 40, one for every scan of the press', feedback: 'That would happen with a plain contact on Take. The edge contact conducts for one scan only.' }
  - { text: 'None, because Take never changes', feedback: 'Take goes from FALSE to TRUE when the button is pressed. That change is the rising edge.' }
```

```quiz
question: 'After the first ticket, the roll runs out and Empty becomes TRUE. The driver presses Take again. What happens?'
options:
  - { text: 'Release stays FALSE and Given stays 1', correct: true, feedback: 'Right. The edge is there, but the open normally closed contact on Empty keeps Release FALSE.' }
  - { text: 'Release is TRUE for one scan and Given becomes 2', feedback: 'Empty is TRUE, so its normally closed contact is open and Release stays FALSE even on the scan of the edge.' }
  - { text: 'Release stays TRUE for as long as the button is held', feedback: 'Release never follows the button. It follows the edge, and Empty blocks that too.' }
```

## What you will do in the practice

The starting program already has the rungs of the automatic assembly cycle, and no mode. You will draw the rungs of one. The machine powers up in manual, and each press of the mode button switches between manual and automatic. In manual, the jog buttons move the pad and Start does nothing; in automatic, the cycle runs and the jog buttons do nothing. The scenario presses the mode button at {{t:13200}} ms, starts the cycle at {{t:13800}} ms, holds a jog button down in the middle of the cycle, and presses the mode button again at {{t:54000}} ms. In manual it then holds two opposite jog buttons, at {{t:56500}} and {{t:58000}} ms: nothing may move. Last, it starts a new cycle at {{t:61000}} ms, goes back to manual at {{t:62400}} ms and to automatic at {{t:64000}} ms. The machine must stay still until somebody presses `Start`. Then press {{ui:learn.check}}.
