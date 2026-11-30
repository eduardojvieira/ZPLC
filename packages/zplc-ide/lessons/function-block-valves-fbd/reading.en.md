## Your own block in a diagram

In the first lesson on function blocks you wrote a block in Structured Text and called it by name. A Function Block Diagram uses the same blocks, but it draws the call: the block is a box with its input ports on the left and its output ports on the right, and the wires between boxes carry the values.

A block that the project declares appears in the palette of the diagram editor, in the category **Project**. Its ports come from its declaration: the `VAR_INPUT` section gives the input ports and the `VAR_OUTPUT` section gives the output ports, each with its name and type. To use a block you place it, give it an **instance name**, and wire its ports.

- The instance name is written above the box. Each instance has its own memory, as in text: two boxes of the same block with two instance names are two separate machines.
- An output port can feed several input ports. A button that must act on two instances is wired once to each of them.
- An output of the program is written by an output block, whose input `IN` takes the wire.

Which wire goes to which port is a matter of meaning, not of position. The declaration says what each input does, and a wire to the wrong port gives a program that builds and does the wrong thing.

## Worked example

Two tanks each have a high-level switch and an alarm lamp. A lamp must come ON when its tank is high and stay ON after the level has fallen, until someone presses a single acknowledge button, `Ack`, which must clear a lamp only when its level is no longer high. The project declares the block `AlarmCtl` once:

```st
FUNCTION_BLOCK AlarmCtl
VAR_INPUT Fault : BOOL; Ack : BOOL; END_VAR
VAR_OUTPUT Lamp : BOOL; END_VAR
Lamp := Fault OR (Lamp AND NOT Ack);
END_FUNCTION_BLOCK
```

The diagram holds two instances, `TankA` and `TankB`, three input variables and two output blocks. Its connections are these:

| From                | To               | What it carries                           |
| ------------------- | ---------------- | ----------------------------------------- |
| `LevelA`, OUT       | `TankA`, Fault   | TRUE while tank A is high                 |
| `Ack`, OUT          | `TankA`, Ack     | the acknowledge button                    |
| `TankA`, Lamp       | `LampA`, IN      | the alarm lamp of tank A                  |
| `LevelB`, OUT       | `TankB`, Fault   | TRUE while tank B is high                 |
| `Ack`, OUT          | `TankB`, Ack     | the same acknowledge button               |
| `TankB`, Lamp       | `LampB`, IN      | the alarm lamp of tank B                  |

ZPLC ran this diagram against a scenario. Tank A was high from {{t:10}} ms to {{t:30}} ms: `LampA` came ON at {{t:10}} ms and stayed ON after the level fell. Tank B went high at {{t:40}} ms and `LampB` came ON. `Ack` was pressed at {{t:60}} ms: `LampA` went OFF, but `LampB` stayed ON, because tank B was still high. Tank B fell at {{t:80}} ms and `LampB` stayed ON until `Ack` was pressed again at {{t:90}} ms.

```timing
span: 120
signals:
  - { name: LevelA, edges: [10, 30] }
  - { name: LevelB, edges: [40, 80] }
  - { name: Ack, edges: [60, 70, 90, 100] }
  - { name: LampA, edges: [10, 60] }
  - { name: LampB, edges: [40, 90] }
caption: One button, two instances, two memories
```

## Common mistakes

- Wiring a value to the wrong port. With the wires of `LevelA` and `Ack` swapped on `TankA`, `LampA` did not react to the level at {{t:10}} ms, came ON at {{t:60}} ms when only `Ack` was pressed, and never went OFF.
- Leaving an output block without a wire. ZPLC refuses the diagram and reports `input 'IN' is not wired`, so the program does not run.
- Sharing one box between two tanks because their logic is the same. A box holds one memory, so it could keep the lamp of one tank only. Each tank needs its own instance.

## Check yourself

```quiz
question: In the worked example, tank B is still high when Ack is pressed. What happens to LampB?
options:
  - { text: 'It stays ON', correct: true, feedback: 'Yes. In the run Ack was pressed at 60 ms while tank B was high, and LampB stayed ON. It went OFF only with the press at 90 ms, after the level fell.' }
  - { text: 'It goes OFF, because Ack is wired to both instances', feedback: 'The wiring is the same for both, but the block clears a lamp only while its Fault input is FALSE.' }
  - { text: 'It goes OFF and comes ON again at once', feedback: 'LampB did not change at 60 ms. The Fault input of TankB was TRUE for the whole press.' }
```

```quiz
question: One acknowledge button must act on both tanks. How is it wired?
options:
  - { text: 'One output port of Ack goes to the input Ack of each instance', correct: true, feedback: 'Right. An output port can feed several input ports, and each instance keeps its own memory.' }
  - { text: 'The diagram needs a second variable Ack for the second tank', feedback: 'It does not. In the worked example the same variable feeds TankA and TankB.' }
  - { text: 'The two instances must be merged into one box', feedback: 'One box holds one memory, so it could keep only one lamp.' }
```

## What you will do in the practice

A tank plant has a fill valve and a drain valve. The starting diagram wires one instance of a block named `ValveCtl` to the fill valve, and a second instance, `Drain`, is placed but not wired. You will read the declaration of `ValveCtl` and decide what each of its three inputs must receive for the drain valve, and how the result reaches the output, then press {{ui:learn.check}}. The scenario runs for {{t:120}} ms.
