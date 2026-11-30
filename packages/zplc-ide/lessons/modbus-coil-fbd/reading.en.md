## A Modbus request drawn as a block

A **coil** is one on-off value kept by a Modbus server, numbered like a register is. A PLC reads a coil, or writes one, with a request to the server, and it can only wait for the answer across several scans. You met this handshake with registers: one rising edge of `EN` starts one request, `BUSY` is TRUE while it runs, `DONE` is TRUE when it finished without error, `ERROR` is TRUE when it failed, and `EN` falling clears `DONE` and `ERROR`.

In a Function Block Diagram, `MB_READ_COIL` is a box with input ports on its left and output ports on its right. Its inputs are `EN`, `PROTO` (1 for TCP), `SLAVE_ID`, `ADDR` (the coil number), `COUNT` (1: one coil per request), `HOST` and `PORT`. Its outputs are `BUSY`, `DONE`, `ERROR`, `STATUS` and `VALUE`, the coil read. `MB_WRITE_COIL` has the same ports, and `VALUE` is an input there: the state to write.

Each input port takes one wire. The settings of a request come from **constant blocks**. One constant block can feed several wires, so two blocks that must name the same server and the same coil can share one constant, and the two cannot drift apart.

In the simulation the program talks to a Modbus server that ZPLC starts on this computer. Every request reaches it, whatever address the block names.

## Worked example

A relay module reports in coil 20 whether its relay is energised. The diagram reads that coil when the operator raises `Poll`, shows that the module answered, lights `Idle` when the answer says the relay is off, and lights `Fault` when the request fails.

The diagram has these blocks and wires:

1. A variable block `Poll` is wired to the `EN` input of an `MB_READ_COIL` block named `Relay`.
2. Six constant blocks feed `Relay`: 1 for `PROTO`, 3 for `SLAVE_ID`, 20 for `ADDR`, 1 for `COUNT`, the text `192.168.0.20` for `HOST` and 502 for `PORT`.
3. The `DONE` output of `Relay` goes to the output block `Answered`.
4. A NOT block takes the `VALUE` output of `Relay`. An AND block takes the `DONE` output of `Relay` and the NOT block, and its `OUT` goes to the output block `Idle`.
5. The `ERROR` output of `Relay` goes to the output block `Fault`.

The AND block makes `Idle` wait for the answer: `VALUE` means nothing until `DONE` is TRUE.

ZPLC ran this diagram against the server of the simulation, in which every coil that nobody has written is off. `Poll` rose at 1 s. `BUSY` was TRUE in that scan, and in a later scan `Answered` and `Idle` went ON. They stayed ON while `Poll` stayed TRUE and went OFF in the scan where `Poll` fell, at 3 s. A pulse of `Poll` one scan long at 4 s still got its answer: both were ON for one scan, just after the pulse ended. `Fault` stayed OFF. The server answers in real time, so in other runs the answer came two or three scans after the edge.

```timing
span: 6000
signals:
  - { name: Poll, edges: [1000, 3000, 4000, 4010] }
  - { name: Answered, edges: [1010, 3000, 4010, 4020] }
  - { name: Idle, edges: [1010, 3000, 4010, 4020] }
caption: In this run each coil read answered one scan after the rising edge of Poll, and the answer lasts as long as Poll does
```

## Common mistakes

- Showing `VALUE` without `DONE`. With the NOT block wired straight to `Idle`, `Idle` was ON from the first scan, before any request had been made.
- Feeding the AND block from `Poll` instead of `DONE`. `Idle` then went ON in the scan where `Poll` rose, before `Answered`, with a value that no request had given.
- Asking for more than one coil. With 2 on the `COUNT` input, `Fault` went ON in the scan where `Poll` rose, and `Answered` never did.

## Check yourself

```quiz
question: In the run, Poll was TRUE from 1 s to 3 s. When did Answered go OFF?
options:
  - { text: 'In the scan where Poll fell, at 3 s', correct: true, feedback: 'Yes. DONE is held while EN stays TRUE, and EN falling clears it.' }
  - { text: 'One scan after it went ON, because a request lasts one scan', feedback: 'The request finished, but its result was held for as long as EN stayed TRUE: until 3 s.' }
  - { text: 'Never, because the coil stays off', feedback: 'DONE says that the request finished. It does not depend on the state of the coil.' }
```

```quiz
question: Why do the blocks that must name the same coil share one constant block?
options:
  - { text: 'So that the two blocks cannot name different coils by mistake', correct: true, feedback: 'Yes. One wire from one constant reaches both ADDR inputs, so changing the constant changes both.' }
  - { text: 'Because a constant block can only be used once', feedback: 'An output port can feed as many wires as you need.' }
  - { text: 'Because two ADDR inputs would share a wire', feedback: 'Each input port takes exactly one wire. The constant has one output port and two wires leave it.' }
```

## What you will do in the practice

A test bench writes the state ON into coil 4 when `Send` is ON. The starting diagram already writes it and shows the write in `Written`, and it already has a block that reads coil 4, wired to the same constants. That block never runs. You will make it read the coil as soon as the write has finished, with no button to press. `Echo` must be ON when the coil that comes back is ON, and `Failed` must be ON when either block reports an error. The scenario runs for {{t:20000}} ms and gives `Written` and `Echo` a window to turn ON, not one exact scan. Then press {{ui:learn.check}}.

On Windows the simulator has no Modbus or MQTT blocks, so {{ui:learn.check}} cannot run this lesson there. You can read it and write the diagram. To run it, open the lesson on Linux or macOS.
