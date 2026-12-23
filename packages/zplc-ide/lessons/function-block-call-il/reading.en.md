## Calling a block from a column of lines

A function block is logic written once, with a memory of its own: it has inputs, outputs and variables that keep their value between calls, and a program uses it through an **instance**, a variable whose type is the block. You met blocks in Structured Text, where a call is one statement. An Instruction List program calls the same blocks, with the same rules, one line at a time.

The program declares the instance in its `VAR` section, like any other variable. Three lines then use it:

- `CAL Edge1(In := Door1)` calls the instance. The instance name comes first, and the inputs go between brackets, each written `Input := value`.
- `LD Edge1.Pulse` loads the output `Pulse` of the instance, written with the instance name, a dot and the output name. The call does not hand a value back: the output is read afterwards, as the value of a variable.
- `ST Chime` stores the current result in a program variable, as in any IL program.

The call runs the body of the block once, and each instance keeps its own variables. An output holds the value of the last call, so a `LD` before the `CAL` in the same scan reads the value left by the previous scan.

## Worked example

A shop has two doors and a single chime. The chime must sound for one scan each time a door opens, and not while it stays open. The project declares a block `Rise`, whose output `Pulse` is TRUE for one scan when `In` rises, and the program calls one instance for each door and joins their outputs with OR.

```st
FUNCTION_BLOCK Rise
VAR_INPUT In : BOOL; END_VAR
VAR_OUTPUT Pulse : BOOL; END_VAR
VAR Last : BOOL; END_VAR
Pulse := In AND NOT Last;
Last := In;
END_FUNCTION_BLOCK
```

```il
PROGRAM Doors
VAR_INPUT
    Door1 AT %I0.0 : BOOL;
    Door2 AT %I0.1 : BOOL;
END_VAR
VAR_OUTPUT
    Chime AT %Q0.0 : BOOL;
END_VAR
VAR
    Edge1 : Rise;
    Edge2 : Rise;
END_VAR

        CAL   Edge1(In := Door1)
        CAL   Edge2(In := Door2)
        LD    Edge1.Pulse
        OR    Edge2.Pulse
        ST    Chime
END_PROGRAM
```

Two lines call the two instances, and the next three work out the chime: load the first pulse, join the second with OR and store the result.

ZPLC ran this program against a scenario. `Door1` opened at {{t:10}} ms and `Chime` was ON for one scan. `Door2` opened at {{t:30}} ms, while `Door1` was still open, and `Chime` was ON for one scan again, because `Edge2` had its own `Last`. Both doors closed, at {{t:50}} ms and {{t:70}} ms, without a sound. `Door1` opened again at {{t:90}} ms and `Chime` was ON for one scan.

```timing
span: 110
signals:
  - { name: Door1, edges: [10, 50, 90] }
  - { name: Door2, edges: [30, 70] }
  - { name: Chime, edges: [10, 20, 30, 40, 90, 100] }
caption: The chime is ON for one scan at each opening, from two instances of one block
```

## Common mistakes

- Reading the output before the call. With the two `LD` and `OR` lines placed before the two `CAL` lines, `Chime` sounded one scan late: at {{t:20}}, {{t:40}} and {{t:100}} ms instead of {{t:10}}, {{t:30}} and {{t:90}} ms.
- Not calling the instance. A declared instance that no `CAL` runs does nothing. In a run without the two `CAL` lines, `Chime` never came ON.
- Misspelling the name of an input. With `Inn` instead of `In`, ZPLC refused the program and reported `'Inn' is not a parameter of 'Rise' (instance 'Edge1')`.

## Check yourself

```quiz
question: What does the line LD Edge1.Pulse do?
options:
  - { text: 'It loads the output Pulse of the instance Edge1 into the current result', correct: true, feedback: 'Yes. The output is read after the call, as the value of a variable.' }
  - { text: 'It calls the instance Edge1 and loads what it returns', feedback: 'LD does not call anything. Only CAL runs the instance, and nothing is returned: the output is read afterwards.' }
  - { text: 'It stores the current result in Edge1.Pulse', feedback: 'That would be ST. LD reads a value; it never writes one.' }
```

```quiz
question: In the shop, Door1 is open when Door2 opens. Does the chime sound?
options:
  - { text: 'Yes, for one scan', correct: true, feedback: 'Yes. In the run Door2 opened at 30 ms with Door1 still open and the chime sounded, because each instance remembers only its own door.' }
  - { text: 'No, because the chime is already ON', feedback: 'The chime was OFF at 30 ms: its pulse for Door1 had lasted only one scan, from 10 ms to 20 ms.' }
  - { text: 'No, because the two instances share one Last', feedback: 'Each instance has its own Last. That is why Door2 gave its own pulse.' }
```

## What you will do in the practice

A pump station has two pumps. The starting program already calls one instance of a block named `Latch` for pump A and copies its output to `RunA`, and it declares a second instance, `PumpB`, but pump B never runs. You will make pump B follow its own Start and Stop buttons and show its state in `RunB`, then press {{ui:learn.check}}. The scenario runs for {{t:110}} ms.
