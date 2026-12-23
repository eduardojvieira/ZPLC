## A condition that must be true

Some outputs may be ON only while another condition is TRUE. A press may move only while its door is closed. A filling valve may open only while the tank is not full. A motor may start only while the air pressure is present. Such a condition is a **permissive**: it allows the output, and it never turns it on by itself. When the permissive is FALSE, the output must be OFF, whatever the command says.

The command and the permissive are different signals with different jobs. The command says "I want it on". The permissive says "it may be on". An output needs both. A rule of the program that keeps one thing from happening unless another is true is called an **interlock**.

Two moments matter. The first is when the permissive goes FALSE while the machine is running: the machine must stop at once, not at its next start. The second is when the permissive comes back TRUE: whether the machine runs again depends on whether somebody is still asking for it. The timing diagram below is from a run of the worked example; time runs to the right and a line is up while its signal is ON.

```timing
span: 110
signals:
  - { name: Pedal, edges: [20, 100] }
  - { name: DoorClosed, edges: [0, 50, 70] }
  - { name: Ram, edges: [20, 50, 70, 100] }
caption: The ram follows the pedal only while the door is closed
```

## Worked example

A press has a ram, `Ram`, that moves only while the operator holds a foot pedal, `Pedal`, and only while the door is closed, `DoorClosed`. The pedal is a hold-to-run control: the ram is meant to move for as long as the foot stays down.

```st
PROGRAM Press
VAR_INPUT Pedal AT %I0.0 : BOOL; DoorClosed AT %I0.1 : BOOL; END_VAR
VAR_OUTPUT Ram AT %Q0.0 : BOOL; END_VAR
Ram := Pedal AND DoorClosed;
END_PROGRAM
```

ZPLC ran this program against a scenario in which the door is closed from the start, the operator presses the pedal at {{t:20}} ms, the door opens at {{t:50}} ms, the door closes again at {{t:70}} ms, and the operator lifts the foot at {{t:100}} ms.

- `Ram` came ON at {{t:20}} ms, with the pedal.
- `Ram` went OFF at {{t:50}} ms, when the door opened, although the pedal was still down. The permissive decided.
- `Ram` came ON again at {{t:70}} ms, when the door closed, because the pedal had never been released.
- `Ram` went OFF at {{t:100}} ms, with the pedal.

The same run with `Ram := Pedal;` kept the ram ON from {{t:20}} ms to {{t:100}} ms and ignored the door.

For a hold-to-run pedal, moving again at {{t:70}} ms is what the operator asked for. A machine started by a push button is different: when its guard closes it must wait for a new press. A button that has been held down, or is stuck, since before the guard opened is not a new press. What tells the two apart is the rising edge of the button, not its level: `R_TRIG`, from the lesson on edges and counters, gives it.

## Common mistakes

- Treating the permissive as a command. Closing a door only allows the machine to run; it must never start it.
- Reading the signal the wrong way round. `GuardClosed` is TRUE when the guard is closed, so a program that runs the motor while it is FALSE runs the motor with the guard open.
- Checking the permissive only at the moment of starting. An open guard has to stop a machine that is already running, not only refuse a new start.
- Reading the level of a start button. If the button is still down when the guard closes, its level starts the machine at once. A new start is a rising edge.
- Calling `R_TRIG` only while the guard is closed. An instance that is not called does not see the button go down, and takes the old press for a new one when the guard closes. Call it on every scan.
- Forgetting the confirmation. A closed guard does not mean the motor is turning: `Running` still has to wait for the plant to report `AtSpeed`.

> [!WARNING]
> A guard that protects people is wired and monitored by hardware made for that job. This lesson shows only the logic of a permissive, and a program is never the only thing between a person and a machine.

## Check yourself

```quiz
question: In the press run the pedal is still down when the door closes at 70 ms. What does Ram do at 70 ms?
options:
  - { text: 'It comes ON again', correct: true, feedback: 'Yes. Both conditions are TRUE again, and the pedal never went away, so the ram moves.' }
  - { text: 'It stays OFF until the pedal is released and pressed again', feedback: 'This program has no memory of the door opening. The ram follows Pedal AND DoorClosed at every scan.' }
  - { text: 'It stays OFF, because the door opened at 50 ms', feedback: 'The door opening only turned the ram OFF while it was open. When it closes, the condition is TRUE again.' }
```

```quiz
question: A press program uses Ram := Pedal; and does not read the door. The door opens at 50 ms while the pedal is down. What is Ram at 60 ms?
options:
  - { text: 'ON', correct: true, feedback: 'Right. Nothing in this line looks at the door, so the ram follows the pedal from 20 ms to 100 ms.' }
  - { text: 'OFF, because the door is open', feedback: 'The door is not in this expression. A permissive that the program does not read cannot stop anything.' }
  - { text: 'OFF, because the pedal was pressed before the door opened', feedback: 'The order of the two events does not matter to this line. It copies the pedal.' }
```

## What you will do in the practice

The starter holds `Command` once `Start` has been pressed and drops it with `Stop`. When the guard opens at {{t:50}} ms the motor keeps running, and it stops only with `Stop` at {{t:120}} ms.

You will make an open guard stop the motor and make `Start` do nothing while the guard is open. The guard is closed at the beginning. `Start` at {{t:10}} ms brings `Command` ON at {{t:10}} ms and `Running` ON at {{t:30}} ms, when the plant reports `AtSpeed`. The guard opens at {{t:50}} ms: `Command` and `Running` go OFF in that scan. `Start` at {{t:60}} ms, with the guard open, must change nothing. The guard closes at {{t:80}} ms and `Command` stays OFF, because nobody has pressed `Start`. A new `Start` at {{t:90}} ms brings `Command` ON, and `Running` follows at {{t:110}} ms. `Stop` at {{t:120}} ms turns both OFF.

Then the scenario holds `Start` down from {{t:140}} to {{t:220}} ms. `Command` comes ON at {{t:140}} ms, and the guard opens at {{t:170}} ms and closes at {{t:190}} ms with `Start` still down. `Command` must stay OFF: nobody has pressed `Start` again. The new press at {{t:230}} ms brings it ON. At the end the guard opens at {{t:250}} ms, `Start` is pressed at {{t:260}} ms with the guard open and stays pressed, and the guard closes at {{t:280}} ms. That press came too early, so `Command` must stay OFF. Then press {{ui:learn.check}}.
