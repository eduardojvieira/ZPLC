## One scan at a time

A PLC runs its program over and over, in a loop called the **scan cycle**. Each scan has three parts, always in the same order:

1. It reads every input and keeps a copy of them for the whole scan.
2. It runs the program once, from the first statement to the last.
3. It writes every output.

Then the next scan starts. An input that changes in the middle of a scan is seen only at the start of the next one, and an output takes the last value the program gave it during the scan.

## The parts of a program

Before you write a program of your own, here is a small one with every part that the lessons use.

```st
PROGRAM DoorLamp
VAR_INPUT DoorOpen AT %I0.0 : BOOL; END_VAR
VAR_OUTPUT Lamp AT %Q0.0 : BOOL; Quiet AT %Q0.1 : BOOL; END_VAR
VAR Late : BOOL := FALSE; END_VAR
(* the lamp follows the door, one scan late *)
Lamp := Late;
Quiet := NOT Late AND NOT DoorOpen;
Late := DoorOpen;
END_PROGRAM
```

- **Declarations.** Every name the program uses is declared first, as a name, a colon, a type and a semicolon. `BOOL` is the type of a signal that is either TRUE or FALSE; ON and OFF say the same of an input or an output. `VAR_INPUT` holds what comes in, `VAR_OUTPUT` what goes out, and `VAR` what the program keeps for itself. `END_VAR` closes each group.
- **A first value.** `:= FALSE` in a declaration is the value the variable has when the program starts.
- **An address.** `AT %I0.0` ties a name to a place: `%I` is an input, `%Q` an output, and the numbers say which one. Some programs write `%IX0.0` and `%QX0.0`; the X says "one bit", and it is the same place. The declarations of your practice have their addresses already.
- **Statements.** `Lamp := Late;` works out the right side and stores it in the name on the left. Read `:=` as "becomes". Each statement ends with a semicolon.
- **AND and NOT.** `NOT` turns TRUE into FALSE and FALSE into TRUE. `A AND B` is TRUE only when both are TRUE, so `A AND NOT B` is TRUE only when A is TRUE and B is FALSE.
- **Comments.** The text between `(*` and `*)` is for people; the PLC skips it.

## A variable remembers

A variable declared in `VAR` belongs to the program, not to a wire. It keeps its value from the end of one scan to the start of the next, until a statement gives it a new one. That is the memory of a program.

Inside a scan the statements run from top to bottom, so the order decides what each statement sees. A statement that reads a variable before the line that updates it sees the value of the previous scan; a statement after that line sees the new value. Put the update last, and the variable is the input **one scan late**:

```st
Late := Memory;
Memory := Signal;
```

On each scan the first line copies what Memory held since the last scan, and only then the second line stores the Signal of this scan for the next one.

## A pulse of one scan

With the value of the previous scan, a program can see a change. A signal that is TRUE now and was FALSE on the previous scan has just turned on: that moment is its **rising edge**. The test `Now AND NOT Before` is TRUE on exactly one scan, the scan of the edge, because on the next scan Before is TRUE too. A one-scan pulse like this lets a program do something once per press instead of on every scan the button is held.

## Worked example

A water tank has a float switch, `Float`, that is TRUE while the water is above it. The operator panel keeps a log, and it needs a pulse, `Changed`, on every scan in which the float switch has just moved, up or down. Neither edge alone is enough: the log wants both. A change is a scan in which the value now differs from the value before, and that is what XOR tells: TRUE when its two operands differ.

```st
PROGRAM FloatLog
VAR_INPUT Float : BOOL; END_VAR
VAR_OUTPUT Changed : BOOL; END_VAR
VAR FloatBefore : BOOL := FALSE; END_VAR
Changed := Float XOR FloatBefore;
FloatBefore := Float;
END_PROGRAM
```

The diagram shows a scan every ten milliseconds. FloatBefore is drawn as the first statement reads it, before the last statement updates it, so it follows Float one scan later. Changed is TRUE on the two scans in which Float and FloatBefore differ: when the water rises over the switch and when it falls below it again.

```timing
span: 60
signals:
  - { name: Float, edges: [10, 40] }
  - { name: FloatBefore, edges: [20, 50] }
  - { name: Changed, edges: [10, 20, 40, 50] }
caption: FloatBefore is Float one scan late, and Changed lasts one scan at each change
```

This program has one memory and one statement that reads it. The practice asks for more from its memory: two outputs that each need the value of the previous scan, and an edge in one direction only. Where each statement goes is for you to work out.

## Common mistakes

- Updating the memory before reading it. The memory then holds the value of this scan, not of the previous one, and the edge is never seen.
- Forgetting to declare the memory in `VAR`. Every variable the program uses is declared.
- Testing `Now AND Before` instead of `Now AND NOT Before`. That is TRUE on every scan the signal stays on, not only on the first.
- Expecting the pulse to last as long as the press. It lasts one scan, however long the button is held.

> [!NOTE]
> In the scenario of this lesson a scan lasts ten milliseconds, so a one-scan pulse is very short. A person cannot see it on a lamp, but the trace and the scenario look at every scan.

## Check yourself

```quiz
question: The float program is written in the other order, FloatBefore := Float; and then Changed := Float XOR FloatBefore;. What does Changed do when the water rises over the switch?
options:
  - { text: 'Nothing: it stays FALSE', correct: true, feedback: 'Yes. FloatBefore already holds the Float of this scan when Changed reads it, so the test compares Float with itself.' }
  - { text: 'It is TRUE for one scan', feedback: 'For that, Changed must read FloatBefore before FloatBefore is updated.' }
  - { text: 'It is TRUE while the water is above the switch', feedback: 'Changed needs Float and FloatBefore to differ in the same scan, and this order never gives that.' }
```

```quiz
question: Button stays TRUE for five scans in a row. On how many of them is Button AND NOT Before TRUE?
options:
  - { text: 'One, the first', correct: true, feedback: 'Right. From the second scan on, Before is TRUE too, so the test is FALSE.' }
  - { text: 'Five, every scan the button is held', feedback: 'That is Button on its own. NOT Before keeps only the scan of the change.' }
  - { text: 'None', feedback: 'On the first scan Before is still FALSE, so the test is TRUE once.' }
```

## What you will do in the practice

The starting program copies Button to Current and holds Delayed and RisingPulse FALSE. You will add a memory of your own so that Delayed shows Button one scan late and RisingPulse is TRUE only on the scan in which Button turns on: Button turns on at {{t:10}} ms and off at {{t:20}} ms, and a second press lasts two scans, from {{t:40}} to {{t:60}} ms. Then press {{ui:learn.check}}.
