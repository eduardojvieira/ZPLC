## A value that belongs to the project

A variable you declare with `VAR` inside a program belongs to that program. A variable you declare inside a function block belongs to one instance of the block. A statement outside cannot use either of them by its name alone.

Sometimes one value must be seen from several places: a count that the program changes and a block reads, or the other way round. For that, ST has the **global variable**. You declare it in a `VAR_GLOBAL` block, outside any program or block, and it exists once for the whole project:

```st
VAR_GLOBAL
    Starts : INT;
END_VAR
```

A global can sit in its own file, as it does in this lesson, where it is `src/Globals.st`. ZPLC built a project with this file and a second file with the program, and the program and the block of the example below both used `Starts`. A global keeps its value from one scan to the next, like the variables of a program.

## Use it in a block with VAR_EXTERNAL

A function block lists the global it uses in a `VAR_EXTERNAL` block, with the same name and the same type as the `VAR_GLOBAL`:

```st
FUNCTION_BLOCK WearWatch
VAR_EXTERNAL Starts : INT; END_VAR
VAR_OUTPUT ServiceDue : BOOL; END_VAR
ServiceDue := Starts >= 3;
END_FUNCTION_BLOCK
```

`VAR_EXTERNAL` creates no variable. It says: this name is not mine, it is the global of that name. The block can read it, and it can also write it; a write by the block is a write to the one variable that everyone sees.

In a program, ZPLC checks the line. A `VAR_EXTERNAL` for a name that no `VAR_GLOBAL` has was refused with `VAR_EXTERNAL 'Count' has no VAR_GLOBAL declaration`, and one with another type with `VAR_EXTERNAL 'Starts' is declared with another type than its VAR_GLOBAL`. In a block ZPLC does not check the line. A name that no `VAR_GLOBAL` has is refused only where a statement of the block uses it, with `Unknown identifier 'Count'`; a line that no statement uses was built without a message. The type of the line has no effect: the name stands for the global with the type of the global. In a run, a block whose line said `DINT` for the `INT` count `Starts` built without a message, and the count went from 32767 to -32768, as an `INT` does. So read the name and the type of the line against the global yourself. In the runs of this lesson, a program and a block that used the global without any `VAR_EXTERNAL` line also built; the line is still the way to tell the reader that the name is not local.

## One value, several writers

A global can be written from every place that uses it. That is its use, and its risk: when the value is wrong, every statement that writes it is a place to look. Each scan runs the statements from top to bottom, so the order of the writes and of the calls decides what each reader sees on that scan.

## What RETAIN declares

`RETAIN` is a word you add to a declaration: `VAR RETAIN` for a variable of a program, or `VAR_GLOBAL RETAIN` for a global. It does not change what the variable holds during a run. It changes where ZPLC puts the variable: in the retentive memory. No run on this page shows more than that.

What `RETAIN` is for, keeping a value across a restart, cannot be tested here. A scenario has no restart event, so {{ui:learn.check}} cannot grade it, and a pass says nothing about what a restart would do. The documentation page on retained variables says when that memory is saved, when it is restored, what discards it, what has been verified and what has not been measured on a board.

## Worked example

A pump house counts the starts of a pump, because a pump that starts too often wears out. The program counts each start in a global, and a block raises a service lamp from that count. The global is in its own file:

```st
VAR_GLOBAL
    Starts : INT;
END_VAR
```

The program writes the count and calls the block:

```st
PROGRAM Pump
VAR_INPUT Run AT %I0.0 : BOOL; END_VAR
VAR_OUTPUT ServiceLamp AT %QX0.0 : BOOL; END_VAR
VAR Edge : R_TRIG; Watch : WearWatch; END_VAR
Edge(CLK := Run);
IF Edge.Q THEN
    Starts := Starts + 1;
END_IF;
Watch();
ServiceLamp := Watch.ServiceDue;
END_PROGRAM
```

ZPLC ran it against a scenario that presses `Run` four times, from {{t:100}} to {{t:200}} ms, from {{t:300}} to {{t:400}} ms, from {{t:500}} to {{t:600}} ms and from {{t:700}} to {{t:800}} ms. `ServiceLamp` was OFF at {{t:450}} ms, with two starts counted. It came ON at {{t:500}} ms, on the scan of the third start, and stayed ON until the end of the run at {{t:1000}} ms. Nothing in the program sets `Starts` back to 0.

```timing
span: 1000
signals:
  - { name: Run, edges: [100, 200, 300, 400, 500, 600, 700, 800] }
  - { name: ServiceLamp, edges: [500] }
caption: The lamp comes ON with the third start, read by the block from the global
```

The program calls `Watch()` after the line that adds a start. In a second run the call came before that line, and the lamp came ON at {{t:510}} ms, one scan later, because the block read `Starts` before the program had changed it.

## Common mistakes

- Declaring the name again inside the block with `VAR`. The block then has a variable of its own with the name of the global. In a run, a `WearWatch` with its own `Starts` built without a message, and `ServiceLamp` stayed OFF for the whole run, because the block read its own `Starts`, which nothing changed. In a program the same repeat was refused with `Symbol 'Starts' already defined`.
- Counting inside the block in a local variable and expecting the program to see it under the name of the global. They are two variables.
- Writing the global from two places that both count the same event. The count then goes up twice per event.
- Reading a global before the line that updates it in the same scan, and seeing the old value.
- Reading a pass of {{ui:learn.check}} as proof that a `RETAIN` variable survives a restart. The scenario cannot restart.

## Check yourself

```quiz
question: In the pump house, the block WearWatch is called before the line that adds a start. The third start arrives. When does ServiceLamp come ON?
options:
  - { text: 'One scan later than in the example', correct: true, feedback: 'Yes. The block reads Starts before the program changes it, so the lamp follows on the next scan. In the second run it came ON at 510 ms instead of 500 ms.' }
  - { text: 'On the same scan, because Starts is global', feedback: 'A global is one variable, not a message. The block sees the value that Starts holds at the moment the block runs.' }
  - { text: 'Never, because a block cannot see a global', feedback: 'The block does see the global. It only sees the old value on this scan, and the lamp comes ON on the next one.' }
```

```quiz
question: 'A block declares VAR Starts : INT; END_VAR, and a VAR_GLOBAL Starts exists in the project. The program counts into the global. What does the block read?'
options:
  - { text: 'Its own Starts, which the program never changes', correct: true, feedback: 'Right. In the run ServiceLamp stayed OFF. A name declared inside the block hides the global of the same name.' }
  - { text: 'The global, because the names are the same', feedback: 'Only a VAR_EXTERNAL line, or no declaration at all, makes the name stand for the global. A VAR declares a new variable.' }
  - { text: 'Nothing: ZPLC refuses to build it', feedback: 'In a program ZPLC refuses the repeated name, but in a block it built without a message in the run.' }
```

```quiz
question: 'A project declares VAR_GLOBAL RETAIN Total : INT; and the scenario of a lesson passes. What does the pass show about a restart?'
options:
  - { text: 'Nothing: a scenario has no restart event', correct: true, feedback: 'Right. Inside one run a retained variable behaves like any other variable, and {{ui:learn.check}} cannot restart the program.' }
  - { text: 'That Total keeps its value after a restart', feedback: 'The scenario never restarts the program, so it cannot show this.' }
  - { text: 'That Total is lost after a restart', feedback: 'The scenario never restarts the program, so it cannot show this either.' }
```

## What you will do in the practice

A packing station counts the bottles that go into a carton. The count `Packed` is a global declared in its own file, and three lamps follow it. The starting program has a block that counts the bottles and a program that lights the lamps. You will correct it so that the lamps follow the bottles counted since the last clear, then press {{ui:learn.check}}. The scenario brings six bottles, a clear, a bottle together with a clear, and one more bottle, in {{t:1200}} ms.
