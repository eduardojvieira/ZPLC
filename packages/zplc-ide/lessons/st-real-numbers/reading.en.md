## Numbers with a fraction

An `INT` holds a whole number. A reading of 21.4 degrees does not fit in an `INT`, so many sensors send **tenths of a degree**: 214 stands for 21.4 degrees. The program then works with whole numbers, and a fraction appears only when it divides.

A `REAL` holds a number with a fraction, such as 9.6 or 0.5. In Structured Text a `REAL` constant has a decimal point: `10.0`.

## Dividing INT values cuts the fraction

When both sides of a division are `INT`, the division is an `INT` division: it gives a whole number and drops the rest, towards zero. ZPLC ran these:

```st
96 / 10      (* 9 *)
-95 / 10     (* -9, not -10 *)
```

The type of the result is decided by the two numbers that go into the division, not by the variable that receives it. Storing `Tenths / 10` in a `REAL` variable does not bring the fraction back: the division is done first, gives 9, and the variable holds 9.

## INT_TO_REAL and REAL_TO_INT

To keep the fraction, change one side of the division into a `REAL` before the division:

```st
INT_TO_REAL(Tenths) / 10.0     (* 9.6 when Tenths is 96 *)
```

`INT_TO_REAL` gives the `REAL` with the same value. When an expression mixes an `INT` and a `REAL`, ZPLC also widens the `INT` by itself, but the call shows where the fraction starts.

The way back is `REAL_TO_INT`. It **rounds to the nearest whole number**. ZPLC never does this step by itself: a line such as `Whole := 40.7;` is refused with "Type mismatch: a value of type REAL cannot be used where INT is expected. IEC 61131-3 converts implicitly only to a wider type of the same kind; convert it explicitly, for example with REAL_TO_INT".

What does it do with a number exactly half way between two whole numbers? ZPLC ran both ways on seven readings:

| Tenths | `Tenths / 10` (INT) | `REAL_TO_INT(INT_TO_REAL(Tenths) / 10.0)` |
| ------ | ------------------- | ----------------------------------------- |
| 96     | 9                   | 10                                        |
| 95     | 9                   | 10                                        |
| 105    | 10                  | 10                                        |
| 85     | 8                   | 8                                         |
| 75     | 7                   | 8                                         |
| -95    | -9                  | -10                                       |
| -85    | -8                  | -8                                        |

A half does not always go up. 9.5 went to 10, 10.5 also went to 10, 8.5 went to 8, 7.5 went to 8, and the same happened below zero: -9.5 went to -10 and -8.5 went to -8. In every run a half went to the **even** neighbour. `REAL_TO_INT` of 0.5, 1.5, 2.5 and 3.5 gave 0, 2, 2 and 4. `INT` division never rounds: it drops the fraction.

## Worked example

A boiler has a pressure transmitter that sends the pressure as an `INT` in tenths of a bar: 96 means 9.6 bar. The program has to work with whole bars. The lamp `CutOn` comes ON when the whole-bar value is 10 or more, with the fraction dropped by an `INT` division, and `RoundedOn` does the same with the value rounded by `REAL_TO_INT`. Three switches stand for the transmitter: `Pick1` gives 96, `Pick2` gives 95 and `Pick3` gives 105.

```st
PROGRAM Boiler
VAR_INPUT Pick1 AT %I0.0 : BOOL; Pick2 AT %I0.1 : BOOL; Pick3 AT %I0.2 : BOOL; END_VAR
VAR_OUTPUT CutOn AT %QX0.0 : BOOL; RoundedOn AT %QX0.1 : BOOL; END_VAR
VAR Tenths : INT; Cut : INT; Rounded : INT; END_VAR
Tenths := 0;
IF Pick1 THEN Tenths := 96;
ELSIF Pick2 THEN Tenths := 95;
ELSIF Pick3 THEN Tenths := 105;
END_IF;
Cut := Tenths / 10;
Rounded := REAL_TO_INT(INT_TO_REAL(Tenths) / 10.0);
CutOn := Cut >= 10;
RoundedOn := Rounded >= 10;
END_PROGRAM
```

ZPLC ran this program with one switch at a time. With `Pick1`, from {{t:100}} ms to {{t:300}} ms, the pressure was 9.6 bar: `Cut` was 9 and `CutOn` stayed OFF, `Rounded` was 10 and `RoundedOn` came ON. With `Pick2`, from {{t:300}} ms to {{t:500}} ms, the pressure was 9.5 bar, exactly half way: `Cut` was 9 and `Rounded` was 10, so again only `RoundedOn` was ON. With `Pick3`, from {{t:500}} ms to {{t:700}} ms, the pressure was 10.5 bar: `Cut` was 10, so `CutOn` came ON, and `Rounded` was also 10, not 11.

```timing
span: 800
signals:
  - { name: Pick1, edges: [100, 300] }
  - { name: Pick2, edges: [300, 500] }
  - { name: Pick3, edges: [500, 700] }
  - { name: CutOn, edges: [500, 700] }
  - { name: RoundedOn, edges: [100, 700] }
caption: At 9.6 and 9.5 bar only the rounded value reaches 10; at 10.5 bar both do
```

The two lamps differ because `Cut` drops the fraction in an `INT` division before anything could round it, and `Rounded` keeps it until `REAL_TO_INT`.

## Common mistakes

- Expecting a `REAL` variable to rescue an `INT` division. `Ratio := Tenths / 10;` divides first. With 96 it stores 9, not 9.6.
- Converting after the division. `INT_TO_REAL(Tenths / 10)` is a `REAL` that already lost its fraction: with 96 it gives 9, and `REAL_TO_INT` of it is 9 again.
- Assigning a `REAL` to an `INT` without `REAL_TO_INT`. The compiler refuses it.
- Expecting `REAL_TO_INT` to send a half up. In the runs a half went to the even neighbour: 9.5 to 10, but 10.5 to 10 and 8.5 to 8.
- Expecting an `INT` division to round. It drops the fraction towards zero: -9.5 gave -9.

## Check yourself

```quiz
question: Tenths is 96 and Whole is an INT. What does the line Whole := Tenths / 10; store?
options:
  - { text: '9', correct: true, feedback: 'Yes. Both sides are INT, so the division is an INT division and drops the .6. In the run Cut was 9.' }
  - { text: '10', feedback: 'An INT division does not round. In the run Cut was 9 and CutOn stayed OFF.' }
  - { text: '9.6', feedback: 'An INT cannot hold a fraction, and the fraction is gone before the variable receives anything.' }
```

```quiz
question: Rounded := REAL_TO_INT(INT_TO_REAL(Tenths) / 10.0); with Tenths at 85 (8.5 bar). What does Rounded hold?
options:
  - { text: '8', correct: true, feedback: 'Right. A half goes to the even neighbour, so 8.5 gives 8. In the runs 9.5 gave 10 and 10.5 gave 10.' }
  - { text: '9', feedback: 'A half does not always go up. In the runs 8.5 gave 8 and 7.5 gave 8.' }
  - { text: 'Nothing: the compiler refuses the line', feedback: 'The line is correct: INT_TO_REAL makes the division a REAL division and REAL_TO_INT is the explicit way back.' }
```

```quiz
question: Which line keeps the fraction of the division of Tenths by 10?
options:
  - { text: 'INT_TO_REAL(Tenths) / 10.0', correct: true, feedback: 'Yes. One side is a REAL before the division, so the division is a REAL division. With 96 it gives 9.6.' }
  - { text: 'INT_TO_REAL(Tenths / 10)', feedback: 'The division inside the brackets is still an INT division and gives 9. The conversion comes too late.' }
  - { text: 'REAL_TO_INT(Tenths / 10)', feedback: 'Tenths / 10 is an INT division and gives 9 before REAL_TO_INT sees it, so there is no fraction left to round.' }
```

## What you will do in the practice

A cold store has three temperature probes that send tenths of a degree. The starting program divides the sum of the three readings by three in `INT`, and it takes no notice of a probe that has failed. You will make `Mean` the average of the probes that work, rounded to the nearest tenth, then press {{ui:learn.check}}. The scenario goes through six sets of readings in {{t:800}} ms, some with negative readings and some with a failed probe.
