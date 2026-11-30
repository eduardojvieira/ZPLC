## An output that remembers

A machine often has to remember something after its cause has gone: a lamp that stays on after the level has recovered, a horn that keeps sounding after the door has closed again. A program has no separate place for that memory. In Instruction List the memory is an output variable, because a variable keeps its value from one scan to the next.

That gives every line a second kind of value to read. A line such as `LD Lamp` does not read a sensor: it loads the value that `Lamp` received at the end of the previous scan, because the `ST Lamp` that writes it comes later in the list. A program that reads its own output near the top and writes it at the bottom starts each scan from the result of the scan before.

You already know that each line works on the current result left by the lines above it, and that the order of the lines is the order of the work. The same lines in another order can describe another machine.

## Worked example

A tank has a switch `LowLevel`, TRUE while the level is too low, and a warning lamp `Lamp` that an operator clears with the button `Ack`. The lamp must come on when the level is low and stay on after the level has recovered, until the operator presses `Ack`. While the level is still low, the lamp must stay on whatever `Ack` does.

```il
PROGRAM Tank
VAR_INPUT
    LowLevel AT %I0.0 : BOOL;
    Ack AT %I0.1 : BOOL;
END_VAR
VAR_OUTPUT
    Lamp AT %Q0.0 : BOOL;
END_VAR

        LD    Lamp
        ANDN  Ack
        OR    LowLevel
        ST    Lamp
END_PROGRAM
```

Read it from the top. `LD Lamp` loads the lamp as the previous scan left it. `ANDN Ack` clears that value while the button is pressed. `OR LowLevel` then switches the result on while the level is low, and `ST Lamp` stores it for the next scan. The OR line comes after the ANDN line, so the level has the last word.

ZPLC ran this program against a scenario. `LowLevel` went TRUE at 1 s and `Lamp` went ON in the same scan. `LowLevel` went FALSE at 2 s and `Lamp` stayed ON, held by its own previous value. `Ack` was pressed at 3 s and `Lamp` went OFF; it stayed OFF when `Ack` was released at 4 s. The level was low again at 5 s and `Lamp` went ON. `Ack` was pressed at 6 s with the level still low and `Lamp` stayed ON. The level recovered at 7 s, with `Ack` still pressed, and `Lamp` went OFF.

```timing
span: 9000
signals:
  - { name: LowLevel, edges: [1000, 2000, 5000, 7000] }
  - { name: Ack, edges: [3000, 4000, 6000, 8000] }
  - { name: Lamp, edges: [1000, 3000, 5000, 7000] }
caption: The lamp holds after the level recovers, until Ack is pressed
```

## Common mistakes

- Never reading the output. With `LD LowLevel` and `ST Lamp` as the only lines, `Lamp` followed the level: ON at 1 s, OFF at 2 s, ON at 5 s and OFF at 7 s, and `Ack` had no effect.
- Storing before the condition is complete. With `LD Lamp`, `OR LowLevel`, `ST Lamp` and then `ANDN Ack`, the last line changed only the current result and nothing stored it. `Lamp` went ON at 1 s and never went OFF.
- Using AND where ANDN is needed. With `AND Ack` in place of `ANDN Ack`, the previous value passed only while the button was pressed, so `Lamp` went OFF at 2 s as soon as the level recovered.

## Check yourself

```quiz
question: In the tank program, LowLevel is FALSE, Ack is FALSE and Lamp was ON at the end of the previous scan. What is Lamp after this scan?
options:
  - { text: 'ON', correct: true, feedback: 'Yes. LD Lamp loads the old value, ANDN Ack keeps it because Ack is FALSE, and OR LowLevel adds nothing. In the run, Lamp stayed ON between 2 s and 3 s.' }
  - { text: 'OFF, because LowLevel is FALSE', feedback: 'LowLevel only switches the lamp on. Nothing in the program switches it off except Ack.' }
  - { text: 'It depends on the scan before the last one', feedback: 'Only the value stored at the end of the previous scan is read. The earlier ones are gone.' }
```

```quiz
question: In the run, Ack was pressed at 6 s while the level was still low. Why did Lamp stay ON?
options:
  - { text: 'The OR LowLevel line comes after ANDN Ack and switches the result on again', correct: true, feedback: 'Yes. ANDN Ack cleared the held value, and the next line put the result back on while the level was low.' }
  - { text: 'Ack is not read when Lamp is ON', feedback: 'Ack is read on every scan. At 3 s the same press switched the lamp OFF, because the level was no longer low.' }
  - { text: 'The program stores Lamp before it reads Ack', feedback: 'The ST line is the last one. Every line above it ran before the value was stored.' }
```

## What you will do in the practice

A door alarm has an input `Armed`, a door contact `DoorOpen` and a button `Silence`, and it drives a siren. The starting program makes `Siren` follow the door. You will make the siren start when the alarm is armed and the door opens, keep sounding after the door closes, and go off when `Silence` is pressed, even if the door is still open. A door that opens while the alarm is disarmed must not start it. The scenario runs for {{t:120}} ms. Then press {{ui:learn.check}}.
