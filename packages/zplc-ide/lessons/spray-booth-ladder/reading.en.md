## A machine made of blocks

Many machines are a few small jobs that work together: something remembers that the machine was switched on, something waits before a step may begin, and something keeps a motor turning for a while after the machine stops. Each of those jobs is already written as a standard function block. Your program declares one instance of each block it needs, places each instance in a rung, and wires the pins of the block to the signals of the machine.

You have used blocks one at a time: a TON in the lesson on timers, a CTUD for the car park, your own block for two pumps. This page is about the step that comes next: several blocks in one program, where the output of one block feeds the input of another.

## Three standard blocks and their pins

A declaration such as `Hood : RS` creates an instance, a block with a memory of its own. In a rung, the power that reaches the block enters its first input, which the editor marks as connected. The other inputs take a variable or a constant, and each output you need is bound to a variable.

The **RS** block is a latch. It remembers whether it was set or reset last.

- **S**, set, a BOOL. While S is TRUE, the output Q1 becomes TRUE.
- **R1**, reset, a BOOL. While R1 is TRUE, Q1 becomes FALSE, even if S is TRUE too.
- **Q1**, a BOOL: the state the latch holds.

The **SR** block has the same job with the opposite priority: its inputs are **S1** and **R**, and when both are TRUE, S1 wins. The digit 1 marks the input that wins.

The **TOF** block is an off-delay timer. Its output **Q** follows its input **IN** when IN comes ON, and stays ON for the time **PT** after IN goes OFF. The **TON** block, the on-delay timer, does the opposite: its **Q** comes ON only when IN has been ON for the time PT, and goes OFF at once when IN goes OFF, which starts its count again.

## Worked example

A kitchen extractor hood has two buttons, `HoodOn` and `HoodOff`, and one output, `Motor`. The hood must keep running after `HoodOn` is released, and the motor must keep turning for one second after `HoodOff` is pressed, to clear the air in the duct. The program declares an RS block `Hood`, a TOF block `AfterRun` and a flag `HoodRun`.

In rung 1 the contact of `HoodOn` feeds `S` of `Hood`, `R1` is wired to `HoodOff` and the output `Q1` is bound to `HoodRun`. In rung 2 the contact of `HoodRun` feeds `IN` of `AfterRun`, `PT` is `T#1s` and the output `Q` is bound to `Motor`. The flag carries the state of the first block into the rung of the second.

```ld-figure
src: reading/extractor-hood.ld.json
caption: HoodOn sets the RS block Hood and HoodOff resets it; HoodRun feeds the TOF block AfterRun, whose Q drives Motor
```

Try it in the lab: press `HoodOn`, then `HoodOff`, and watch `Motor` stay ON for one second.

```ld-try
src: reading/extractor-hood.ld.json
inputs:
  - { name: HoodOn, kind: push }
  - { name: HoodOff, kind: push }
outputs: [Motor]
timing: [HoodOn, HoodOff, Motor]
caption: HoodOff stops the hood, and the motor turns for one more second
```

ZPLC ran this program against a scenario that pressed `HoodOn` at {{t:100}} ms and `HoodOff` at {{t:1500}} ms, each for {{t:100}} ms. `Motor` came ON at {{t:100}} ms and was still ON at {{t:1450}} ms, long after the button was released: the latch held the hood. It was still ON at {{t:2450}} ms and was OFF at {{t:2550}} ms, one second after the press of `HoodOff`. At {{t:3000}} ms the scenario pressed both buttons together, and `Motor` stayed OFF.

```timing
span: 4000
signals:
  - { name: HoodOn, edges: [100, 200, 3000, 3100] }
  - { name: HoodOff, edges: [1500, 1600, 3000, 3100] }
  - { name: HoodRun, edges: [100, 1500] }
  - { name: Motor, edges: [100, 2500] }
marks:
  - { from: 1500, to: 2500, label: 'AfterRun' }
caption: The latch holds the hood until HoodOff; the TOF keeps the motor turning for one second more
```

## Which input wins

The same program ran a second time with an SR block in place of the RS block, `S1` wired like `S` and `R` like `R1`. Everything was the same until {{t:3000}} ms:

| What came in                       | Motor with RS | Motor with SR |
| ---------------------------------- | ------------- | ------------- |
| Nothing yet                        | OFF           | OFF           |
| HoodOn pressed                     | ON            | ON            |
| HoodOff pressed, one second later  | OFF           | OFF           |
| HoodOn and HoodOff pressed at once | OFF           | ON            |

With SR the press of both buttons switched the hood on, and `Motor` was still ON at {{t:4100}} ms. When a stop must always win, choose the block whose reset wins, RS. When a start must always win, choose SR.

What else the runs showed:

- A block in a rung is called on every scan, whether or not power reaches the rung, so `R1` resets the latch even while the contact before the block is open.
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
  - { text: 'FALSE', correct: true, feedback: 'Yes. R1 is the input that wins in an RS block. In the run of the hood, the press of both buttons left Motor OFF.' }
  - { text: 'TRUE', feedback: 'That is the SR block, where S1 wins. In the run with SR, the hood switched on.' }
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
  - { text: 'Its first input, which the editor marks as connected', correct: true, feedback: 'Yes. In the hood, the contact of HoodOn feeds S, and every other input takes a variable or a constant.' }
  - { text: 'Every input of the block', feedback: 'Only one input takes the rung. The other inputs are wired to a variable or a constant.' }
  - { text: 'Its output', feedback: 'The output is what the block gives back. It is bound to a variable.' }
```

## What you will do in the practice

A paint spray booth has a Start button, a Stop button and a door switch. Its program declares three blocks, a latch, a purge timer and a run-on timer, and one internal flag. The starting program has no rung. You will draw the rungs that make the extraction fan run and that let paint reach the gun only when it may, and then press {{ui:learn.check}}. The scenario lasts {{t:5000}} ms: it starts and stops the booth several times, opens the door once and presses both buttons together.
