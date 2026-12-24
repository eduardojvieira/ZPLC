## What this is for

Think of the call button beside a hospital bed. A patient presses it for half a second, and a light stays on above the door until a nurse comes and cancels it. The light must remember the call even though the button was released long ago. The same need appears in machines: an alarm that must stay visible after a fault disappears, a gate that stays open after the command pulse, a batch flag that stays set until the operator clears it.

A plain coil cannot do this. A plain coil shows the power that reaches it right now, scan after scan, and forgets it at once. Two coils remember, **SET** and **RESET**, and this page looks at them closely.

## The idea

A **SET coil**, also called a latch coil, turns its variable on when power reaches it, and then leaves it on, even after the power is gone. A **RESET coil**, also called an unlatch coil, turns the same variable off when power reaches it, and leaves it off.

- Power reaches a SET coil: the variable becomes `TRUE` and stays `TRUE`.
- Power reaches a RESET coil: the variable becomes `FALSE` and stays `FALSE`.
- No power reaches either coil: the variable keeps whatever it had.

So a variable that holds a state is built from two rungs: one rung that sets it and one rung that resets it. Think of a light switch with two separate buttons, one "on" and one "off", and a lamp that remembers the last button pressed.

Recall that the program runs in scans: read inputs, solve the rungs from top to bottom, write outputs, repeat. A variable that a SET coil has turned on simply stays on in the memory of the PLC from one scan to the next.

In industry the same pair of coils holds a motor running state on a conveyor, remembers that a bottle jam happened, or keeps a tank-filling cycle in progress. The pattern is always the same: one event starts the memory, and a different event ends it. Because the memory is a plain variable, other rungs can read it with an ordinary contact, as they would read a button.

## When both arrive together

What if the call and the cancel are pressed in the same scan? Both rungs have power. The rungs run from top to bottom, so the SET coil writes `TRUE` first and the RESET coil writes `FALSE` afterwards. The rung that comes **last** decides.

This is the **priority** of the latch, and you choose it with the order of the rungs. An alarm that must not be lost usually gives priority to SET, so that a new fault is never cleared by an old acknowledge. A stop function usually gives priority to RESET. This is how the scan order of this runtime works. Other PLCs may order things differently, so check the manual of the PLC you use.

## Worked example

A tank is filled in cycles. A short press of FillButton starts a filling cycle, and the fill valve stays open after the button is released, until the float switch TankFull says the tank is full or somebody presses StopButton. A press of FillButton while the tank is already full must do nothing, and a stop must always end the cycle, even if somebody presses FillButton at the same moment. In ZPLC, a SET coil is drawn with an S inside the parentheses and a RESET coil with an R.

```ld-figure
src: reading/tank-filling.ld.json
caption: One rung sets FillValve, a rung below it resets it
```

The SET rung has two contacts in series: the button, and a normally closed contact on TankFull, so that a full tank cannot start a cycle. The RESET rung has two contacts in parallel, because either a full tank or the stop button ends the cycle. The RESET rung is written below the SET rung, so when both have power in the same scan, the reset has the last word.

ZPLC accepts exactly one SET and one RESET for a variable, each in its own rung. Two rungs that both write the variable with coils in other ways are refused as multiple writers.

Press Run, then press FillButton and release it. The valve stays open. Switch TankFull on: the valve closes. Switch it off, start a cycle again, and this time hold StopButton and press FillButton together.

```ld-try
src: reading/tank-filling.ld.json
inputs:
  - { name: FillButton, kind: push }
  - { name: StopButton, kind: push }
  - { name: TankFull, kind: switch }
outputs: [FillValve]
timing: [FillButton, StopButton, FillValve]
caption: A short press of FillButton opens the valve; a full tank or StopButton closes it
```

The diagram shows two cycles. The first is started by a short press and ended by StopButton. Then FillButton and StopButton are pressed in the same scan, and the valve stays closed: the RESET rung comes last and wins.

```timing
span: 1500
signals:
  - { name: FillButton, edges: [100, 300, 1100, 1300] }
  - { name: StopButton, edges: [800, 1000, 1100, 1300] }
  - { name: FillValve, edges: [100, 800] }
marks:
  - { from: 100, to: 800, label: 'SET – RESET' }
caption: The valve is remembered from the press until the stop; a press together with the stop does not open it
```

## Common mistakes

- Using a SET coil and forgetting the RESET. The variable then stays on forever.
- Putting the SET and the RESET for the same variable in the wrong order and getting the opposite priority from the one you wanted.
- Using a plain coil and a SET coil on the same variable. Choose one way of writing it.
- Believing that a SET coil is a pulse. It is the opposite: it holds.

> [!WARNING]
> A latch starts from its initial value after a restart unless its variable is declared `RETAIN`, whose value ZPLC keeps across a restart. The variable table of a Ladder program has no RETAIN option, so a latch drawn in Ladder always starts from its initial value. Never rely on a latch to keep a dangerous machine in a safe state. An emergency stop is wired in hardware and never depends on the PLC program.

## Check yourself

```quiz
question: Rung 1 has a SET coil on Alarm driven by Fault. Rung 2 has a RESET coil on Alarm driven by Ack. Fault and Ack are both true in the same scan. What is Alarm after the scan?
options:
  - { text: 'FALSE, because the RESET rung comes last', correct: true, feedback: 'Right. Both coils act, and the one scanned last leaves its value.' }
  - { text: 'TRUE, because a fault is more important', feedback: 'Importance does not decide it. The order of the rungs does.' }
  - { text: 'It keeps its old value', feedback: 'Both coils have power, so the variable is written twice, and the last write remains.' }
```

```quiz
question: The call button is pressed for half a second and released. Nobody presses cancel. What is CallLamp ten minutes later?
options:
  - { text: 'TRUE, because the SET coil turned it on and nothing reset it', correct: true, feedback: 'Yes. Without power on either coil, the variable keeps the last value written.' }
  - { text: 'FALSE, because the button was released', feedback: 'That is how a plain coil behaves. A SET coil leaves the variable on after its power is gone.' }
  - { text: 'FALSE, after one scan', feedback: 'No rung writes FALSE until the cancel button is pressed, so the lamp stays on.' }
```

## What you will do in the practice

In the starting program the alarm outputs are plain coils driven by `Fault`, so they go off as soon as the fault is gone, which is the wrong behavior. You will make both alarms stay on after the fault is gone and go off only with `Ack`, and, when `Fault` and `Ack` arrive together at {{t:50}} ms, make `SetFirst` stay on and `ResetFirst` go off. Then press {{ui:learn.check}}.
