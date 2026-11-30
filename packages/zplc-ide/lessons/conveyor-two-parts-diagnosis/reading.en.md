## Two parts, one decision

Two sensors along a line see the same part at different moments. The first sensor sees that the part is, say, too tall. A little later the part reaches the second sensor, where the machine must act on it, and the first sensor no longer sees the part. If the program only looks at the signals of this moment, the decision is lost on the way.

The program has to carry what the first sensor saw to the place where the decision is made: it needs a **memory** between the two sensors. That memory belongs to one part. When the next part comes, the memory must not still be talking about the one before.

To check a program like this you do not test it with one part. You write a **schedule**, a table of the changes of every input at their times, you predict the outputs from it, and you run the same schedule every time. A schedule with two parts, one that must be acted on and one that must not, shows what a single part cannot show.

## Worked example

A bottle line has an eye `TooTall` at the first station, a sensor `AtArm` that is TRUE while a bottle stands in front of the reject arm, and a switch `ArmOut` that closes when the arm has reached the end of its stroke. The output `Arm` pushes a bottle off the line. The arm must push a tall bottle and no other.

```st
PROGRAM Sorter
VAR_INPUT
    TooTall AT %I0.0 : BOOL;
    AtArm AT %I0.1 : BOOL;
    ArmOut AT %I0.2 : BOOL;
END_VAR
VAR_OUTPUT
    Arm AT %Q0.0 : BOOL;
END_VAR
VAR
    Remembered : BOOL;
END_VAR
IF TooTall THEN
    Remembered := TRUE;
END_IF;
IF ArmOut THEN
    Remembered := FALSE;
END_IF;
Arm := Remembered AND AtArm;
END_PROGRAM
```

The schedule has two bottles. Read it before the run and predict `Arm`.

| Time  | What changes                                      |
| ----- | ------------------------------------------------- |
| 1 s   | `TooTall` turns ON: the first bottle is tall      |
| 1.2 s | `TooTall` turns OFF                               |
| 2 s   | `AtArm` turns ON: the first bottle is at the arm  |
| 2.4 s | `ArmOut` turns ON                                 |
| 2.6 s | `AtArm` turns OFF                                 |
| 2.8 s | `ArmOut` turns OFF                                |
| 4 s   | `AtArm` turns ON: the second bottle is at the arm |
| 4.6 s | `AtArm` turns OFF                                 |

ZPLC ran the program against this schedule. `Arm` went ON at 2 s, when the first bottle reached the arm, and OFF at 2.4 s, when `ArmOut` closed. It stayed OFF for the second bottle, which `TooTall` never saw.

```timing
span: 7000
signals:
  - { name: TooTall, edges: [1000, 1200] }
  - { name: AtArm, edges: [2000, 2600, 4000, 4600] }
  - { name: ArmOut, edges: [2400, 2800] }
  - { name: Arm, edges: [2000, 2400] }
caption: 'The arm acts on the first bottle, which TooTall saw before it reached the arm, and not on the second'
```

The trace holds only the outputs. The memory `Remembered` is not in it. What the run shows is what the memory made `Arm` do.

## Common mistakes

- Driving the arm from the first sensor, as in `Arm := TooTall AND AtArm;`. In the run the two signals are never TRUE together, because `TooTall` ended at 1.2 s and `AtArm` began at 2 s, and `Arm` never went ON.
- Never letting the memory go. Without the `IF ArmOut` statement, `Arm` also went ON from 4 s to 4.6 s, for the second bottle, which was not tall.
- Reading the trace as if it showed the program. The trace shows only what the outputs did at each sample. To know what the memory held, work it out from the schedule. With the first bottle alone, the program with no clearing and the right one both turned `Arm` ON at 2 s. They differed only in when it went OFF, at 2.6 s and at 2.4 s. Only the second bottle shows that one of them pushes a bottle it must not.
- Predicting from the inputs of one moment. Predict from the schedule, in order, and ask at each change what the memory holds.

## Check yourself

```quiz
question: 'In the sorter run, why does the arm not push the second bottle?'
options:
  - { text: 'The memory was cleared when ArmOut closed, and TooTall did not see the second bottle', correct: true, feedback: 'Yes. Without the clearing, the run also showed Arm ON from 4 s to 4.6 s.' }
  - { text: 'AtArm was OFF when the second bottle came', feedback: 'AtArm was ON from 4 s to 4.6 s, as for the first bottle. The difference is the memory.' }
  - { text: 'ArmOut was still ON', feedback: 'ArmOut turned OFF at 2.8 s, long before the second bottle.' }
```

```quiz
question: 'Why does Arm := TooTall AND AtArm; never move the arm in this schedule?'
options:
  - { text: 'TooTall and AtArm are never TRUE together', correct: true, feedback: 'Right. TooTall was ON from 1 s to 1.2 s and AtArm from 2 s to 2.6 s, so the AND was FALSE at every sample.' }
  - { text: 'The AND needs three inputs', feedback: 'An AND takes as many as are written. The problem is the moments at which the two signals are TRUE.' }
  - { text: 'The first bottle was not tall', feedback: 'The first bottle was tall: TooTall turned ON at 1 s.' }
```

## What you will do in the practice

A conveyor has a classifier with a metal sensor and a diverter further along. The starter copies the Start push button to the belt, so the belt stops as soon as Start is released, and it never diverts. The schedule of the practice has two parts: the first is metal and the second is not. Before you run, read the schedule and write what `DiverterCommand` should do at {{t:30}} ms and at {{t:70}} ms. Then correct the program and press {{ui:learn.check}}. The scenario lasts {{t:80}} ms.
