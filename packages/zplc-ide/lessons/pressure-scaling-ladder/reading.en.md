## A whole program from a number

In the lesson on analog scaling one rung was missing and you added it. This time the page of the program is empty except for its variables: you decide every rung. The machine is an air tank. A compressor fills it, the tools of a workshop use the air, and a pressure transmitter says how full it is. The program has two jobs: turn the counts of the transmitter into bar, and use that number to start and stop the compressor.

## A zero that is not zero

Many transmitters send a current from **4 mA to 20 mA**. The lowest value of the measurement is 4 mA, not 0 mA, and that 4 mA is called a **live zero**. A healthy transmitter never sends less than about 4 mA, so a current near 0 mA means a cut wire or a dead transmitter, and the program can tell that apart from an empty tank.

The analog input card turns the current into counts. On the card of the practice, 0 mA reads 0 counts and 20 mA reads 4000 counts, so 4 mA reads 800 counts. The measurement uses only the counts from 800 to 4000. Their **span**, the distance from the lowest to the highest, is 3200 counts, not 4000.

## Scaling with an offset

The scaling of the lesson on analog scaling started at 0 counts. With a live zero, the program first takes the zero away and then scales what is left:

`value = (counts - zero counts) * span of the value / span of the counts + lowest value`

Each operation is a box of its own: `SUB` for the zero, `MUL` for the span of the value, `DIV` for the span of the counts, and an `ADD` or a `SUB` when the lowest value of the measurement is not zero. The two rules of whole-number arithmetic still hold: multiply before you divide, because a division drops the part below its divisor, and choose a `DINT` for the product when it can grow past 32767.

## Worked example

A freezer has a temperature transmitter that sends 4 mA at -30.0 °C and 20 mA at +20.0 °C, on the same card: 800 counts to 4000 counts. The program works in tenths of a degree, so the span of the value is 500 tenths and its lowest value is -300 tenths. A lamp, `Warm`, must light at -18.0 °C and above.

```ld-figure
src: reading/freezer.ld.json
rung: 3
caption: Counts to tenths of a degree, in four boxes, the zero, the two spans and the lowest value
```

Work out the counts of 1312 by hand. `Offset` is 1312 - 800 = 512. `Product` is 512 * 500 = 256 000, which already does not fit in an `INT`. `Tenths` is 256 000 / 3200 = 80, and `Temp` is 80 - 300 = -220, that is -22.0 °C. At full scale the product is 3200 * 500 = 1 600 000, so `Product` is a `DINT`.

In the try-it below, two buttons stand in for the transmitter: each press of `Warmer` adds 64 counts, which are 1.0 °C, and each press of `Colder` takes 64 counts away. The freezer starts at 1312 counts. Press `Warmer` four times, watching the lamp, then press `Colder` once.

```ld-try
src: reading/freezer.ld.json
inputs:
  - { name: Warmer, kind: push }
  - { name: Colder, kind: push }
outputs: [Warm]
caption: Four presses of Warmer take the freezer from -22.0 °C to -18.0 °C
```

After four presses the counts are 1568: 768 * 500 = 384 000, divided by 3200 it is 120, and 120 - 300 is -180, so `Warm` lights. One press of `Colder` takes the counts to 1504 and the temperature to -19.0 °C, and the lamp goes out.

## Two limits for one machine

The lamp of the freezer has one limit, and that is right for a lamp: it says which side of the limit the temperature is on. A motor is different. A compressor that starts below 7.0 bar and stops at 7.0 bar runs for one scan, lifts the pressure over the limit, stops, lets it fall back under it, and starts again: it would start and stop many times a second. Each start wears the motor and its contactor.

So a machine that fills or heats gets **two limits**: it starts at the lower one and stops at the upper one, and between them it keeps doing what it was doing. A room heater set to start at 19 °C and stop at 21 °C heats from 19 °C up to 21 °C, then rests while the room cools back to 19 °C. The gap between the two limits is how long the machine runs and rests. The program has to remember, between the two limits, whether the machine is filling or resting, because the pressure alone does not say it.

## Common mistakes

- Forgetting the live zero. Without the `SUB`, 800 counts read as 2.5 bar instead of 0.0 bar, and every limit is reached too early.
- Dividing by the full scale of the card, 4000 counts, instead of the span of the measurement, 3200 counts.
- Dividing before multiplying, which gives 0 for every count below the top of the scale.
- Comparing a value in tenths of a bar with a limit written in bar, such as 6 instead of 60.
- Starting and stopping a motor at one limit. It starts and stops on almost every scan.

> [!WARNING]
> The limits of a compressor in the program keep it working well. What keeps a tank from bursting is a safety valve and a pressure switch wired outside the PLC, and it never depends on the program.

## Check yourself

```quiz
question: A transmitter of 4 to 20 mA reads 800 counts at 4 mA and 4000 counts at 20 mA, for 0 to 100 percent. What does 2400 counts read?
options:
  - { text: '50 percent', correct: true, feedback: 'Right. 2400 - 800 is 1600, half of the span of 3200 counts.' }
  - { text: '60 percent', feedback: 'That is 2400 out of 4000: it forgets the live zero of 800 counts.' }
  - { text: '75 percent', feedback: 'The counts start at 800, not at 0, and the span is 3200 counts.' }
```

```quiz
question: A pump must keep a tank between two levels. Which is right?
options:
  - { text: 'Start it at the lower level and stop it at the upper level, and between them leave it as it is', correct: true, feedback: 'Right. Between the two limits the pump keeps doing what it was doing, so it runs and rests in long stretches.' }
  - { text: 'Run it while the level is below the middle of the two levels', feedback: 'That is one limit: the pump starts and stops around it on almost every scan.' }
  - { text: 'Stop it at the lower level and start it at the upper level', feedback: 'That is the wrong way around: the pump would stop when the tank needs it most.' }
```

```quiz
question: In the freezer, Product is Offset times 500. Why is it a DINT?
options:
  - { text: 'At full scale it is 1 600 000, far above the 32767 that an INT holds', correct: true, feedback: 'Right. An INT would wrap around with no error and the temperature would be wrong.' }
  - { text: 'Because the temperature can be negative', feedback: 'An INT holds negative numbers too. The problem is the size of the product.' }
  - { text: 'Because DIV needs a DINT', feedback: 'DIV works on an INT as well. The product has to fit in its variable.' }
```

## What you will do in the practice

An air tank, a compressor and a transmitter of 4 to 20 mA for 0.0 to 10.0 bar. The starting program has its variables and no rung. You will draw two rungs that stand in for the tank, the rung that turns the counts into tenths of a bar, and the rungs that run the compressor between 6.0 and 8.0 bar while `Run` is ON and light `LowAir` below 3.5 bar. Then press {{ui:learn.check}}. The scenario lasts {{t:2800}} ms: it switches `Run` ON and later OFF.
