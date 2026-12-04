## A machine made of blocks

Many machines are a few small jobs that work together: something remembers that the machine was switched on, something waits before a step may begin, and something keeps a motor turning for a while after the machine stops. Each of those jobs is already written as a standard function block. Your program declares one instance of each block it needs, places each instance in a rung, and wires the pins of the block to the signals of the machine.

You have used blocks one at a time: a TON in the lesson on timers, a CTUD for the car park, your own block for two pumps. This page is about the step that comes next: several blocks in one program, where the output of one block feeds the input of another.

## Standard blocks and their pins

A declaration such as `Settle : TON` creates an instance, a block with a memory of its own. In a rung, the power that reaches the block enters its first input, which the editor marks as connected. The other inputs take a variable or a constant, and each output you need is bound to a variable.

The **RS** block is a latch. It remembers whether it was set or reset last.

- **S**, set, a BOOL. While S is TRUE, the output Q1 becomes TRUE.
- **R1**, reset, a BOOL. While R1 is TRUE, Q1 becomes FALSE, even if S is TRUE too.
- **Q1**, a BOOL: the state the latch holds.

The **SR** block has the same job with the opposite priority: its inputs are **S1** and **R**, and when both are TRUE, S1 wins. The digit 1 marks the input that wins.

The **TOF** block is an off-delay timer. Its output **Q** follows its input **IN** when IN comes ON, and stays ON for the time **PT** after IN goes OFF. The **TON** block, the on-delay timer, does the opposite: its **Q** comes ON only when IN has been ON for the time PT, and goes OFF at once when IN goes OFF, which starts its count again. The **TP** block gives a pulse: when IN rises, its **Q** stays ON for exactly the time PT, however long IN stays ON.

## Worked example

The rinse arch of a car wash sprays a car with clean water once the car has stopped under it. A sensor, `CarHere`, is TRUE while a car stands under the arch, and the output `Spray` opens the water valve. A car that only rolls through must not be sprayed, and a car that stays longer must still get one rinse of a fixed length. The program declares a TON block `Settle` and a TP block `Rinse`.

In rung 1 the contact of `CarHere` feeds `IN` of `Settle`, whose `PT` is `T#300ms`. In rung 2 a contact reads the output `Settle.Q` and feeds `IN` of `Rinse`, whose `PT` is `T#800ms`, and the output `Q` of `Rinse` is bound to `Spray`. The output of the first block is the input of the second.

```ld-figure
src: reading/rinse-arch.ld.json
caption: CarHere feeds the TON block Settle; Settle.Q feeds the TP block Rinse, whose Q drives Spray
```

Try it in the lab: hold `CarHere` for a moment, then hold it for a second or more, and watch `Spray`.

```ld-try
src: reading/rinse-arch.ld.json
inputs:
  - { name: CarHere, kind: push }
outputs: [Spray]
timing: [CarHere, Spray]
caption: A short signal does nothing; a car that stays gets one rinse of fixed length
```

ZPLC ran this program against a scenario with three cars. The first stood under the arch from {{t:100}} to {{t:1500}} ms. `Spray` was OFF at {{t:350}} ms, ON at {{t:450}} ms and OFF again at {{t:1250}} ms, while the car was still there: `Settle` waited for the car to stand still, and `Rinse` gave one pulse of its own length. The second car passed from {{t:2000}} to {{t:2200}} ms, too short for `Settle`, and `Spray` stayed OFF. The third stood from {{t:3000}} to {{t:4500}} ms, and `Spray` was ON at {{t:3350}} ms and OFF at {{t:4150}} ms.

```timing
span: 5000
signals:
  - { name: CarHere, edges: [100, 1500, 2000, 2200, 3000, 4500] }
  - { name: Spray, edges: [400, 1200, 3300, 4100] }
marks:
  - { from: 100, to: 400, label: 'Settle' }
  - { from: 400, to: 1200, label: 'Rinse' }
caption: Settle waits for the car to stand still, and its output starts one rinse of fixed length
```

## Which input wins

A latch decides what happens when its two inputs are TRUE together. ZPLC ran a tank alarm twice: the contact of a level switch, `HighLevel`, feeds the set input of a latch `Alarm`, the button `Ack` is wired to its reset input, and its output is bound to a horn, `Horn`. The first run used an RS block, the second an SR block.

| What came in                   | Horn with RS | Horn with SR |
| ------------------------------ | ------------ | ------------ |
| Nothing yet                    | OFF          | OFF          |
| HighLevel for a moment         | ON           | ON           |
| Ack pressed                    | OFF          | OFF          |
| HighLevel and Ack TRUE at once | OFF          | ON           |

The level switch was TRUE at {{t:100}} ms, `Ack` was pressed at {{t:1000}} ms and both were TRUE together at {{t:2000}} ms. With SR, `Horn` was ON at {{t:2050}} ms and still ON at {{t:3000}} ms. When a reset must always win, choose the block whose reset wins, RS. When a set must always win, choose SR.

What else the runs showed:

- A block in a rung is called on every scan, whether or not power reaches the rung, so in the tank alarm `Ack` reset the latch even while the contact before the block was open.
- A TOF whose input comes back ON before its time is over keeps its output ON without a gap, and its time starts again from zero at the next fall of IN.

## Common mistakes

- Choosing SR where a stop must win. With both buttons pressed together, the machine starts or keeps running.
- Driving the output from the latch with a coil and expecting the run-on of a timer. The coil goes OFF in the same scan as the latch.
- Feeding a timer from the wrong signal. A timer counts how long its own input has been ON, so it measures only what reaches IN.
- Binding the output of a block to nothing, or to the wrong variable. The block runs, but nothing in the machine changes.
- Using one instance in two rungs. Each call changes the same memory, so the second rung undoes what the first one did.

## Check yourself

```quiz
question: An RS block has S and R1 TRUE in the same scan. What is Q1?
options:
  - { text: 'FALSE', correct: true, feedback: 'Yes. R1 is the input that wins in an RS block. In the run of the tank alarm, HighLevel and Ack TRUE together left Horn OFF.' }
  - { text: 'TRUE', feedback: 'That is the SR block, where S1 wins. In the run with SR, the horn came ON.' }
  - { text: 'It keeps the value it had', feedback: 'Both inputs are TRUE, so one of them decides. In an RS block it is R1.' }
```

```quiz
question: A TOF has PT T#1s. Its input goes OFF and comes back ON half a second later. What does Q do?
options:
  - { text: 'It stays ON without a gap', correct: true, feedback: 'Right. Q falls only when IN has been OFF for the whole time PT.' }
  - { text: 'It goes OFF for half a second', feedback: 'Q of a TOF stays ON while the time is running.' }
  - { text: 'It goes OFF at once and comes back after one second', feedback: 'That is closer to a TON. A TOF delays the fall of Q, not its rise.' }
```

```quiz
question: Where does the power of a rung enter a block?
options:
  - { text: 'Its first input, which the editor marks as connected', correct: true, feedback: 'Yes. In the rinse arch, the contact of CarHere feeds IN of Settle, and every other input takes a variable or a constant.' }
  - { text: 'Every input of the block', feedback: 'Only one input takes the rung. The other inputs are wired to a variable or a constant.' }
  - { text: 'Its output', feedback: 'The output is what the block gives back. It is bound to a variable.' }
```

## What you will do in the practice

A paint spray booth has a Start button, a Stop button and a door switch. Its program declares three blocks, a latch, a purge timer and a run-on timer, and one internal flag. The starting program has no rung. You will draw the rungs that make the extraction fan run and that let paint reach the gun only when it may, and then press {{ui:learn.check}}. The scenario lasts {{t:5000}} ms: it starts and stops the booth several times, opens the door once and presses both buttons together.
