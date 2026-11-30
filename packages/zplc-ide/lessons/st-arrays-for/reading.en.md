## Several values of one kind under one name

An `ARRAY` holds several values of the same type under one name. This line declares five `INT` values:

```st
VAR Weights : ARRAY[1..5] OF INT; END_VAR
```

Each value is an **element**. Its place in the array is its **index**, written in square brackets: `Weights[1]` is the first element and `Weights[5]` is the last. The two numbers in `1..5` are the **bounds**, and you choose them. `ARRAY[0..4] OF INT` also holds five elements, from `[0]` to `[4]`, and bounds may be negative: ZPLC ran a program that wrote `[-2]` and `[2]` of an `ARRAY[-2..2]` and read the same values back.

An element whose declaration gives it no value, and that no statement has written, holds 0. ZPLC read the elements `[1]` and `[5]` of an `ARRAY[1..5] OF INT` on the first scan, before any statement wrote them, and both were 0.

## An index outside the bounds

The bounds are part of the declaration, and ZPLC checks them. When the index is a number written in the program, the build refuses it. Reading `Weights[6]` of the array above stopped the build with `Array index 6 is outside the bounds 1..5 of 'Weights'`, and `Weights[0]` stopped it in the same way.

When the index is a variable, the build cannot know its value, so it accepts the program. ZPLC built a program that read `Taken[I]` after `FOR I := 1 TO 4`, with `I` at 5 and a `Taken` of four elements, and the run of the scenario failed with `RUNTIME_FAILED`. A computed index is the same: `Weights[2+4]` was not refused by the build, and the run failed with `RUNTIME_FAILED`.

## FOR repeats a block once for each value of a counter

```st
FOR I := 1 TO 4 DO
    ...
END_FOR;
```

`I` is an `INT` variable that you declare. The loop sets it to the first value, runs the block, adds 1, runs the block again, and goes on until `I` would pass the last value. The block runs once for each value, so `I` can be the index of an element.

After the last turn `I` is one step past the last value. ZPLC ran `FOR I := 1 TO 5` and `I` was 6 after `END_FOR`. With `TO 4` it was 5, which is outside an array of four elements.

`BY` sets the step, and without it the step is 1. ZPLC ran these loops with the counter `I`:

| Loop                    | What it did                                                             |
| ----------------------- | ----------------------------------------------------------------------- |
| `FOR I := 1 TO 5 BY 2`  | three turns, with `I` at 1, 3 and 5; the sum of the values of `I` was 9 |
| `FOR I := 5 TO 1 BY -1` | five turns, the first with `I` at 5 and the last at 1                   |
| `FOR I := 5 TO 1`       | no turn at all, and `I` stayed at 5                                     |

The last row is a mistake that is easy to make. A loop that counts down needs a negative step. Without one, its first value is already past its last value and the block never runs.

## A loop runs whole inside one scan

A `FOR` like these ends only after its last turn, and only then does the program run the next statement. All the turns belong to the scan that began them. A statement after `END_FOR` sees the result of every turn, and an output written after the loop shows that result on the same scan.

## Worked example

A rack has four shelves, and each has a presence switch: `Sw1` to `Sw4` are TRUE while a parcel lies on that shelf. The lamp `Busy` must be ON while two or more shelves are taken,.

```st
PROGRAM Rack
VAR_INPUT Sw1 AT %I0.0 : BOOL; Sw2 AT %I0.1 : BOOL; Sw3 AT %I0.2 : BOOL; Sw4 AT %I0.3 : BOOL; END_VAR
VAR_OUTPUT Busy AT %QX0.0 : BOOL; END_VAR
VAR Taken : ARRAY[1..4] OF BOOL; I : INT; Count : INT; END_VAR
Taken[1] := Sw1; Taken[2] := Sw2; Taken[3] := Sw3; Taken[4] := Sw4;
Count := 0;
FOR I := 1 TO 4 DO
    IF Taken[I] THEN
        Count := Count + 1;
    END_IF;
END_FOR;
Busy := Count >= 2;
END_PROGRAM
```

The program copies the four switches into the array, counts the elements that are TRUE, and writes the lamp from the count. ZPLC ran it against a scenario: `Sw1` is TRUE from {{t:100}} ms to {{t:400}} ms, `Sw3` from {{t:200}} ms to {{t:400}} ms, `Sw2` from {{t:300}} ms to {{t:400}} ms and `Sw4` from {{t:300}} ms to {{t:500}} ms. `Busy` came ON at {{t:200}} ms, when the second shelf was taken, and went OFF at {{t:400}} ms, when only one shelf was left. On the scans at {{t:200}} ms and {{t:400}} ms the lamp already showed the result of the whole loop, with no scan in between.

```timing
span: 600
signals:
  - { name: Sw1, edges: [100, 400] }
  - { name: Sw3, edges: [200, 400] }
  - { name: Sw2, edges: [300, 400] }
  - { name: Sw4, edges: [300, 500] }
  - { name: Busy, edges: [200, 400] }
caption: The lamp follows the number of taken shelves
```

The line `Count := 0;` is there because a variable keeps its value from one scan to the next. ZPLC ran the same rack without that line. `Busy` came ON at {{t:110}} ms with only one shelf taken and never went OFF again, because `Count` went on growing on every scan.

## Common mistakes

- Reading the element `[0]` of an array that starts at 1, or the element after the last one. A number is refused when the program is built, and a variable fails when the program runs.
- Using the counter after the loop. It holds the value one step past the last one, not the last one.
- Writing a counting-down loop without `BY -1`. The block never runs.
- Expecting a loop to spread over several scans. It runs whole, and the scan goes on only after it.
- Leaving a variable that the loop changes as the last scan left it. It begins the loop with that value.

## Check yourself

```quiz
question: Which values does I take in FOR I := 1 TO 5 BY 2?
options:
  - { text: '1, 3 and 5', correct: true, feedback: 'Yes. In the run the block ran three times, and the sum of the values of I was 9.' }
  - { text: '1, 2, 3, 4 and 5', feedback: 'That is the loop without BY. With BY 2 the counter goes up by 2, and the run gave three turns.' }
  - { text: '2 and 4', feedback: 'The counter starts at the first value, 1, not one step after it.' }
```

```quiz
question: What does I hold after FOR I := 1 TO 5 DO ... END_FOR;?
options:
  - { text: '6', correct: true, feedback: 'Right. The loop adds 1 after the last turn and then stops, and ZPLC showed I at 6.' }
  - { text: '5', feedback: '5 is the value of the last turn. After the loop the counter has gone one step further, and ZPLC showed 6.' }
  - { text: '1', feedback: 'The counter is not set back to its first value when the loop ends. ZPLC showed 6.' }
```

```quiz
question: Weights is an ARRAY[1..5] OF INT, and a program reads Weights[6] with the number 6 written in the statement. When does ZPLC refuse it?
options:
  - { text: 'When the program is built', correct: true, feedback: 'Yes. The build stopped with "Array index 6 is outside the bounds 1..5". A variable index is different: it is only caught when the program runs.' }
  - { text: 'When the program runs, on the scan that reads it', feedback: 'That is what happens with a variable index. A number is known to the build, which refused it.' }
  - { text: 'Never: the read returns 0', feedback: 'ZPLC refused it in the build, and a variable that leaves the bounds failed the run.' }
```

## What you will do in the practice

A bench loads the levels of five tanks into an array called `Levels`, and five switches choose which set of five levels it loads. The starting project declares the array and the variables `Largest` and `Sum`, and writes the three lamps from them. The scenario sees only the three lamps: it does not see whether you wrote a loop. You will write the statements that give `Largest` and `Sum` their values, then press {{ui:learn.check}}. The scenario lasts {{t:900}} ms and the bench changes its levels eight times.
