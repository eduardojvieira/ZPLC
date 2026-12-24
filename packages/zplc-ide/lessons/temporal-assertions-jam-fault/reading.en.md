## Proving when, not only what

A program can give the right answer at the wrong time: a valve that closes too soon, a belt that stops for a moment and starts again. To prove timing, a scenario does not look at the program once. It runs the program on a virtual clock. At every tick it applies the input changes of that time, runs one scan, and records the outputs. Each record is a **sample**.

An **assertion** is a question about those samples, and each kind asks a different one. A question that looks at one sample cannot see what happens between two of them.

| Kind      | The question it asks of the samples                                                                                                                                                                                                  |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `AT`      | At this one sample, do the outputs have these values?                                                                                                                                                                                |
| `WITHIN`  | At some sample of a window, do the outputs have these values? A window of length 0 is one sample.                                                                                                                                    |
| `FOR`     | At every sample of a window, do the outputs have these values?                                                                                                                                                                       |
| `UNTIL`   | From a time on, do the outputs have these values at every sample before the first sample at which a named input has a given value? The sample of that event itself is not checked, and if the event never comes the assertion fails. |
| `RISING`  | Does an output go ON between two consecutive samples, with the second one inside the window?                                                                                                                                         |
| `FALLING` | The same for going OFF.                                                                                                                                                                                                              |
| `NEVER`   | Is there no sample at all, in the whole run, at which the outputs have these values?                                                                                                                                                 |

The timing diagram below is from a run of the worked example. The bar marks the window of its `UNTIL` assertion.

```timing
span: 6000
signals:
  - { name: Start, edges: [1000, 1100, 5000, 5100] }
  - { name: LevelHigh, edges: [4000] }
  - { name: Valve, edges: [1000, 4000] }
  - { name: FullLamp, edges: [4000] }
marks:
  - { from: 1000, to: 4000, label: 'UNTIL LevelHigh' }
caption: 'The valve opens with the start press and closes in the same sample in which the level is high'
```

## Worked example

A tank is filled through a valve. `Start` is a push button, `LevelHigh` is a level switch that is TRUE while the tank is full, `Valve` is the fill valve and `FullLamp` shows a full tank. The valve must open with the press of `Start`, stay open until the tank is full, and never be open while the tank is full.

```st
PROGRAM Tank
VAR_INPUT
    Start AT %I0.0 : BOOL;
    LevelHigh AT %I0.1 : BOOL;
END_VAR
VAR_OUTPUT
    Valve AT %Q0.0 : BOOL;
    FullLamp AT %Q0.1 : BOOL;
END_VAR
VAR
    Filling : BOOL;
END_VAR
IF Start THEN
    Filling := TRUE;
END_IF;
IF LevelHigh THEN
    Filling := FALSE;
END_IF;
Valve := Filling;
FullLamp := LevelHigh;
END_PROGRAM
```

In the scenario, `Start` is pressed at 1 s and at 5 s, and `LevelHigh` turns ON at 4 s. The scenario holds seven assertions, one of each kind in the table, and the run passed all of them:

- `AT` at 2 s: `Valve` is ON.
- `WITHIN` from 1 s, window 0.1 s: `Valve` is ON. The first matching sample is the one at 1 s.
- `FOR` from 1 s, length 2 s: `Valve` is ON at every sample from 1 s to 3 s.
- `UNTIL` from 1 s, until `LevelHigh` is ON: `Valve` is ON at every sample from 1 s up to the one before 4 s. At 4 s `Valve` is already OFF, and the assertion still passes, because that sample is the event and is not checked.
- `RISING` from 1 s, window 0.1 s: `Valve` goes ON at 1 s.
- `FALLING` at 4 s, window 0: `Valve` goes OFF at 4 s.
- `NEVER` `Valve` ON with `FullLamp` ON: no sample has both. The second press of `Start`, at 5 s, with the tank full, left `Valve` OFF.

## Common mistakes

- Proving a duration with `AT`. A second program, in which a timer closes the valve 2 s after it opens, passed the `AT` at 2 s and the `WITHIN` and the `RISING` too. The `FOR` failed at 3 s, the `UNTIL` failed at 3 s and the `FALLING` failed at 4 s, because the valve had already closed.
- Putting a window where the event is not. A `WITHIN` from 1.2 s with a window of 0.1 s passed on the good program, because the valve was still ON. A `RISING` over the same window failed: the valve had gone ON at 1 s, before the window began.
- Forgetting that `UNTIL` needs its event. Run without the rise of `LevelHigh`, the `UNTIL` failed at 6 s, the end of the scenario, although the valve did nothing wrong.
- Looking for the inputs or the internal memory in a condition. The conditions of an assertion name outputs. Only the `until` of an `UNTIL` names an input.

## Check yourself

```quiz
question: 'A program closes the tank valve 2 s after it opens, before the tank is full. Which of these assertions of the worked example catches it?'
options:
  - { text: 'FOR from 1 s, length 2 s', correct: true, feedback: 'Yes. In the bad run the valve was OFF at the sample of 3 s, and the FOR covers that sample: it failed at 3 s.' }
  - { text: 'AT at 2 s', feedback: 'The bad run still had the valve ON at 2 s, so this assertion passed.' }
  - { text: 'RISING from 1 s, window 0.1 s', feedback: 'The valve did go ON at 1 s in the bad run, so this assertion passed. It says nothing about the closing.' }
```

```quiz
question: 'In the good run the valve turns OFF at 4 s, in the same sample in which LevelHigh turns ON. Does the UNTIL assertion pass?'
options:
  - { text: 'Yes, because the sample of the event is not checked', correct: true, feedback: 'Right. The UNTIL checks the samples before the event: from 1 s up to the one before 4 s the valve was ON.' }
  - { text: 'No, because the valve is OFF at 4 s', feedback: 'The sample at 4 s is the event itself. Only the samples before it have to match.' }
  - { text: 'No, because UNTIL needs the valve to stay ON after LevelHigh', feedback: 'UNTIL says nothing about what happens after the event.' }
```

## What you will do in the practice

The starter has the declarations of the conveyor and two copies: the belt follows `Start` and the lamp follows the jam sensor. The scenario of the practice has {{assertions}} assertions of seven kinds, and they read the same way as the table above. Start is pressed at {{t:0}} ms. A jam appears at {{t:30}} ms and clears at {{t:50}} ms. Reset is pressed at {{t:40}} ms, while the jam is present, and at {{t:60}} ms, after it cleared. Start is pressed again at {{t:80}} ms.

The second half asks one thing more. Start is held down from {{t:110}} ms. A jam comes at {{t:120}} ms and goes at {{t:130}} ms, and Reset releases the fault at {{t:140}} ms with Start still down. The belt must stay OFF: that Start is older than the jam. It runs again with the new press at {{t:180}} ms. You will write the program that makes the belt and the fault lamp do what the assertions ask, press {{ui:learn.check}}, and then match each assertion to the trace.
