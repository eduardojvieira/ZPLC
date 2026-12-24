## What this is for

A machine that has a fault should not forget it. Think of an oven that overheats and shuts off its heater. If the oven cools down for a minute and the heater turns itself on again, the operator never learns that something went wrong, and the cause is still there. A better machine remembers the fault, shows an alarm, and waits for a person to look at it and press a **reset** button.

This page explains how to make a program remember a fault, why the reset must be a deliberate act, and why the order of the rungs matters. The practice then applies it to a tank pump.

## The idea: a fault that stays

A sensor reading is **momentary**: it is true only while the condition lasts. A fault you want to keep needs a bit of **memory**, called a **latch**. A latch is a bit that is turned on by the fault and stays on after the fault is gone.

The two coils that remember are made for this.

- A **set** coil turns its bit on when power reaches it, and leaves it on, even after the power is gone.
- A **reset** coil turns its bit off when power reaches it, and leaves it off.

So the pattern has two rungs: one sets the latch when the fault appears, and one resets it when a person asks for it.

## Worked example

An oven switches its heater off when it overheats. The sensor is `Overheat`, the reset button is `Reset`, the fault latch is `Locked` and the alarm lamp is `Alarm`.

```ld-figure
src: reading/oven-latch.ld.json
caption: An overheat latch. Rung 1 sets it, rung 2 resets it, and rung 3 shows it on a lamp.
```

Look at rung 2. It resets `Locked` only when three things are true: the latch is on, the overheat is gone, and the reset button is pressed. The middle condition is the important one. Without it, a reset that is pressed while the overheat is still present would clear the latch, and the alarm would go off for as long as the button is held although the fault is still happening.

A good rule: **a reset must never clear a fault that is still happening**, and a reset must be an **action** by a person, not a state. The practice uses the same idea for a pump.

## Try it

Switch `Overheat` on. The alarm turns on. Switch `Overheat` off again: the alarm stays on, because the latch remembers. Now press `Reset`. The alarm goes off. Then try pressing `Reset` while `Overheat` is still on, and see that the latch does not clear.

```ld-try
src: reading/oven-latch.ld.json
inputs:
  - { name: Overheat, kind: switch }
  - { name: Reset, kind: push }
outputs: [Alarm]
timing: [Overheat, Alarm, Reset]
caption: Switch Overheat on and off, then press Reset. Try Reset while Overheat is on.
```

## What happens over time

```timing
span: 6000
signals:
  - { name: Overheat, edges: [1000, 2000] }
  - { name: Alarm, edges: [1000, 3000] }
  - { name: Reset, edges: [3000, 3500] }
marks:
  - { from: 2000, to: 3000, label: Latch }
caption: The overheat lasts one second. The alarm lasts until Reset.
```

Between the moment the overheat disappears and the moment `Reset` is pressed, the alarm is on although the input is off. That interval is the whole point of the latch: it is the time in which a person can notice.

## The order of the rungs matters

A PLC solves the rungs from top to bottom, one scan at a time, and a variable keeps the value that the last rung gave it. So when two rungs write the same bit, **the lower one wins**.

Imagine that rung 1 sets `Locked` when the fault is present, and rung 2 resets it when reset is pressed. If both conditions are true in the same scan, the later rung, the reset, wins, and the fault is cleared although it is still there. ZPLC ran the oven with the rung 2 condition "the overheat is gone" removed: with the overheat on from 1 s, the alarm went OFF the moment `Reset` was pressed at 1.5 s and came back ON when it was released at 2 s. That is why the reset rung of the oven needs the "fault is gone" condition.

The same applies to a rung that reads a bit. It sees what the rungs above it wrote in this scan, and what the rungs below it wrote in the previous scan. ZPLC ran the oven with the lamp rung moved above the two latch rungs: `Alarm` came ON at 1.01 s instead of 1 s, one scan late.

## Common mistakes

> [!WARNING]
> A latched alarm on the screen does not make a machine safe. An emergency stop is wired in hardware and never depends on the PLC program, and ZPLC makes no safety claim. The latch is a convenience for the operator.

- Using a plain coil for a fault. The coil follows the input, so the fault disappears with the input.
- Letting the reset clear the fault while the cause is still present.
- Letting a reset button that is already held down clear the latch the moment the fault goes away. In a run of the oven with `Reset` held from 0.5 s, the alarm went OFF at 2 s, when the overheat ended, and nobody had pressed anything after the fault. A good reset needs a fresh press after the fault has gone, which means the button must be released and pressed again. A contact that conducts only on the scan of the press does that: the P contact, a positive transition contact, on `Reset`.
- Reading a bit in a rung that is above the rungs that write it. The rung sees the value of the previous scan.

## Check yourself

```quiz
question: Overheat is still on and the operator presses Reset. The reset rung does not check Overheat. What happens in the same scan?
options:
  - { text: 'The latch is cleared although the fault is still there, so the alarm goes OFF while Reset is held.', correct: true, feedback: 'Right. A reset must not act on a fault that is still happening.' }
  - { text: 'Nothing, because a set coil always beats a reset coil.', feedback: 'Not in a PLC. The rung solved last decides.' }
```

```quiz
question: Two rungs write the same bit in the same scan. Which value does the bit have at the end?
options:
  - { text: 'The value written by the rung lower in the program.', correct: true, feedback: 'Right. Rungs are solved from top to bottom, so the last one wins.' }
  - { text: 'The value written by the rung higher in the program.', feedback: 'The higher rung runs first and is overwritten.' }
  - { text: 'Random.', feedback: 'A scan is deterministic. The order of the rungs decides.' }
```

## What you will do in the practice

The starting program has a pump rung and an alarm rung. The alarm rung lights `Alarm` while `EStop` or `PumpFault` is on, so `Alarm` falls as soon as the fault input goes away. In the scenario the pump starts at {{t:10}} ms and stops at {{t:70}} ms. `PumpFault` comes on at {{t:80}} ms and goes away at {{t:90}} ms. `Reset` is pressed at {{t:100}} ms, after the fault has gone. `EStop` comes on at {{t:120}} ms and goes away at {{t:130}} ms, and `Reset` is pressed again at {{t:140}} ms.

You will make `Alarm` stay ON from the fault until the press of `Reset` that follows it: ON at {{t:80}} ms, OFF at {{t:100}} ms, ON again at {{t:120}} ms and OFF at {{t:140}} ms. `Pump` and `Alarm` are never ON together. A `Reset` that is held down while a fault is present must not clear it. The oven program with the names of this practice is not enough: it keeps only one of the two faults, and a held `Reset` clears it the moment the fault goes away.

The scenario tries both. At {{t:130}} ms `EStop` has gone and `Alarm` must still be ON. The second pump fault comes at {{t:370}} ms, while the pump runs and with `Reset` held down since {{t:360}} ms: `Pump` must stop and `Alarm` must come ON in that scan. `PumpFault` goes away at {{t:390}} ms with `Reset` still down. That is not a new press, so `Alarm` stays ON. `Reset` is released at {{t:410}} ms, and the press at {{t:420}} ms turns `Alarm` OFF. At {{t:530}} ms `AutoEnable` goes OFF while the pump fills the tank, and `Pump` must be OFF from that scan. Then press {{ui:learn.check}}.
