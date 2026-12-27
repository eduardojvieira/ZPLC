---
description: Build rungs in the ZPLC Ladder editor, use the function boxes with EN and ENO, and avoid the common mistakes.
tags: [languages, ladder, ld]
---

# Write a Ladder Diagram

This guide shows how to build a Ladder Diagram program in the ZPLC editor: how a rung is put together, which elements the palette offers, how the function boxes with EN and ENO behave, and which mistakes the build refuses. The full list of elements, with the proof behind each one, is the generated [Ladder Diagram reference](../reference/language-ld.md).

A Ladder file is a model of rungs, not text. The build checks it and translates it to Structured Text, which is read-only output; the compiler then handles it like any other program ([Compiler workflow](../ide/compiler.md)).

## Build a rung

1. Open a Ladder file of the project, or create one with **New file**. A new project can also start with a Ladder program.
2. Declare the variables the rung uses in the table above the diagram, with their type and, for a physical input or output, their address (`%IX0.0`, `%QX0.0`; see the [address table](../reference/language-ld.md#io-addressing)). [Declare the variables](#declare-the-variables) says how; you can also declare each one when a contact or a coil asks for it.
3. Choose **Add rung**. The cursor is a blue frame on a cell of the rung.
4. Put a contact on the left and a coil on the right. Press an item of the toolbox to insert it at the cursor, drag it onto the grid, or use the keys: `C` inserts a contact, `N` an inverted contact and `O` a coil; `Insert` or `I` opens the palette as a search list.
5. Press `F2` on an element to bind a declared variable, or a new one that the list declares. A contact or coil dropped from the toolbox shows `???` until it is bound.
6. To give the power a second way around a contact, select the contact and press **Add parallel branch** on the rung, the `B` key or **Branch** in the toolbox. The new path is joined at both sides of the contact and the cursor waits on it for the next element. `Alt+Right` widens the branch over the next column, and `Shift+B` removes it with what is on its path. Use **Move rung up**, **Move rung down** and **Delete rung** to arrange the rungs.
7. Build the project (`Ctrl+B`) and read the Problems tab. A problem names the rung and cell it is about, and activating it selects that element.

Every action also works from the keyboard; the [keyboard reference](../reference/visual-editor-keyboard.md) lists the keys.

## Declare the variables

The variables of the program are in a pane above the diagram. The **Variables** button opens and closes it, and so does the key `D`; in a program that declares nothing it is open.

- **Add variable** makes a row with a name to type over. Each cell is applied by Enter or by leaving it, and Escape gives the old value back. Each change is one undo step.
- The **section** is Input, Output or Local. The **type** is one of the elementary types, a function block of the library, or a type that the project declares.
- The **address** follows the section: an Input has a `%I` address, an Output a `%Q` address and a Local a `%M` address. To write a physical output, change the section to Output and then type the address.
- Only a Local has an **initial value**; a function block has neither an address nor an initial value.
- The build judges each change before the program takes it. A name, a type, an address or a value that it would refuse is not taken, and the pane says which one it is and why. An output at the address of an input, or an input at the address of an output, is not taken either. Two variables that write the same output, and an address of another size than the type, are taken, and the pane warns about them.
- A new name follows into the diagram. Members of other blocks, text in quotes and comments that hold the same word stay as they are. The plant map, the tests and the watch table name a variable by themselves: change it there too.
- Deleting a variable that the diagram uses says in how many places first. Those places keep the name, and the build refuses them until you declare it again or change them.

You can also declare while you draw. When a contact, a coil or an operand asks for its variable, type a new name and choose **Declare _Start_ as BOOL**: the name is declared as Local, with the type of the place that asks, and it is bound in the same undo step. A declared name that begins with what you typed stays first in the list.

The global variables that the Structured Text files of the project declare are in the same list. A contact or an operand reads any of them; a coil or an output does not write a `VAR_GLOBAL CONSTANT`. The instance of a function block is always a variable of the program.

A `BYTE`, `WORD`, `DWORD` or `LWORD` variable takes an initial value checked against its type: a non-negative decimal integer, a based literal in base 2, 8 or 16 (with optional `_` separators, such as `16#FF`), or a typed literal prefixed with the same type (such as `BYTE#16#FF` or `LWORD#16#FFFF_FFFF`), within the type's range (0 to 255 for `BYTE`, 65535 for `WORD`, 4294967295 for `DWORD`, and 18446744073709551615 for `LWORD`). Negative values, values above the maximum, literals prefixed with another type, unsupported bases and non-integer values are refused at build time.

## The elements of the palette

| Group           | Elements                                                                                                                                                                        |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Contacts        | normally open, normally closed, rising edge, falling edge                                                                                                                       |
| Coils           | normal, negated, set, reset, rising edge, falling edge                                                                                                                          |
| Structure       | the parallel branch                                                                                                                                                             |
| Function blocks | the timers, counters, triggers, bistables, process, Modbus, MQTT and cloud blocks of the library, and the function blocks that the Structured Text files of the project declare |
| Functions       | every function of the compiler (297, the type conversions included) as a box with EN and ENO, described below                                                                   |

The communication blocks `COMM_CONNECT`, `COMM_PUBLISH`, `COMM_SUBSCRIBE` and `COMM_MODBUS` are not offered: a Ladder file cannot declare an instance of them. A function of the project is not placed in a rung; call it from a Function Block Diagram or from Structured Text. Jumps and labels are not supported, and the build refuses them with a message.

## How power flows

Read a rung from the left rail to the right. Contacts in series are an AND, contacts on parallel branches are an OR, and a coil takes the power that reaches its own position. Whatever you place after a function block with a `Q` output (a timer, a counter, an edge trigger, `SR` and `RS`) follows that output. A block with no such output, such as one that your project declares, passes on the power that reaches it.

## Function block pins and power

A function block placed on a rung receives the rung's power through its default input (`IN` on `TON`, `TOF` and `TP`; `CLK` on `R_TRIG` and `F_TRIG`; `CU` on `CTU` and `CTUD`; `CD` on `CTD`; `S1` on `SR`; `S` on `RS`; `EN` on communication blocks) whenever that input is not set and no other input takes the power of the rung.

In the **Element properties** panel, every input and output pin of the selected function block is editable (including project function blocks). What you type is in the diagram at once, so saving, building and running use it, and **Undo** takes it back:

- For any input pin, leave it empty (the default power input takes the rung's power), choose **Rung power** on a `BOOL` input to drive it from the rung (the file stores it as `CONNECTED`), or enter a literal or declared variable. Clearing a field removes it. A timer whose `PT` is left empty runs with `T#0s`, so set the preset before you run it.
- For any output pin, enter a declared variable to store that output (`Q`, `ET`, `QU`, `QD`, `CV`, and so on).
- A contact can read any `BOOL` output of a function block instance (such as `T1.Q`, `C1.QU`, `C1.QD`, or a `BOOL` output of a project block).

The rung below has one contact, a comparison box, an addition box and a coil. The build translates it to the Structured Text under it, which this page completes with declarations so that CI can run it with `Start` on and `Level` at 110:

```st runnable expect="Lamp=TRUE Sum=113" scans=1 scan_ms=10
PROGRAM Rungs
VAR
    Start : BOOL := TRUE;
    Level : INT := 110;
    Lamp : BOOL;
    Sum : INT;
    _rung1_result : BOOL;
    _rung1_result_2 : BOOL;
END_VAR
_rung1_result := Level > 100;
_rung1_result_2 := Start AND _rung1_result;
IF _rung1_result_2 THEN Sum := Level + 3; END_IF;
Lamp := _rung1_result_2;
END_PROGRAM
```

## Function boxes with EN and ENO

A function box sits in the rung like a contact. Its left wire is EN, the power that reaches it, and its right wire is ENO, the power that leaves it. Pick the box from the **Functions** group of the palette; the number of operands follows the function you choose, and the Function field of the element changes it afterwards.

- **Comparison** (`GT`, `GE`, `EQ`, `NE`, `LE`, `LT`) is a condition in series. Power passes through it when the power that reaches it is on and the comparison holds. It has no output.
- **Math** (`ADD`, `SUB`, `MUL`, `DIV`, `MOD`), **move** (`MOVE`) and **select** (`LIMIT`, `MIN`, `MAX`) run while EN is on. They write the result to their output variable and pass the power on. While EN is off they do not run, their output keeps its value and ENO is off.
- Each operand is a declared variable or a literal you type. The output is a declared variable that is not an input.
- The box detects no error, so ENO never reports one. An integer result that does not fit its type wraps around.
- `DIV` and `MOD` by zero fault the VM: the scan ends in a fault, the output is not written and the `%Q` output image is cleared, so a mapped output reads 0. The same holds for `REAL` with `0.0` or `-0.0`. Guard the divisor with a comparison box in series.

- To convert a `REAL`, place a conversion box such as `REAL_TO_INT`; the conversions are boxes like any other function.
- `MUX` takes at most eight inputs, and **Add input** is disabled at the limit. `SEL` and `MUX` do not select strings: with `STRING` the build refuses them and says to use an `IF` in Structured Text.
- A `STRING` literal operand writes a quote inside the string as `''`, and it cannot hold a line break.
- A 64-bit typed literal such as `LWORD#16#FF`, `ULINT#1` or `LINT#1` is accepted as the `IN` of `SHL`, `SHR`, `ROL` and `ROR`.

The operand pins of the first fifteen boxes are `IN1` and `IN2` for the comparisons, math, `MIN` and `MAX`, `IN` for `MOVE`, and `MN`, `IN` and `MX` for `LIMIT`.

## Who may write a variable

| Writers of one variable                            | Result                                                                                                    |
| -------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| Several function boxes                             | Allowed. Each writes while its EN is on, and the last in scan order wins.                                 |
| One coil                                           | Allowed.                                                                                                  |
| A set coil in one rung and a reset coil in another | Allowed.                                                                                                  |
| Two normal coils, or any other pair of coils       | Refused: `Multiple writers target ...`. So are a set and a reset coil in the same rung, and a third coil. |
| A coil and a function box                          | Refused, and the message names both positions.                                                            |

## Common mistakes

| Mistake                                          | What happens                                                                                                                                                                            | What to do                                                                           |
| ------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| Two coils drive the same output                  | The build refuses it with `Multiple writers target ...`.                                                                                                                                | Combine the conditions in one rung, or use a set coil and a reset coil in two rungs. |
| A box and a coil write one variable              | The build refuses it and names both elements.                                                                                                                                           | Give the box its own output variable and read it with a contact.                     |
| `DIV` or `MOD` with a divisor that can be zero   | The VM faults and the outputs clear.                                                                                                                                                    | Put `NE` with the divisor and 0 in series before the box.                            |
| A box with an empty operand or output            | The build reports the box by rung and cell.                                                                                                                                             | Press `F2` on the box and bind every slot.                                           |
| A contact or coil still shows `???`              | It is not bound to a variable.                                                                                                                                                          | Press `F2` and choose a declared symbol.                                             |
| An old file has an element on a row with no wire | A notice over the rung names the cell, and the build refuses it. ZPLC 2.0.1 may have ignored a contact there, also when a coil or a block followed it. A coil or a block there did run. | Check what the rung has to do. Then move the element onto a wire, or delete it.      |
| A path of a branch is a bare wire                | The contacts of the other paths have no effect, and a notice over the rung says so.                                                                                                     | Put an element on that wire, or remove the branch.                                   |
| A jump or a label                                | The build refuses it with a message.                                                                                                                                                    | Use a branch, or move the logic to a Structured Text program.                        |

## Watch it run

While a program runs or is paused in the simulation, the green, heavier wire is continuous from the left rail to the first element that does not pass the power, and neutral from there on; each path of a branch shows its own power. A block with a `Q` output gives that output to the wire on its right, so after a `TOF` or a counter the wire can be live with no power on the left of the block. The values are read after the scan, so a contact is drawn with the last value of its variable. After Stop every wire is neutral, and so are the wires of a rung that you edit while the program runs, until you build and run again. A box shows the value of each variable operand, of its output, and of EN and ENO. A value that was not read is shown as unavailable, never as FALSE. See [Text and visual editors](../ide/editors.md#online-values-from-the-debug-map) for what each editor shows, and [Run and watch a program](../ide/run-and-watch.md#pause-resume-step-and-stop) for pausing and stepping.

Evidence level: host. `packages/zplc-ide/src/transpiler/ldFunctions.test.ts` checks the statements of every box, the writer rules and the refusals, and the conformance cases of the reference run the boxes on the native runtime. No board was used.
