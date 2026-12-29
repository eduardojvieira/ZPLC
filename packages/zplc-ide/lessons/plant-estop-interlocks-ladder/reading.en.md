## The machine

This is a line that lifts boxes through three levels. The emitter puts a box on the infeed belt at the bottom, lift A raises it to the second level, a transfer belt carries it across, lift B raises it to the third level, and the outfeed belt takes it to a bin. In the scenario of this lesson the emitter releases five boxes, one every 10 s from the 10th second. The start button and the emergency stop are beside the start of `Infeed`, where the boxes come in. The stack light has two lamps that your program drives: green when all five boxes have reached the top, red when the line is stopped.

![The three-level-lifts scene as the 3D view opens it. The line starts on the right, closer, and climbs towards the left: the belt Infeed at the lowest level, with cyan corner marks where Source1 puts a box; the lift LiftA; the belt Transfer at the second level; the lift LiftB; and the belt Outfeed at the third level, on tall legs, which ends at the bin TopBin. The sensor EyeFoot looks at the platform of LiftA, EyeMid at that of LiftB, and EyeTop at the end of Outfeed. A panel beside the start of Infeed carries the green StartButton and, closer, EStop1, a red emergency stop on a yellow base. StackLight1 stands between Infeed and LiftA. Each part has a label with its name, its kind and the variables and signals of the program that are wired to it.](images/machine.en.png)

The line has thirteen parts. The tables say what each one is in a real plant and what its signal means to your program. The PLC variable is the name the program uses: the plant map of the lesson binds each signal of the scene to it.

| Part          | Kind                   | What it is in a real plant                                                                                    |
| ------------- | ---------------------- | ------------------------------------------------------------------------------------------------------------- |
| `Infeed`      | Belt conveyor          | A motor-driven belt that carries goods along a line, the base of most packing and sorting lines.              |
| `Source1`     | Item emitter           | Stands for whatever feeds the line: the machine before it, an operator, or a magazine that releases one item. |
| `LiftA`       | Lift                   | A vertical conveyor that carries an item between floors or levels of a line.                                  |
| `Transfer`    | Belt conveyor          | A motor-driven belt that carries goods along a line, the base of most packing and sorting lines.              |
| `LiftB`       | Lift                   | A vertical conveyor that carries an item between floors or levels of a line.                                  |
| `Outfeed`     | Belt conveyor          | A motor-driven belt that carries goods along a line, the base of most packing and sorting lines.              |
| `TopBin`      | Item remover           | Stands for whatever takes items away at the end of the line: the next machine, a bin, or an operator.         |
| `EyeFoot`     | Diffuse optical sensor | A photoelectric sensor that sends out light and sees it bounce back off an object in front of it.             |
| `EyeMid`      | Diffuse optical sensor | A photoelectric sensor that sends out light and sees it bounce back off an object in front of it.             |
| `EyeTop`      | Diffuse optical sensor | A photoelectric sensor that sends out light and sees it bounce back off an object in front of it.             |
| `StartButton` | Push button            | A button on the operator panel that is pressed only while a finger holds it.                                  |
| `EStop1`      | Emergency stop         | The red mushroom button that stops the machine; it stays in until someone twists it to release it.            |
| `StackLight1` | Stack light            | A tower of coloured lamps that shows from afar what the machine is doing.                                     |

| Variable      | Signal                | Direction & type  | Meaning                                                                                                      |
| ------------- | --------------------- | ----------------- | ------------------------------------------------------------------------------------------------------------ |
| `RunInfeed`   | `Infeed.run`          | PLC output · BOOL | TRUE runs the belt forward.                                                                                  |
| —             | `Source1`             | —                 | Not wired to the PLC.                                                                                        |
| `AAtLow`      | `LiftA.atLevel1`      | PLC input · BOOL  | TRUE when the platform stands at level 1.                                                                    |
| `AAtHigh`     | `LiftA.atLevel2`      | PLC input · BOOL  | TRUE when the platform stands at level 2.                                                                    |
| `AUp`         | `LiftA.up`            | PLC output · BOOL | TRUE moves the platform up.                                                                                  |
| `ADown`       | `LiftA.down`          | PLC output · BOOL | TRUE moves the platform down.                                                                                |
| `ARun`        | `LiftA.run`           | PLC output · BOOL | TRUE runs the platform's belt forward.                                                                       |
| `RunTransfer` | `Transfer.run`        | PLC output · BOOL | TRUE runs the belt forward.                                                                                  |
| `BAtLow`      | `LiftB.atLevel1`      | PLC input · BOOL  | TRUE when the platform stands at level 1.                                                                    |
| `BAtHigh`     | `LiftB.atLevel2`      | PLC input · BOOL  | TRUE when the platform stands at level 2.                                                                    |
| `BUp`         | `LiftB.up`            | PLC output · BOOL | TRUE moves the platform up.                                                                                  |
| `BDown`       | `LiftB.down`          | PLC output · BOOL | TRUE moves the platform down.                                                                                |
| `BRun`        | `LiftB.run`           | PLC output · BOOL | TRUE runs the platform's belt forward.                                                                       |
| `RunOutfeed`  | `Outfeed.run`         | PLC output · BOOL | TRUE runs the belt forward.                                                                                  |
| —             | `TopBin`              | —                 | Not wired to the PLC.                                                                                        |
| `BoxOnA`      | `EyeFoot.detect`      | PLC input · BOOL  | TRUE while an object is in the beam.                                                                         |
| `BoxOnB`      | `EyeMid.detect`       | PLC input · BOOL  | TRUE while an object is in the beam.                                                                         |
| `BoxAtTop`    | `EyeTop.detect`       | PLC input · BOOL  | TRUE while an object is in the beam.                                                                         |
| `Start`       | `StartButton.pressed` | PLC input · BOOL  | TRUE while the button is held down.                                                                          |
| `EStopOk`     | `EStop1.ok`           | PLC input · BOOL  | TRUE while the button is released (its normally closed contact); FALSE when it is pushed or its wire is cut. |
| `Green`       | `StackLight1.green`   | PLC output · BOOL | TRUE lights the green lamp.                                                                                  |
| `Red`         | `StackLight1.red`     | PLC output · BOOL | TRUE lights the red lamp.                                                                                    |

A PLC output drives a part of the machine; a PLC input is what a part reports. The emitter and the bin are not wired to the PLC: the scene lets them work by themselves. The scenario, not your program, pushes and releases the emergency stop.

## A stop does not end when the button is released

An emergency stop button stays pushed in until someone twists it to release it. Its signal, `EStopOk`, is TRUE while the button is released and FALSE when it is pushed or its wire is cut. So a broken wire stops the line in the same way as a press does, and the program reads "stop" as `EStopOk` being FALSE. In Ladder, a normally open contact conducts while its variable is TRUE, and a normally closed contact conducts while it is FALSE.

Releasing the button only says that the cause of the stop is gone. It does not say that anybody wants the line to run again, and a line that starts moving by itself when the button is twisted back is dangerous for the person who is still working at it. So after a stop the line waits for a deliberate press of `Start`, and the red lamp stays lit until then.

That needs a **memory** of the stop: a local BOOL variable of the program, not wired to any part. `EStopOk` comes back to TRUE at the release, so it cannot be that memory; something the program keeps must say "the line was stopped" after the button is released. In Ladder, a **SET coil** `(S)` turns a memory on and leaves it on, a **RESET coil** `(R)` turns it off, and a contact reads it in another rung.

When a SET rung and a RESET rung of the same memory both conduct in the same scan, the rung drawn **last** wins, because ZPLC solves rungs from top to bottom.

```timing
span: 20000
signals:
  - { name: Start, edges: [200, 400, 16200, 16400, 17500, 17700] }
  - { name: EStop1, edges: [15500, 17000] }
  - { name: Red, edges: [15500, 17500] }
  - { name: RunOutfeed, edges: [200, 15500, 17500] }
caption: The scenario runs the line, pushes the emergency stop (EStop1 is high while it is pushed), presses Start with the stop still pushed, releases the stop, and presses Start again; Red stays lit from the push until that last press
```

The diagram is what a correct program does in the scenario, from a run of the solution on the plant of this lesson. The outfeed belt follows the line: it runs after the first press of `Start`, falls in the scan of the push, stays off while `Start` is pressed at 16.2 s and after the release, and runs again after the last press. Every time is the scenario's time, give or take one scan.

The machine does not stop at once. In that run lift A, which carried the first box and had been rising for about half a second, still rose about 0.1 m after its up output fell, and then stood still until the restart. The box was not dropped: the run delivered all five boxes to the bin and dropped none. The scenario does not measure this coasting; it checks the outputs.

## Worked example

A small air compressor has a motor `Motor`, a pressure switch `Demand` that is TRUE while the tank asks for air, and two temperature switches. `TooHot` is TRUE while the motor is too hot. `CoolEnough` becomes TRUE once the motor has cooled. When the motor is too hot it must stop, and it must stay off after `TooHot` goes back to FALSE, until the motor has cooled enough. Without a memory it would start again as soon as `TooHot` goes back to FALSE.

```ld-figure
src: reading/compressor.ld.json
caption: Rung 1 sets Cooling on TooHot, rung 2 resets it on CoolEnough, and rung 3 runs Motor on Demand unless Cooling is set
```

Read it from top to bottom. Rung 1 sets the memory `Cooling` when the motor is too hot. Rung 2 resets it when the motor has cooled enough. Rung 3 lets the motor run only on demand, through a normally open contact of `Demand` in series with a normally closed contact of `Cooling`, which conducts only while the memory is FALSE.

```ld-try
src: reading/compressor.ld.json
inputs:
  - { name: Demand, kind: switch }
  - { name: TooHot, kind: push }
  - { name: CoolEnough, kind: push }
outputs: [Motor]
timing: [Demand, TooHot, CoolEnough, Motor]
caption: Switch Demand on, press and release TooHot, then press and release CoolEnough
```

Press Run, then switch `Demand` on: the motor runs. Press and release `TooHot`: the motor stops, and it stays stopped after you release the button. Press and release `CoolEnough`: the motor runs again.

This compressor may start again by itself: the end of its pause is a sensor, not a person. The two conditions of this drawing also never meet in the same scan, because a motor cannot be too hot and cool at once. The line of the practice is different: its stop does not end the way the pause of the compressor does, and the conditions that act on it can be TRUE in the same scan. What the machine must do then, you decide from what it needs.

## Common mistakes

- Reading `EStopOk` as "pressed". It is TRUE while the button is released, so a rung that reacts to a normally open contact of `EStopOk` reacts while nobody pushes anything.
- Letting the line run again at the release. From the push of the stop until just before the next `Start`, the scenario checks that Red is lit and that all nine outputs are off. Switching the outputs off only while the button is pushed is not enough: the lifts would move again at the release.
- Letting `Start` win over the stop. The scenario presses `Start` at 16.2 s, with the emergency stop still pushed in, and checks that Red stays lit and that no output turns on.
- Stopping only some outputs. The scenario checks nine outputs: the three belts, and the up, down and run signals of both lifts.
- Lighting Red from a contact of `EStopOk`. At 17.3 s the button is released, yet Red must still be lit.
- Forgetting to declare the memory. Every variable the program uses is declared, and a memory of the program is a local variable.

> [!NOTE]
> On a real machine an emergency stop is wired so that it cuts the power of the drives even when the program does not work. The stop of this lesson is only what the program does with the `EStopOk` signal.

## Check yourself

```quiz
question: 'At 17.3 s the emergency stop has been released for 0.3 s and Start has not been pressed again. What must the line do?'
options:
  - { text: 'Stay stopped, with Red lit', correct: true, feedback: 'Yes. Releasing the button only says that the cause is gone; a new press of Start asks for the restart.' }
  - { text: 'Run again, because EStopOk is TRUE', feedback: 'A TRUE EStopOk says that the button is released, not that anybody asked for the line to run.' }
  - { text: 'Run the outfeed belt only, with Red lit', feedback: 'The scenario checks until the next Start that every belt and lift is off; a stopped line is stopped everywhere.' }
```

```quiz
question: In the compressor of the worked example, TooHot has gone back to FALSE, CoolEnough is still FALSE and Demand is TRUE. Does the motor run?
options:
  - { text: 'No, because Cooling is still TRUE', correct: true, feedback: 'Right. TooHot set the memory, and only CoolEnough clears it.' }
  - { text: 'Yes, because TooHot is FALSE', feedback: 'A FALSE TooHot does not clear the memory. It stays TRUE until CoolEnough turns on.' }
  - { text: 'It runs for one scan and then stops', feedback: 'Nothing clears the memory in this state, so the motor stays off scan after scan.' }
```

```quiz
question: What does EStopOk read when the wire of the emergency stop button is cut?
options:
  - { text: 'FALSE, as when the button is pushed', correct: true, feedback: 'Yes. The contact is normally closed, so a cut wire opens it and the line stops as it does for a press.' }
  - { text: 'TRUE, because nobody pushed the button', feedback: 'A TRUE would hide the cut wire. The contact is normally closed: when the circuit opens, the input reads FALSE.' }
  - { text: 'It keeps the last value it had', feedback: 'The input follows the circuit, so a cut wire reads FALSE at once.' }
```

## What you will do in the practice

The starting program declares the inputs and outputs of the line, draws the sequences of both lifts as rungs, and has no stop. You will draw the rungs so that the line stops when the emergency stop is pushed, which the scenario does at {{t:15500}} ms, stays stopped when `Start` is pressed during the stop at {{t:16200}} ms and when the button is released at {{t:17000}} ms, and runs again only after the press of Start at {{t:17500}} ms. At {{t:28100}} ms, with both lifts moving, the scenario pushes the stop once more, releases it at {{t:29000}} ms and presses `Start` at {{t:29500}} ms. Then press {{ui:learn.check}}.
