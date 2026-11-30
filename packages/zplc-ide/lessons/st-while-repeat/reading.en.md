## A block that repeats while a condition holds

`WHILE` tests its condition first. If the condition is TRUE it runs the block, tests again, and goes on until the condition is FALSE. Then the program continues after `END_WHILE`.

```st
WHILE Condition DO
    ...
END_WHILE;
```

Because the test comes first, the block may run no turn at all. ZPLC ran a `WHILE` whose condition was FALSE from the start, and its block ran 0 times.

The loop changes nothing by itself. Something in the block has to end it, usually a counter that goes up by one on each turn until the condition is FALSE. ZPLC ran `WHILE I <= 5 DO I := I + 1; END_WHILE;` with `I` at 1, and `I` was 6 after the loop: the loop leaves with the counter one step past the bound it tested.

## A block that runs first and tests afterwards

`REPEAT` runs its block, and then tests the condition after `UNTIL`. It repeats the block while the condition is FALSE and leaves when it is TRUE.

```st
REPEAT
    ...
UNTIL Condition
END_REPEAT;
```

The test comes last, so the block always runs at least once. ZPLC ran a `REPEAT` whose `UNTIL` condition was TRUE from the start, and its block ran 1 time. Note the difference in sense: `WHILE` repeats while its condition is TRUE, and `REPEAT` repeats until its condition is TRUE.

## Leaving early with EXIT

`EXIT` inside a loop ends the loop at once, and the program continues after `END_WHILE` or `END_REPEAT`. It is usually written inside an `IF`, for the case in which there is nothing more to look at.

## Every loop must end inside one scan

The program runs a loop whole, in the scan that reached it. Nothing else happens in between: the inputs are not read again. A statement after the loop sees the result of every turn, and an output written after the loop shows that result on the same scan.

So a loop that never ends is not a loop that waits. It is a scan that never finishes. ZPLC counts the steps that the program takes in one scan and stops the run when a scan takes too many. ZPLC ran `WHILE I < 8000 DO I := I + 1; END_WHILE;` with an `INT` that starts at 0, and the run went on. With 10000 in place of 8000 the run stopped with `RUNTIME_FAILED`, with the runtime's own message `zplc_core_run_cycle failed`. With one more addition in the block, 8000 turns stopped it too: the limit counts steps, not turns. A loop that cannot end is stopped in the same way.

There are two usual ways to write a loop that cannot end:

- The block never changes what the condition looks at, and no `EXIT` leaves it. ZPLC ran `WHILE I > 0 DO I := I + 0; END_WHILE;` and the run stopped with `RUNTIME_FAILED`.
- The block waits for an input. The inputs are read once at the start of a scan, so no input can change inside a loop. ZPLC ran `WHILE NOT Sel DO ... END_WHILE;` with a scenario that turns `Sel` ON at {{t:50}} ms. `Sel` was OFF on the first scan, the loop never ended, and the run stopped with `RUNTIME_FAILED`. To wait for an input, let the program end the scan and look at the input in the next one.

A loop that ends must also end in a number of turns that a scan can afford. A loop over the elements of an array ends after as many turns as the array has elements, if its counter goes up by one on each turn.

## The condition of a loop that walks an array

A loop that walks an array has two reasons to stop: it has found what it looks for, or it has reached the last element. Writing both in one condition has a trap. ZPLC works out both sides of `AND` and of `OR`, even when the first side already decides the result. ZPLC ran `I <= 5 AND T[I]` with `I` at 6 and a `T` of five elements: the first side was FALSE, but the run stopped with `RUNTIME_FAILED`. `I > 5 OR T[I]` stopped it too, and `I <= 5 AND T[1]` ran without a problem. A condition that reads an element must therefore not be evaluated with an index outside the array.

## Worked example

A lorry takes five crates from a belt, in the order in which they arrive, and may carry 100 kg. It takes a crate only if the total with that crate stays at 100 kg or below, and it stops at the first crate that does not fit, even if a lighter one comes after it. Two switches choose the load: with none of them the crates are 20 kg each, with `Heavy` they are 40, 30, 20, 40 and 10 kg, and with `Huge` they are 120, 10, 10, 10 and 10 kg. The lamp `Left` is ON when some crate stays behind, `Three` when exactly three crates are on the lorry, and `Empty` when none is.

```st
PROGRAM Lorry
VAR_INPUT Heavy AT %I0.0 : BOOL; Huge AT %I0.1 : BOOL; END_VAR
VAR_OUTPUT Left AT %QX0.0 : BOOL; Three AT %QX0.1 : BOOL; Empty AT %QX0.2 : BOOL; END_VAR
VAR Weight : ARRAY[1..5] OF INT; Loaded : INT; Total : INT; END_VAR
IF Huge THEN
    Weight[1] := 120; Weight[2] := 10; Weight[3] := 10; Weight[4] := 10; Weight[5] := 10;
ELSIF Heavy THEN
    Weight[1] := 40; Weight[2] := 30; Weight[3] := 20; Weight[4] := 40; Weight[5] := 10;
ELSE
    Weight[1] := 20; Weight[2] := 20; Weight[3] := 20; Weight[4] := 20; Weight[5] := 20;
END_IF;
Loaded := 0;
Total := 0;
WHILE Loaded < 5 DO
    IF Total + Weight[Loaded + 1] > 100 THEN
        EXIT;
    END_IF;
    Total := Total + Weight[Loaded + 1];
    Loaded := Loaded + 1;
END_WHILE;
Left := Loaded < 5;
Three := Loaded = 3;
Empty := Loaded = 0;
END_PROGRAM
```

`Loaded` counts the crates on the lorry, and the next crate is `Weight[Loaded + 1]`. The loop ends in one of two ways: five crates are on the lorry, or `EXIT` leaves it at the first crate that does not fit. The condition `Loaded < 5` keeps `Loaded + 1` inside the array. Both variables are set to 0 before the loop, because a variable keeps its value from the scan before.

ZPLC ran it against a scenario: the crates are 20 kg each at the start, `Heavy` is ON from {{t:200}} ms to {{t:400}} ms and `Huge` from {{t:600}} ms to {{t:800}} ms. With the crates of 20 kg no lamp was ON. With `Heavy`, `Left` and `Three` came ON at {{t:200}} ms and went OFF at {{t:400}} ms: three crates were loaded, 40, 30 and 20 kg, and the 10 kg crate at the end stayed behind, although it would have fitted. With `Huge`, `Left` and `Empty` came ON at {{t:600}} ms and went OFF at {{t:800}} ms. Every lamp changed on the same sample as its switch, so the whole loop had run in that scan.

```timing
span: 1000
signals:
  - { name: Heavy, edges: [200, 400] }
  - { name: Huge, edges: [600, 800] }
  - { name: Left, edges: [200, 400, 600, 800] }
  - { name: Three, edges: [200, 400] }
  - { name: Empty, edges: [600, 800] }
caption: The lorry loads crates until the first one that does not fit
```

The same lorry with `REPEAT` is written like this:

```st
Loaded := 0;
Total := 0;
REPEAT
    Total := Total + Weight[Loaded + 1];
    Loaded := Loaded + 1;
UNTIL Loaded = 5 OR Total > 100
END_REPEAT;
```

The block runs before anything is tested, so this lorry loads the crate that goes over the limit and only then stops. ZPLC ran it with the same scenario. With `Heavy`, `Three` stayed OFF, because a fourth crate was loaded. With `Huge`, `Empty` stayed OFF, because the first crate, of 120 kg, was loaded. The program is not wrong for every case, but it answers a different question: it checks the total after each crate and not before.

## Common mistakes

- Writing a loop whose block neither changes what its condition looks at nor leaves with `EXIT`. The scan never ends and the run stops.
- Waiting for an input inside a loop. The inputs do not change until the next scan.
- Expecting `REPEAT` to test before its block. It tests after, so its block runs at least once, also when it should not run at all.
- Reading an element of an array in the condition of the loop with an index that can be outside the array. Both sides of `AND` are evaluated.
- Counting on the counter after the loop. When the bound ends the loop, the counter is one step past it.
- Leaving a variable that the loop changes as the last scan left it. The loop begins with that value.

## Check yourself

```quiz
question: A WHILE loop is reached with its condition already FALSE. How many times does its block run?
options:
  - { text: '0 times', correct: true, feedback: 'Yes. WHILE tests first. In the run the block ran 0 times.' }
  - { text: 'Once, as REPEAT does', feedback: 'That is REPEAT, which tests after its block. WHILE tests before it, and the block ran 0 times.' }
  - { text: 'Until the next scan', feedback: 'A loop is not spread over scans. It ends inside the scan that reached it.' }
```

```quiz
question: A REPEAT loop is reached with its UNTIL condition already TRUE. How many times does its block run?
options:
  - { text: '1 time', correct: true, feedback: 'Right. REPEAT runs its block and tests afterwards. In the run the block ran 1 time.' }
  - { text: '0 times', feedback: 'That is WHILE. REPEAT tests after its block, so the block runs once even when the condition is TRUE from the start.' }
  - { text: 'Until the condition changes', feedback: 'A condition that is TRUE already ends the loop after the first turn.' }
```

```quiz
question: A program has WHILE NOT Sel DO ... END_WHILE; and Sel is OFF on the scan that reaches it. The scenario turns Sel ON at 50 ms. What happened?
options:
  - { text: 'The loop never ended, and the run stopped with RUNTIME_FAILED', correct: true, feedback: 'Yes. The input is read once at the start of the scan, so it cannot change inside the loop. In the run Sel was OFF on the first scan, and the run stopped.' }
  - { text: 'The loop ended at 50 ms, when Sel came ON', feedback: 'Time does not pass inside a scan. The loop would need the input to change while the scan runs, and it does not.' }
  - { text: 'The loop was skipped because the condition was never TRUE', feedback: 'The condition was TRUE: Sel was OFF, so NOT Sel was TRUE, and the loop ran for ever.' }
```

## What you will do in the practice

A rack has five slots, and a presence switch tells whether a pallet lies in each. Six lamps show where the next pallet goes: one lamp for each slot, and one that says that the rack is full. The starting project copies the five switches into an array and writes the lamps from a variable called `Free`. You will write the loop that gives `Free` its value on every scan, then press {{ui:learn.check}}. The scenario lasts {{t:1000}} ms and the rack changes nine times.
