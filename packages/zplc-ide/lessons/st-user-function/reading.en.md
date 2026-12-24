## A function gives back one value

A `FUNCTION` is a named piece of program. It takes values in, works out one value and gives it back, and the program uses it inside an expression, like a number. This is a complete function:

```st
FUNCTION Twice : INT
VAR_INPUT X : INT; END_VAR
Twice := X * 2;
END_FUNCTION
```

The first line gives the name and the type of the value that comes back: `Twice` gives back an `INT`. `VAR_INPUT` lists what the caller must hand over. The function gives its value back by assigning it to **its own name**, here `Twice := X * 2;`. ZPLC ran `R := Twice(X := 4);` and `R` was 8. The function may stand above or below the `PROGRAM` in the same file; ZPLC ran both.

A call can give the inputs by name, in any order, or by position, in the order of the declaration. For a function `Sub3` that returns `A - B - C`, ZPLC ran the call with `C := 1, A := 10, B := 2` and got 7, and the call `(1, 2, 3)` and got -4. Every input that has no initial value in its declaration must be given: with `C` left out the build was refused with "Function 'Sub3' is called without its parameter 'C'".

## What the function does with the value

The function ends when its last statement has run, or earlier at a `RETURN;` statement. `RETURN` carries no value: `RETURN X;` is refused with "Expected ; after RETURN, got IDENTIFIER 'X'". A function that assigned its name and then reached `RETURN;` inside an `IF` gave the caller the value it had assigned.

If no statement that ran has assigned the name, the function gives back 0, and ZPLC says nothing about it. A function that assigned its name only when `X > 10` gave back 1 for `X := 20`, and in the next call, with `X := 5`, it gave back 0, not the 1 of the call before.

A function cannot read a variable of the program that calls it: a function that read a program variable called `Shared` was refused with "Unknown identifier 'Shared'". An input is a copy: a function that added 100 to its input left the caller's variable at 5.

## A function keeps nothing

The variables a function declares with `VAR` start again on every call. They are not kept between two calls, and they are not shared with the program. A local declared with an initial value starts at that value each time: a function with `VAR Count : INT := 10;` that added 1 gave back 11 on every scan of the run.

A function cannot keep a value of its own from one scan to the next. A `FUNCTION_BLOCK` can: it keeps its variables between calls, one set for each instance.

## Worked example

A tank has an inlet valve and an outlet valve, and an operator panel sends each valve the opening it wants, in percent. A panel can send a number outside 0 to 100, and a valve must never receive one. The same rule serves both valves, so it is written once, as a function:

```st
FUNCTION Percent : INT
VAR_INPUT Request : INT; END_VAR
IF Request < 0 THEN
    Percent := 0;
ELSIF Request > 100 THEN
    Percent := 100;
ELSE
    Percent := Request;
END_IF;
END_FUNCTION

PROGRAM Valves
VAR_INPUT Pick1 AT %I0.0 : BOOL; Pick2 AT %I0.1 : BOOL; Pick3 AT %I0.2 : BOOL; END_VAR
VAR_OUTPUT InletFull AT %QX0.0 : BOOL; OutletShut AT %QX0.1 : BOOL; OutletFull AT %QX0.2 : BOOL; END_VAR
VAR AskInlet : INT; AskOutlet : INT; END_VAR
AskInlet := 0; AskOutlet := 0;
IF Pick1 THEN AskInlet := 130; AskOutlet := -20;
ELSIF Pick2 THEN AskInlet := 40; AskOutlet := 100;
ELSIF Pick3 THEN AskInlet := 101; AskOutlet := 50;
END_IF;
InletFull := Percent(Request := AskInlet) = 100;
OutletShut := Percent(Request := AskOutlet) = 0;
OutletFull := Percent(Request := AskOutlet) = 100;
END_PROGRAM
```

Three switches stand for the panel: each one sets a pair of requests. The calls stand inside comparisons, as numbers. ZPLC ran this program. At the start no switch was on, both requests were 0 and `OutletShut` was ON. With `Pick1`, from {{t:100}} ms to {{t:300}} ms, the requests were 130 and -20: `InletFull` came ON and `OutletShut` stayed ON, because 130 became 100 and -20 became 0. With `Pick2`, from {{t:300}} ms to {{t:500}} ms, the requests were 40 and 100: `InletFull` went OFF, `OutletFull` came ON and `OutletShut` went OFF. With `Pick3`, from {{t:500}} ms to {{t:700}} ms, the requests were 101 and 50: `InletFull` came ON again, because 101 became 100, and `OutletFull` went OFF.

```timing
span: 800
signals:
  - { name: Pick1, edges: [100, 300] }
  - { name: Pick2, edges: [300, 500] }
  - { name: Pick3, edges: [500, 700] }
  - { name: InletFull, edges: [100, 300, 500, 700] }
  - { name: OutletFull, edges: [300, 500] }
  - { name: OutletShut, edges: [0, 300, 700] }
caption: One function limits the requests of both valves
```

A second program shows what a function does not keep. The function `Nth` adds 1 to a variable of its own and gives it back. `Counter` does the same, but it is a function block, like the timers and counters you have used: the program declares an instance of it, `Tally`, calls it and reads its output. Only read it here; the next lesson teaches how to write one.

```st
FUNCTION Nth : INT
VAR Count : INT; END_VAR
Count := Count + 1;
Nth := Count;
END_FUNCTION

FUNCTION_BLOCK Counter
VAR_OUTPUT Total : INT; END_VAR
VAR Count : INT; END_VAR
Count := Count + 1;
Total := Count;
END_FUNCTION_BLOCK

PROGRAM Keep
VAR_INPUT Go AT %I0.0 : BOOL; END_VAR
VAR_OUTPUT NthIsOne AT %QX0.0 : BOOL; CounterAtThree AT %QX0.1 : BOOL; END_VAR
VAR Tally : Counter; END_VAR
IF Go THEN
    NthIsOne := Nth() = 1;
    Tally();
    CounterAtThree := Tally.Total >= 3;
END_IF;
END_PROGRAM
```

The program calls both on every scan while `Go` is TRUE. ZPLC ran it with `Go` TRUE from {{t:100}} ms to the end of the run at {{t:400}} ms. A lamp that shows whether `Nth` gave back 1 came ON on the first call and stayed ON at every scan after it: the function started from 0 each time. A lamp that shows whether the block's count had reached 3 came ON at {{t:120}} ms, on the third call: the block kept its count from one scan to the next.

```timing
span: 400
signals:
  - { name: Go, edges: [100] }
  - { name: NthIsOne, edges: [100] }
  - { name: CounterAtThree, edges: [120] }
caption: The function gives back 1 on every call; the block counts
```

## Common mistakes

- Writing `RETURN Percent;`. A function gives its value by assigning its name, and `RETURN` carries nothing.
- Never assigning the function's name. A result left in a local variable is lost when the function ends, and the call gives back 0 with no message.
- Assigning the name on only some paths. The paths that assign nothing give back 0, not the value of the call before.
- Expecting a local variable to remember. It starts again on every call, so a counter whose count lives in the function never counts.
- Writing `Percent := 50;` in the program. The name can be assigned only inside its own function: ZPLC refuses it with "Unknown identifier".
- Reading a variable of the program inside the function. Pass it in as an input instead.
- Calling a function as a statement and forgetting to use the value. ZPLC builds it, and the result is simply dropped.

## Check yourself

```quiz
question: 'A function declares VAR N : INT; END_VAR, adds 1 to N and assigns N to its own name. A program calls it on every scan. What does the call give back on the tenth scan?'
options:
  - { text: '1', correct: true, feedback: 'Yes. N starts again on every call. In the run, the lamp that shows a result of 1 stayed ON on every call.' }
  - { text: '10', feedback: 'That would need the function to keep N between calls, and a function does not. A function block does.' }
  - { text: '0', feedback: 'The function assigns its name, so the value is N after the addition, which is 1.' }
```

```quiz
question: 'A function assigns its own name only when X > 10. It is called with X = 20 and gives back 1. The next call is X = 5. What does it give back?'
options:
  - { text: '0', correct: true, feedback: 'Right. No statement that ran assigned the name, so the call gives back 0. In the run it was 0, with no message from ZPLC.' }
  - { text: '1, the value of the call before', feedback: 'A function keeps nothing from one call to the next. In the run the second call gave back 0.' }
  - { text: 'Nothing: ZPLC refuses to build it', feedback: 'It builds without a message. In the run it gave back 0.' }
```

```quiz
question: 'Which line gives the function Percent its value?'
options:
  - { text: 'Percent := Request;', correct: true, feedback: 'Yes. The function gives back what its own name holds when it ends.' }
  - { text: 'RETURN Percent;', feedback: 'RETURN carries no value. ZPLC refuses the line with "Expected ; after RETURN".' }
  - { text: 'Result := Request; with Result a variable of the function', feedback: 'The function would build, but nothing assigned its name, so every call gives back 0.' }
```

## What you will do in the practice

An oven has two zones, Bake and Dry, and each zone has its own range of setpoints. The starting program passes each request on as it is. You will make each setpoint follow the range of its zone, with a function of your own that the program calls, then press {{ui:learn.check}}. The scenario goes through eight pairs of requests in {{t:900}} ms.
