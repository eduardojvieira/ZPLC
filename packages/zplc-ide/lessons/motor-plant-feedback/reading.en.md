## Two signals, not one

A motor has two sides in a program. The program **commands** it with an output. The motor **answers** with an input, for example a speed switch that closes when the shaft turns fast enough. These are two different signals, and they do not change at the same moment.

When the command goes ON, the motor needs time to reach speed, so the answer arrives later. A program that reports "running" from the command alone says "running" while the motor is still starting, and it says it even if the motor never starts. The word "running" must come from the answer, because the answer is what comes back from the motor.

A second difference is in how the command is asked for. A selector switch stays where the operator puts it, so its signal is TRUE for as long as the operator wants the machine on. A push button is TRUE only while a finger holds it. Whatever the operator asked for with a push button, the machine has to keep asking for after the finger has gone.

The timing diagram below is from a run of the worked example. Time runs to the right; a line is up while its signal is ON. Look at the gap between the command and the answer.

```timing
span: 70
signals:
  - { name: OpenSwitch, edges: [20, 50] }
  - { name: LimitOpen, edges: [40, 60] }
  - { name: OpenMotor, edges: [20, 50] }
  - { name: GateOpenLamp, edges: [40, 50] }
caption: The motor is commanded at 20 ms, the gate confirms at 40 ms, and the lamp follows the confirmation
```

## Worked example

A sliding gate has a motor, `OpenMotor`, and a selector, `OpenSwitch`, that the operator turns to OPEN and leaves there. A limit switch, `LimitOpen`, closes when the gate is fully open. A lamp, `GateOpenLamp`, must say that the gate **is** open, not that it is opening.

```st
PROGRAM Gate
VAR_INPUT OpenSwitch AT %I0.0 : BOOL; LimitOpen AT %I0.1 : BOOL; END_VAR
VAR_OUTPUT OpenMotor AT %Q0.0 : BOOL; GateOpenLamp AT %Q0.1 : BOOL; END_VAR
OpenMotor := OpenSwitch;
GateOpenLamp := OpenSwitch AND LimitOpen;
END_PROGRAM
```

The selector stays where it is put, so the program reads it directly. ZPLC ran this program against a scenario in which the operator turns the selector at {{t:20}} ms, the limit switch closes at {{t:40}} ms, the operator turns the selector back at {{t:50}} ms, and the limit switch opens at {{t:60}} ms.

- `OpenMotor` came ON at {{t:20}} ms and went OFF at {{t:50}} ms, with the selector.
- `GateOpenLamp` came ON at {{t:40}} ms, when the limit switch closed, not at {{t:20}} ms when the motor was commanded.
- `GateOpenLamp` went OFF at {{t:50}} ms, with the selector, although `LimitOpen` stayed ON for another {{t:10}} ms.

The same run with `GateOpenLamp := OpenSwitch;` put the lamp ON at {{t:20}} ms, {{t:20}} ms before the gate was open. A lamp that copies the command only repeats what the program already knows.

## Common mistakes

- Using the command as the confirmation. The lamp, or the "running" output, comes ON as soon as the motor is told to start, before it has moved.
- Using the answer alone. An input such as a limit switch or a speed switch can stay TRUE for a moment after the command has gone OFF, and the output that reports it then says the motor is running when it has been told to stop.
- Treating a push button like a selector. A push button is TRUE only while it is pressed, so a command copied from it goes OFF when the finger lifts.
- Reading the level of a start button after a stop. If a finger, or a stuck button, still holds it when the stop is released, the level starts the motor again by itself. A new request is a rising edge, which `R_TRIG` gives.

## Check yourself

```quiz
question: In the gate run the operator turns the selector back at 50 ms, and LimitOpen stays TRUE until 60 ms. What does GateOpenLamp do at 50 ms?
options:
  - { text: 'It is OFF', correct: true, feedback: 'Yes. The lamp needs the selector as well as the limit switch, and the selector went back at 50 ms.' }
  - { text: 'It is ON, because LimitOpen is still TRUE', feedback: 'LimitOpen is still TRUE, but the lamp also needs OpenSwitch, and that went OFF at 50 ms.' }
  - { text: 'It is ON until the motor has stopped', feedback: 'The lamp does not look at the motor. It follows the selector and the limit switch.' }
```

```quiz
question: A gate program uses GateOpenLamp := OpenSwitch; instead. When does the lamp come ON, compared with the moment the gate reaches the limit switch?
options:
  - { text: 'When the selector is turned, 20 ms before the gate is open', correct: true, feedback: 'Right. The selector turns at 20 ms and the limit switch closes at 40 ms, so the lamp reports an open gate that is still moving.' }
  - { text: 'When the limit switch closes, at 40 ms', feedback: 'The limit switch is not in this expression. The lamp follows the selector alone.' }
  - { text: 'Never, because the lamp needs the confirmation', feedback: 'Nothing in this line waits for the confirmation. The lamp comes ON as soon as the selector does.' }
```

## What you will do in the practice

The practice has a motor that answers your `Command` with `AtSpeed`, and a push button, `Start`. In the starter `Command` is ON for one scan, at {{t:10}} ms, and goes OFF at {{t:20}} ms when `Start` is released. The motor never reaches speed and `Running` never comes ON.

You will make `Command` stay ON from the press of `Start` at {{t:10}} ms until `Stop` at {{t:40}} ms. The plant reports `AtSpeed` at {{t:30}} ms, two scans after the command, and `Running` must come ON then, not before. At {{t:40}} ms `Stop` arrives: `Command` and `Running` both go OFF in that scan, although `AtSpeed` is still TRUE and falls only at {{t:50}} ms.

Then `Start` is pressed at {{t:70}} ms and stays pressed. `Stop` at {{t:100}} ms must stop the motor although `Start` is still down, and when `Stop` is released at {{t:110}} ms the motor must stay stopped. `Start` is let go at {{t:130}} ms, and only the new press at {{t:140}} ms brings `Command` ON. Then press {{ui:learn.check}}.
