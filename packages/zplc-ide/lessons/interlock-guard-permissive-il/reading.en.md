## A condition that must be true

Some outputs may be ON only while another condition is TRUE. A saw blade may turn only while its guard is down. A filling valve may open only while the tank is not full. A motor may start only while the air pressure is present. Such a condition is a **permissive**: it allows the output, and it never turns it on by itself. When the permissive is FALSE, the output must be OFF, whatever the command says.

The command and the permissive are different signals with different jobs. The command says "I want it on". The permissive says "it may be on". An output needs both. A rule of the program that keeps one thing from happening unless another is true is called an **interlock**.

In Instruction List one value is carried from line to line, the **current result**. `LD` loads a signal into it. `AND` keeps it TRUE only if the next signal is TRUE as well, and `ANDN` keeps it TRUE only if the next signal is FALSE. `ST` copies the current result into an output and leaves the current result as it was. So a line that applies a permissive is part of the condition of every `ST` written below it, and of none written above it.

Two moments matter. The first is when the permissive goes FALSE while the machine is running: the machine must stop at once, not at its next start. The second is when the permissive comes back TRUE: whether the machine runs again depends on whether somebody is still asking for it. The timing diagram below is from a run of the worked example; time runs to the right and a line is up while its signal is ON.

```timing
span: 6000
signals:
  - { name: RunSwitch, edges: [1000, 5000] }
  - { name: GuardDown, edges: [0, 2500, 3500] }
  - { name: Extractor, edges: [1000, 5000] }
  - { name: Blade, edges: [1000, 2500, 3500, 5000] }
caption: The extractor follows the switch; the blade needs the guard down as well
```

## Worked example

A bench saw has a dust extractor, `Extractor`, and a blade motor, `Blade`. The operator switches the saw on with `RunSwitch`. The extractor may run whenever the saw is switched on. The blade may turn only while the blade guard is down, which the sensor `GuardDown` reports as TRUE. Both are hold-to-run: they follow the switch for as long as it is on.

```il
PROGRAM Saw
VAR_INPUT
    RunSwitch AT %I0.0 : BOOL;
    GuardDown AT %I0.1 : BOOL;
END_VAR
VAR_OUTPUT
    Extractor AT %Q0.0 : BOOL;
    Blade AT %Q0.1 : BOOL;
END_VAR

        LD    RunSwitch
        ST    Extractor
        AND   GuardDown
        ST    Blade
END_PROGRAM
```

Follow the lines. `LD RunSwitch` makes the switch the current result, and `ST Extractor` copies it to the extractor. After that line the current result is still the switch, so `AND GuardDown` makes it TRUE only while the switch is on and the guard is down, and `ST Blade` copies that to the blade.

ZPLC ran this program against a scenario in which the guard is down from the start, the operator switches the saw on at 1 s, the guard is lifted at 2.5 s, it comes down again at 3.5 s, and the operator switches the saw off at 5 s.

- `Extractor` and `Blade` came ON at 1 s, with the switch.
- `Blade` went OFF at 2.5 s, when the guard was lifted, although the switch was still on. The permissive decided. `Extractor` kept running.
- `Blade` came ON again at 3.5 s, when the guard came down, because the switch had never been turned off.
- `Extractor` and `Blade` went OFF at 5 s, with the switch.

For a hold-to-run switch, turning again at 3.5 s is what the operator asked for. A machine started by a push button is different, and the practice says what that machine must do when its guard closes.

## Common mistakes

- Treating the permissive as a command. A guard that is down only allows the blade to turn; it must never turn it.
- Reading the signal the wrong way round. A sensor that is TRUE when something is wrong needs `ANDN`, which keeps the current result only while the sensor is FALSE; `AND` would keep it only while the sensor is wrong.
- Expecting a line to reach back to an `ST` above it. In the run, `Extractor` ignored the guard because its `ST` was written before the `AND GuardDown` line.
- Checking the permissive only at the moment of starting. An open guard has to stop a machine that is already running, not only refuse a new start.
- Forgetting the confirmation. A closed guard does not mean the motor is turning: `Running` still has to wait for the plant to report `AtSpeed`.

> [!WARNING]
> A guard that protects people is wired and monitored by hardware made for that job. This lesson shows only the logic of a permissive, and a program is never the only thing between a person and a machine.

## Check yourself

```quiz
question: In the saw run the switch is still on when the guard comes down at 3.5 s. What does Blade do at 3.5 s?
options:
  - { text: 'It comes ON again', correct: true, feedback: 'Yes. The current result is TRUE again at the AND line, and the switch never went away, so the blade turns.' }
  - { text: 'It stays OFF until the switch is turned off and on again', feedback: 'This program has no memory of the lifted guard. Blade follows RunSwitch AND GuardDown on every scan.' }
  - { text: 'It stays OFF, because the guard was lifted at 2.5 s', feedback: 'The lifted guard only turned Blade OFF while it was lifted. When it comes down, the condition is TRUE again.' }
```

```quiz
question: In the saw program the guard is lifted at 2.5 s with the switch on. What is Extractor at 3 s?
options:
  - { text: 'ON', correct: true, feedback: 'Right. Extractor is copied by the ST line above the AND line, so the guard is not part of its condition.' }
  - { text: 'OFF, because the guard is lifted', feedback: 'The guard is read by a line written after the ST of Extractor, so Extractor never sees it.' }
  - { text: 'OFF, because Blade is OFF', feedback: 'Extractor is written before Blade and does not depend on it.' }
```

## What you will do in the practice

The starting program holds `Command` with a seal-in: `Start` or `Command` itself, and not `Stop`. Then `Running` is `Command` together with the plant's `AtSpeed`. When the guard opens at {{t:50}} ms the motor keeps running, and it stops only with `Stop` at {{t:120}} ms.

You will make an open guard stop the motor and make `Start` do nothing while the guard is open. The guard is closed at the beginning. `Start` at {{t:10}} ms brings `Command` ON at {{t:10}} ms and `Running` ON at {{t:30}} ms, when the plant reports `AtSpeed`. The guard opens at {{t:50}} ms: `Command` and `Running` go OFF in that scan. `Start` at {{t:60}} ms, with the guard open, must change nothing. The guard closes at {{t:80}} ms and `Command` stays OFF, because nobody is pressing `Start`. A new `Start` at {{t:90}} ms brings `Command` ON, and `Running` follows at {{t:110}} ms. `Stop` at {{t:120}} ms turns both OFF.

Then the scenario holds `Start` down from {{t:140}} to {{t:220}} ms. `Command` comes ON at {{t:140}} ms, and the guard opens at {{t:170}} ms and closes at {{t:190}} ms with `Start` still down. `Command` must stay OFF: a button that has been held down, or is stuck, since before the guard opened is not a new press. What tells the two apart is the rising edge of the button, not its level, and an `R_TRIG` block gives it. The new press at {{t:230}} ms brings `Command` ON.

At the end the guard opens at {{t:250}} ms, `Start` is pressed at {{t:260}} ms with the guard open and stays pressed, and the guard closes at {{t:280}} ms. That press came too early, so `Command` must stay OFF. Last, `Stop` is pressed at {{t:300}} ms and `Start` at {{t:310}} ms, and `Stop` is released at {{t:330}} ms with `Start` still down: `Command` must stay OFF there too. The block has to see every press, also one that comes while the guard is open or `Stop` is down: call it on every scan. Then press {{ui:learn.check}}.
