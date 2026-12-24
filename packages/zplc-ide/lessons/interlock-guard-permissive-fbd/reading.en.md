## A condition that must be true

Some outputs may be ON only while another condition is TRUE. A garage door may close only while nothing blocks its path. A filling valve may open only while the tank is not full. A motor may start only while the air pressure is present. Such a condition is a **permissive**: it allows the output, and it never turns it on by itself. When the permissive is FALSE, the output must be OFF, whatever the command says.

The command and the permissive are different signals with different jobs. The command says "I want it on". The permissive says "it may be on". An output needs both. A rule of the program that keeps one thing from happening unless another is true is called an **interlock**.

In a Function Block Diagram the command and the permissive meet in an AND block, whose `OUT` is TRUE only while both of its inputs are TRUE. Some permissives arrive the other way round: a sensor that is TRUE when something is wrong, such as a light beam that is broken. A NOT block turns it into a signal that is TRUE when all is well.

Two moments matter. The first is when the permissive goes FALSE while the machine is running: the machine must stop at once, not at its next start. The second is when the permissive comes back TRUE: whether the machine runs again depends on whether somebody is still asking for it. The timing diagram below is from a run of the worked example; time runs to the right and a line is up while its signal is ON.

```timing
span: 6000
signals:
  - { name: CloseButton, edges: [1000, 5000] }
  - { name: BeamBroken, edges: [2500, 3500] }
  - { name: Closing, edges: [1000, 2500, 3500, 5000] }
caption: The door closes only while the button is held and the beam is clear
```

## Worked example

A garage door closes while its owner holds a wall button, `CloseButton`. A light beam across the opening gives `BeamBroken`, which is TRUE while something is in the way. The motor output is `Closing`. The button is a hold-to-run control: the door is meant to move for as long as the button stays down.

The diagram needs two blocks between the inputs and the output:

1. A NOT block takes `BeamBroken`. Its `OUT` is TRUE while the way is clear.
2. An AND block takes `CloseButton` on `IN1` and the `OUT` of the NOT block on `IN2`. Its `OUT` goes to the output block `Closing`.

ZPLC ran this diagram against a scenario in which the owner presses the button at 1 s, something breaks the beam at 2.5 s, the way is clear again at 3.5 s, and the owner lets go of the button at 5 s.

- `Closing` came ON at 1 s, with the button.
- `Closing` went OFF at 2.5 s, when the beam broke, although the button was still down. The permissive decided.
- `Closing` came ON again at 3.5 s, when the beam cleared, because the button had never been released.
- `Closing` went OFF at 5 s, with the button.

The same run with the button wired straight to `Closing` kept the door closing from 1 s to 5 s and ignored the beam. And with `BeamBroken` wired to the AND block without the NOT block, the door closed only from 2.5 s to 3.5 s, while something was in the way.

For a hold-to-run button, moving again at 3.5 s is what the owner asked for. A machine started by a push button is different, and the practice says what that machine must do when its guard closes.

## Common mistakes

- Treating the permissive as a command. A clear beam only allows the door to close; it must never close it.
- Reading the signal the wrong way round. `BeamBroken` is TRUE when the beam is broken, so the permissive is its opposite. Wired straight into the AND block, it lets the door close only while something is in the way.
- Checking the permissive only at the moment of starting. An open guard has to stop a machine that is already running, not only refuse a new start.
- Forgetting the confirmation. A closed guard does not mean the motor is turning: `Running` still has to wait for the plant to report `AtSpeed`.

> [!WARNING]
> A guard that protects people is wired and monitored by hardware made for that job. This lesson shows only the logic of a permissive, and a program is never the only thing between a person and a machine.

## Check yourself

```quiz
question: In the garage-door run the button is still down when the beam clears at 3.5 s. What does Closing do at 3.5 s?
options:
  - { text: 'It comes ON again', correct: true, feedback: 'Yes. Both inputs of the AND block are TRUE again, and the button never went away, so the door closes.' }
  - { text: 'It stays OFF until the button is released and pressed again', feedback: 'This diagram has no memory of the broken beam. Closing follows the button and the clear beam on every scan.' }
  - { text: 'It stays OFF, because the beam broke at 2.5 s', feedback: 'The broken beam only turned Closing OFF while it was broken. When it clears, the condition is TRUE again.' }
```

```quiz
question: A diagram wires CloseButton straight to Closing and never reads the beam. The beam breaks at 2.5 s with the button down. What is Closing at 3 s?
options:
  - { text: 'ON', correct: true, feedback: 'Right. Nothing in this wire looks at the beam, so Closing follows the button from 1 s to 5 s.' }
  - { text: 'OFF, because the beam is broken', feedback: 'The beam is not wired to anything. A permissive that the diagram does not read cannot stop anything.' }
  - { text: 'OFF, because the button was pressed before the beam broke', feedback: 'The order of the two events does not matter to a wire. Closing copies the button.' }
```

## What you will do in the practice

The starting diagram holds `Command` with an RS block called `Hold`: `Start` sets it and `Stop` resets it. An AND block gives `Running` when `Command` and the plant's `AtSpeed` are both TRUE. When the guard opens at {{t:50}} ms the motor keeps running, and it stops only with `Stop` at {{t:120}} ms.

You will make an open guard stop the motor and make `Start` do nothing while the guard is open. The guard is closed at the beginning. `Start` at {{t:10}} ms brings `Command` ON at {{t:10}} ms and `Running` ON at {{t:30}} ms, when the plant reports `AtSpeed`. The guard opens at {{t:50}} ms: `Command` and `Running` go OFF in that scan. `Start` at {{t:60}} ms, with the guard open, must change nothing. The guard closes at {{t:80}} ms and `Command` stays OFF, because nobody is pressing `Start`. A new `Start` at {{t:90}} ms brings `Command` ON, and `Running` follows at {{t:110}} ms. `Stop` at {{t:120}} ms turns both OFF.

Then the scenario holds `Start` down from {{t:140}} to {{t:220}} ms. `Command` comes ON at {{t:140}} ms, and the guard opens at {{t:170}} ms and closes at {{t:190}} ms with `Start` still down. `Command` must stay OFF: a button that has been held down, or is stuck, since before the guard opened is not a new press. What tells the two apart is the rising edge of the button, not its level, and an `R_TRIG` block gives it. The new press at {{t:230}} ms brings `Command` ON.

At the end the guard opens at {{t:250}} ms, `Start` is pressed at {{t:260}} ms with the guard open and stays pressed, and the guard closes at {{t:280}} ms. That press came too early, so `Command` must stay OFF. Last, `Stop` is pressed at {{t:300}} ms and `Start` at {{t:310}} ms, and `Stop` is released at {{t:330}} ms with `Start` still down: `Command` must stay OFF there too. The block has to see the button itself: wire `Start` alone to its `CLK`, not `Start` combined with the guard or with `Stop`. Then press {{ui:learn.check}}.
