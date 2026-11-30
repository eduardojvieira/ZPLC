## A block with a memory of its own

A machine often has several parts that behave in the same way: two pumps, three valves, four doors. If the logic is copied once for each part, a mistake found in one copy has to be fixed in every copy.

A **function block** is logic written once, with a name, that a program can use as many times as it needs. It has inputs that the program gives it, outputs that the program reads, and variables of its own that keep their value from one call to the next. You already know some of them: the TON and the TP of the timer lessons are function blocks that come with ZPLC. In Structured Text you can also write your own.

There are two things to tell apart.

- The **declaration** is the plan. It lists the inputs, the outputs and the variables of the block and holds its body. It is written once, between `FUNCTION_BLOCK` and `END_FUNCTION_BLOCK`.
- An **instance** is one working copy of the plan. A program makes one by declaring a variable whose type is the block. The program calls the instance by its name on every scan and gives it values for its inputs. Each instance has its own outputs and its own variables.

The body runs each time its instance is called, and it does not run if nobody calls the instance. The body does not clear an output at its start, so an output keeps the value it had after the previous call unless the body writes it. The program reads an output with the name of the instance, a dot and the name of the output, for example `Switch1.On`.

## Worked example

A corridor has two lights, each with its own push button. A press must switch its light ON when it is OFF and OFF when it is ON, and a button that stays down must count as one press. The block `Flip` does this for one light. It toggles `On` when `Press` rises, and its variable `Last` remembers what `Press` was on the previous call, so that a held button does not toggle again. The program declares two instances of it and calls each one with its own button.

```st
FUNCTION_BLOCK Flip
VAR_INPUT Press : BOOL; END_VAR
VAR_OUTPUT On : BOOL; END_VAR
VAR Last : BOOL; END_VAR
IF Press AND NOT Last THEN
    On := NOT On;
END_IF;
Last := Press;
END_FUNCTION_BLOCK

PROGRAM Lights
VAR_INPUT Button1 AT %I0.0 : BOOL; Button2 AT %I0.1 : BOOL; END_VAR
VAR_OUTPUT Lamp1 AT %Q0.0 : BOOL; Lamp2 AT %Q0.1 : BOOL; END_VAR
VAR Switch1 : Flip; Switch2 : Flip; END_VAR
Switch1(Press := Button1);
Switch2(Press := Button2);
Lamp1 := Switch1.On;
Lamp2 := Switch2.On;
END_PROGRAM
```

ZPLC ran this program against a scenario. `Button1` was pressed at {{t:10}} ms and `Lamp1` came ON on that scan. `Button2` was pressed at {{t:30}} ms and `Lamp2` came ON, while `Lamp1` did not change. `Button1` was pressed again at {{t:60}} ms: `Lamp1` went OFF and `Lamp2` stayed ON. Then `Button2` went down at {{t:80}} ms and stayed down until {{t:100}} ms. `Lamp2` went OFF at {{t:80}} ms and stayed OFF during the {{t:20}} ms that the button stayed down.

Both instances come from the same plan, and each one kept its own `On` and its own `Last`.

```timing
span: 110
signals:
  - { name: Button1, edges: [10, 20, 60, 70] }
  - { name: Button2, edges: [30, 40, 80, 100] }
  - { name: Lamp1, edges: [10, 60] }
  - { name: Lamp2, edges: [30, 80] }
caption: Each lamp changes only with its own button, although both come from the block Flip
```

## Common mistakes

- Using one instance for two machines. In a run where both lamps read the instance `Switch1`, `Lamp2` came ON at {{t:10}} ms, when only `Button1` had been pressed. Two machines need two instances.
- Forgetting to remember the old input. Without `Last := Press;` a held button toggles the lamp on every scan. In a run, `Lamp2` changed at {{t:80}} ms and again at {{t:90}} ms while `Button2` was held.
- Not calling the instance. A declared instance that nobody calls does nothing. In a run without the two calls, both lamps stayed OFF.

## Check yourself

```quiz
question: In the corridor, Lamp2 is ON and Button1 is pressed again. What happens to Lamp2?
options:
  - { text: 'Nothing: it stays ON until its own button is pressed', correct: true, feedback: 'Yes. In the run Button1 was pressed at 60 ms and Lamp1 went OFF, while Lamp2 stayed ON until Button2 was pressed at 80 ms.' }
  - { text: 'It goes OFF too, because both lights use the same block', feedback: 'They use the same plan, not the same memory. Each instance has its own On and its own Last.' }
  - { text: 'It toggles, because a press happened', feedback: 'The press reaches only the input of Switch1. Switch2 sees only Button2.' }
```

```quiz
question: Where does Flip remember that its button was already down on the previous scan?
options:
  - { text: 'In its variable Last, which keeps its value between calls', correct: true, feedback: 'Yes. The variables of a block belong to the instance and keep their values from one call to the next.' }
  - { text: 'In the program, which has to store it for the block', feedback: 'The program does not store it. The memory is inside the instance.' }
  - { text: 'Nowhere: the block starts from zero on every call', feedback: 'Then a held button would toggle the lamp on every scan. In the run without Last := Press, Lamp2 changed at 80 ms and again at 90 ms.' }
```

## What you will do in the practice

A pump station has two pumps, each with its own Start and Stop button. The starting project already declares two instances of a block named `Latch` and calls them, one for each pump, but the body of `Latch` is empty, so neither pump ever runs. You will write the body once and decide what a pump does when Start and Stop arrive together, then press {{ui:learn.check}}. The scenario runs for {{t:110}} ms.
