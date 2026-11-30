## A stop that must stay stopped

Some signals last only a moment. A sensor sees a broken bottle for a tenth of a second, and then it is over. When a signal like that means that something went wrong, the machine has to do two things: stop at once, and remember. If the stop only copied the sensor, the machine would start again the moment the sensor let go, before anybody had looked at what happened.

The remedy is a **fault memory**: a variable that the event turns ON and that stays ON after the event is gone. The outputs follow the memory, not the sensor. A person ends the fault on purpose, with a push button.

The timing diagram below is from a run of the worked example. The sensor is ON for a tenth of a second, and the lamp stays ON for more than three seconds.

```timing
span: 8000
signals:
  - { name: Run, edges: [1000, 4000, 7000] }
  - { name: Splash, edges: [3000, 3100] }
  - { name: CoverClosed, edges: [0, 4000, 6000] }
  - { name: Ack, edges: [5000, 5200, 6200, 6400] }
  - { name: BreakLamp, edges: [3000, 6200] }
  - { name: Pump, edges: [1000, 3000, 7000] }
caption: 'The lamp lights with the splash and goes out only with an Ack given while the cover is closed'
```

## Worked example

A bottle washer has four inputs. `Run` is a selector that the operator turns ON. `Splash` is TRUE while a sensor sees a broken bottle, and it is a short pulse. `CoverClosed` is TRUE while the cover is shut. `Ack` is a push button. The pump must run while `Run` is ON and stop at once when a bottle breaks. It must stay stopped, with `BreakLamp` ON, until the operator presses `Ack` with the cover closed.

```st
PROGRAM Washer
VAR_INPUT
    Run AT %I0.0 : BOOL;
    Splash AT %I0.1 : BOOL;
    Ack AT %I0.2 : BOOL;
    CoverClosed AT %I0.3 : BOOL;
END_VAR
VAR_OUTPUT
    Pump AT %Q0.0 : BOOL;
    BreakLamp AT %Q0.1 : BOOL;
END_VAR
VAR
    Broken : BOOL;
END_VAR
IF Splash THEN
    Broken := TRUE;
END_IF;
IF Ack AND CoverClosed THEN
    Broken := FALSE;
END_IF;
Pump := Run AND NOT Broken;
BreakLamp := Broken;
END_PROGRAM
```

ZPLC ran this program against a scenario of 8 s. `Run` goes ON at 1 s and `Pump` follows in the same scan. At 3 s `Splash` is ON for 0.1 s: `Pump` goes OFF and `BreakLamp` goes ON in that scan, and `BreakLamp` stays ON after `Splash` falls at 3.1 s. At 4 s the operator turns `Run` OFF and opens the cover. The first press of `Ack`, at 5 s, changes nothing, because the cover is still open. At 6 s the cover is closed, and the press of `Ack` at 6.2 s turns `BreakLamp` OFF. `Run` goes ON again at 7 s and `Pump` follows.

The splash sensor gives only a short pulse, so by the time anyone presses `Ack` it is long over.

## Common mistakes

- Copying the sensor to the lamp, as in `BreakLamp := Splash;`. In the run the lamp would light for 0.1 s, from 3 s to 3.1 s, and nobody would see it.
- Stopping the pump with the sensor and no memory, as in `Pump := Run AND NOT Splash;`. In the run the pump stops at 3 s and is back ON at 3.1 s, as soon as the pulse ends.
- Expecting any press of the push button to end the fault. In the example `Ack` counts only with the cover closed, and the press at 5 s did nothing.
- Writing the memory and never reading it. A variable that no output follows stops nothing.

## Check yourself

```quiz
question: 'In the washer run, Splash is ON for only 0.1 s. Why is BreakLamp still ON at 5 s?'
options:
  - { text: 'The splash set the memory, and nothing has cleared it yet', correct: true, feedback: 'Yes. The memory was set at 3 s and cleared only at 6.2 s, by the press of Ack with the cover closed.' }
  - { text: 'Splash stays ON until the operator presses Ack', feedback: 'In the run Splash fell at 3.1 s. The lamp follows the memory, not the sensor.' }
  - { text: 'BreakLamp follows Run', feedback: 'Run was turned OFF at 4 s and the lamp stayed ON. The lamp follows the memory.' }
```

```quiz
question: 'The operator presses Ack at 5 s with the cover open. What does the run show?'
options:
  - { text: 'Nothing changes: BreakLamp stays ON and Pump stays OFF', correct: true, feedback: 'Right. The memory is cleared only when Ack and CoverClosed are TRUE together, and the cover was still open.' }
  - { text: 'BreakLamp goes OFF', feedback: 'It went OFF only at 6.2 s, with the cover closed.' }
  - { text: 'Pump starts again', feedback: 'Pump needs Run ON and the memory clear. At 5 s Run was OFF and the memory was still set.' }
```

## What you will do in the practice

A sorting conveyor has a Start, a Stop and a Reset push button, three part sensors and a jam sensor. The starter already sorts: a metal part found at the classifier makes the diverter fire when the part reaches it. Its belt ignores the jam: at {{t:50}} ms the plant reports a jam, `FaultLamp` lights and the belt keeps running. You will make the jam stop the belt, and you will decide what Reset may and may not do, then press {{ui:learn.check}}. The scenario lasts {{t:80}} ms, and the jam stays from {{t:50}} ms to the end.
