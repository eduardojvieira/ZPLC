## A structure groups the signals of one machine

A filling machine has several values that belong together: the level it fills to, and whether it caps the bottle. Kept as separate variables, they travel separately. A `STRUCT` is a type that groups them under one name. A type is declared once, and then any number of variables can have it:

```st
TYPE Product : STRUCT Level : INT; Cap : BOOL; END_STRUCT END_TYPE

VAR
    Small : Product := (Level := 40, Cap := TRUE);
    Active : Product;
END_VAR
```

A variable of the type holds one value for each member. The members are read and written with a dot: `Active.Level := 70;` writes one member, and `Small.Cap` reads one. `Small` was declared with initial values in brackets; ZPLC ran a program that copied `Small` into `Active`, and `Active.Level = 40` was TRUE afterwards.

## Assigning a whole structure

A whole structure can stand on both sides of `:=`. `Active := Small;` copies every member of `Small` into `Active`, as they are when the statement runs. The copy is a separate value: when `Small.Level` changes later, `Active.Level` stays where it was. In the program below, ZPLC kept `Active.Level` at 90 while `Large.Level` was 10.

Both sides must have the same type. `B := A;` with `A` of type `Reading` and `B` of another STRUCT type with the same members was refused with "Cannot assign Reading to 'B' of type Other". A structure cannot be compared or used as a number: `X := A = B;` with `A` and `B` of the same STRUCT type was refused with "'A' is Reading: use one of its members or elements, or assign the whole value to a variable of the same type". Compare the members one by one.

## Giving a structure to a function block

A function block can declare an input of a structure type and receive the whole structure in one call: `Gauge(Spec := Active);`. The block reads `Spec.Level` as it would read any variable. The input is a copy. ZPLC ran a block that wrote 0 into a member of its input; the structure of the program kept its value. A function behaved the same.

A block that must change the structure of its caller declares the parameter in `VAR_IN_OUT` instead: in a probe, a block with `VAR_IN_OUT Sig : Reading;` wrote 77 into `Sig.Amps` and the caller's member held 77. A block can also give a structure back through `VAR_OUTPUT`: a block with `VAR_OUTPUT Out : Reading;` that wrote 12 into `Out.Amps` was read by the program as `Block.Out.Amps = 12`. A member of the wrong type is refused: `Gauge(Spec := Active.Level);` was refused with "Cannot assign INT to 'Gauge.Spec' of type Product".

## Worked example

A filling machine has two products. A panel with two switches chooses which product the machine runs, and a third switch retunes the large one. `Small` and `Large` hold the settings of each product, `Active` holds the settings the machine is using, and the output `Over` of the block `Check` is ON while a level is above 80:

```st
TYPE Product : STRUCT Level : INT; Cap : BOOL; END_STRUCT END_TYPE

FUNCTION_BLOCK Check
VAR_INPUT Spec : Product; END_VAR
VAR_OUTPUT Over : BOOL; END_VAR
Over := Spec.Level > 80;
END_FUNCTION_BLOCK

PROGRAM Filler
VAR_INPUT PickSmall AT %I0.0 : BOOL; PickLarge AT %I0.1 : BOOL; Retune AT %I0.2 : BOOL; END_VAR
VAR_OUTPUT Level40 AT %QX0.0 : BOOL; Level90 AT %QX0.1 : BOOL; Capped AT %QX0.2 : BOOL; OverFull AT %QX0.3 : BOOL; LargeIs10 AT %QX0.4 : BOOL; END_VAR
VAR
    Small : Product := (Level := 40, Cap := TRUE);
    Large : Product := (Level := 90, Cap := FALSE);
    Active : Product;
    Gauge : Check;
END_VAR
IF PickSmall THEN
    Active := Small;
ELSIF PickLarge THEN
    Active := Large;
END_IF;
IF Retune THEN
    Large.Level := 10;
END_IF;
Gauge(Spec := Active);
Level40 := Active.Level = 40;
Level90 := Active.Level = 90;
Capped := Active.Cap;
OverFull := Gauge.Over;
LargeIs10 := Large.Level = 10;
END_PROGRAM
```

ZPLC ran this program. With `PickSmall`, from {{t:100}} ms to {{t:200}} ms, `Active` received the settings of `Small`: `Level40` and `Capped` came ON. With `PickLarge` at {{t:200}} ms `Active` received the settings of `Large`: `Level40` and `Capped` went OFF, `Level90` came ON, and `OverFull` came ON, because the block was given a level of 90. At {{t:300}} ms no pick was ON and `Retune` wrote 10 into `Large.Level`: `LargeIs10` came ON, and `Level90` and `OverFull` stayed ON, because `Active` held its own copy of the 90. At {{t:400}} ms `PickLarge` came ON again and copied `Large` once more: `Level90` and `OverFull` went OFF.

```timing
span: 500
signals:
  - { name: PickSmall, edges: [100, 200] }
  - { name: PickLarge, edges: [200, 300, 400] }
  - { name: Retune, edges: [300, 400] }
  - { name: Level40, edges: [100, 200] }
  - { name: Level90, edges: [200, 400] }
  - { name: OverFull, edges: [200, 400] }
  - { name: LargeIs10, edges: [300] }
caption: Active keeps the copy it took, while Large is retuned
```

The statement `Active := Large;` stands inside an `IF` and runs on every scan in which `PickLarge` is ON. Each time it copies the members that `Large` holds at that moment.

## Common mistakes

- Expecting a copy to follow its source. The copy holds the values the source had when the assignment ran, and it changes only when a statement writes to it.
- Assigning between two structure types, even with the same members. ZPLC refuses it with "Cannot assign Reading to 'B' of type Other".
- Comparing two structures with `=`. Compare the members one by one.
- Reading a member the type does not have. `A.Current := 3;` was refused with "Unknown member 'Current' on struct 'Reading'".
- Expecting a block to change the structure it received through `VAR_INPUT`. The block changes its own copy, and the caller keeps its value.
- Giving a member where the block expects a whole structure. ZPLC refuses it with "Cannot assign INT to 'Gauge.Spec' of type Product".

## Check yourself

```quiz
question: 'A and B are variables of the same STRUCT type. A program runs B := A; and then A.X := 99;. What does B.X hold?'
options:
  - { text: 'The value A.X had when B := A; ran', correct: true, feedback: 'Yes. The assignment copied every member. In the run, Active kept the 90 of Large while Large.Level was 10.' }
  - { text: '99', feedback: 'That would need B to be the same memory as A. A whole-structure assignment copies; it does not link the two.' }
  - { text: '0', feedback: 'The copy holds the values A had when the statement ran, not the initial value of the type.' }
```

```quiz
question: 'A function block declares VAR_INPUT Sig : Reading; END_VAR and writes 0 into Sig.Amps. What does the program that called it see in its own structure?'
options:
  - { text: 'The value it had before the call', correct: true, feedback: 'Yes. The input is a copy. In the run, the caller kept its value.' }
  - { text: '0', feedback: 'That is what a VAR_IN_OUT parameter would show. An input holds a copy, and the block wrote into the copy.' }
  - { text: 'Nothing: ZPLC refuses to build it', feedback: 'It builds. The block writes its own copy.' }
```

```quiz
question: 'Which line copies the structure Large into the structure Active, when both have the type Product?'
options:
  - { text: 'Active := Large;', correct: true, feedback: 'Yes. Every member of Large goes into Active.' }
  - { text: 'Active.Level := Large;', feedback: 'Level holds one INT and Large is a whole structure. ZPLC refuses the line.' }
  - { text: 'Large := Active;', feedback: 'It builds, but it copies the other way: Large would receive the members of Active.' }
```

## What you will do in the practice

A motor has a guard block that trips on too much current, and a structure that holds its readings. The starting program shows no trip and keeps no record. You will make the lamp `Tripped` follow the motor, and keep a record of the reading the motor had when it tripped, then press {{ui:learn.check}}. The scenario goes through three trips in {{t:1100}} ms.
