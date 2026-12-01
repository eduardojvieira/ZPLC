## Many yes-or-no states in one number

A `BOOL` holds one yes-or-no state. A panel with eight lamps has eight of them, and a controller that reports to a supervisor system often sends them as one number: a **status word**.

A `WORD` has 16 bits, and each bit is 0 or 1. **Bit 0 is the one on the right** and bit 15 is the one on the left. Eight lamps can use bits 0 to 7 and leave the other eight at 0.

Structured Text writes a `WORD` in base 16: `16#00A5`. Each digit after `16#` stands for four bits:

| Digit | Bits | Digit | Bits |
| ----- | ---- | ----- | ---- |
| 0     | 0000 | 8     | 1000 |
| 1     | 0001 | 9     | 1001 |
| 2     | 0010 | A     | 1010 |
| 3     | 0011 | B     | 1011 |
| 4     | 0100 | C     | 1100 |
| 5     | 0101 | D     | 1101 |
| 6     | 0110 | E     | 1110 |
| 7     | 0111 | F     | 1111 |

So `16#00A5` is `0000 0000 1010 0101`. Reading from the right, bits 0, 2, 5 and 7 are 1 and every other bit is 0. ZPLC showed the word bit by bit and gave exactly this. A `WORD` goes from `16#0000` to `16#FFFF`: the constant `16#12345` is refused with "The constant 74565 does not fit WORD (0 to 65535)".

## AND, OR, XOR and NOT work bit by bit

On two `WORD` values, `AND`, `OR` and `XOR` take the bit of the same position from each word and give one bit. `AND` gives 1 only where both bits are 1. `OR` gives 1 where at least one is 1. `XOR` gives 1 where the two bits differ. `NOT` has one word and turns each of its 16 bits over. ZPLC ran these with `W` holding `16#00A5`:

| Line            | Result    |
| --------------- | --------- |
| `W AND 16#000F` | `16#0005` |
| `W OR 16#0002`  | `16#00A7` |
| `W XOR 16#00FF` | `16#005A` |
| `NOT W`         | `16#FF5A` |

## A mask picks one bit

A **mask** is a `WORD` with a 1 in each bit that you care about and a 0 everywhere else. The mask of one bit has a single 1: `16#0001` is bit 0, `16#0002` is bit 1, `16#0004` is bit 2, `16#0008` is bit 3, `16#0010` is bit 4, `16#0020` is bit 5 and `16#0080` is bit 7.

With one mask you can do four jobs on one bit and leave the other 15 bits alone. ZPLC ran each of them on two words that differ only in bit 5: `16#0085` has bit 5 at 0 and `16#00A5` has it at 1.

| Job          | Line                | On `16#0085` | On `16#00A5` |
| ------------ | ------------------- | ------------ | ------------ |
| Read the bit | `W AND 16#0020`     | `16#0000`    | `16#0020`    |
| Set it       | `W OR 16#0020`      | `16#00A5`    | `16#00A5`    |
| Clear it     | `W AND NOT 16#0020` | `16#0085`    | `16#0085`    |
| Flip it      | `W XOR 16#0020`     | `16#00A5`    | `16#0085`    |

To test a bit, compare the result of the `AND` with 0. `(W AND 16#0020) <> 0` was FALSE for `16#0085` and TRUE for `16#00A5`. The brackets are needed, and so is the comparison: `IF W AND 16#0020 THEN` and `IF W AND 16#0020 <> 0 THEN` are both refused with "Type mismatch: a condition is a BOOL and this is a WORD; compare it, for example x <> 0".

To write a bit, do not assign a mask to the word. `W := 16#0020;` is a new word: with `W` at `16#0085` it gave `16#0020`, and every other bit was lost. `W := W OR 16#0020;` gave `16#00A5`.

## SHL, SHR, ROL and ROR move the bits

`SHL(W, N)` moves every bit `N` places to the left, toward bit 15, and fills the places on the right with 0. `SHR(W, N)` moves them to the right and fills the places on the left with 0. A bit that moves out of the 16 is lost. ZPLC ran these:

| Line               | Result    |
| ------------------ | --------- |
| `SHL(16#00A5, 4)`  | `16#0A50` |
| `SHR(16#00A5, 4)`  | `16#000A` |
| `SHL(16#F00F, 4)`  | `16#00F0` |
| `SHR(16#F00F, 4)`  | `16#0F00` |
| `SHR(16#8001, 1)`  | `16#4000` |
| `SHL(16#8001, 16)` | `16#0000` |

In the third row the `F` of the left end left the word and four 0 bits came in on the right. In the fifth row the top bit was filled with 0, not with a copy of the bit that left, and the 1 of bit 0 was lost. A shift never brings a lost bit back.

`ROL(W, N)` and `ROR(W, N)` rotate: the bits that leave one end come in at the other end, so no bit is lost. `ROL` moves the bits to the left and `ROR` to the right. They take the same types as the shifts, `BYTE`, `WORD` and `DWORD`, and the width of the type decides where the bits wrap. ZPLC ran these:

| Line                   | Result        |
| ---------------------- | ------------- |
| `ROL(WORD#16#8001, 1)` | `16#0003`     |
| `ROR(WORD#16#8001, 1)` | `16#C000`     |
| `ROL(WORD#16#F00F, 4)` | `16#00FF`     |
| `ROL(BYTE#16#81, 1)`   | `16#03`       |
| `ROR(DWORD#16#1, 1)`   | `16#80000000` |

In the first row the top bit came back in at bit 0, where `SHL(WORD#16#8001, 1)` gave `16#0002` and lost it. A rotation by the whole width, `ROL(WORD#16#12AB, 16)`, gave the same word back, and `ROL` after `ROR` by the same number of places gave back the word it started with.

Shifting a 1 gives the mask of any bit: `SHL(WORD#1, 3)` gave `16#0008`.

## BOOL and WORD do not mix

A `BOOL` does not enter a `WORD` operation until it is converted. `BOOL_TO_WORD(TRUE)` gave `16#0001`, `BOOL_TO_WORD(FALSE)` gave `16#0000`, and `SHL(BOOL_TO_WORD(TRUE), 3)` gave `16#0008`. The line `R := W OR TRUE;` is refused: "the operator OR takes two BOOL or two bit strings, not a BOOL with a WORD".

ZPLC reads and writes one bit by its number: `R.1 := TRUE;` on a word at `16#0000` gave `16#0002`. It does not accept the form `R.%X1 := TRUE;`: the compiler stops with "Expected member name after ., got IO_ADDRESS '%X1'". A bit number reaches one bit; a mask can reach several bits in one operation.

## Worked example

A kiln controller reports its state in a status word: bit 0 is the door shut, bit 1 is the fan, bit 2 is the heater and bit 7 is an over-temperature alarm. A bench stands for the controller: `Pick1` gives `16#0003`, `Pick2` gives `16#0007` and `Pick3` gives `16#0085`. Three lamps show bits 1, 2 and 7.

```st
PROGRAM Kiln
VAR_INPUT Pick1 AT %I0.0 : BOOL; Pick2 AT %I0.1 : BOOL; Pick3 AT %I0.2 : BOOL; END_VAR
VAR_OUTPUT FanLamp AT %QX0.0 : BOOL; HeatLamp AT %QX0.1 : BOOL; AlarmLamp AT %QX0.2 : BOOL; END_VAR
VAR Status : WORD; END_VAR
Status := 16#0000;
IF Pick1 THEN Status := 16#0003;
ELSIF Pick2 THEN Status := 16#0007;
ELSIF Pick3 THEN Status := 16#0085;
END_IF;
FanLamp := (Status AND 16#0002) <> 0;
HeatLamp := (Status AND 16#0004) <> 0;
AlarmLamp := (Status AND 16#0080) <> 0;
END_PROGRAM
```

ZPLC ran this program with one switch at a time. With `Pick1`, from {{t:100}} ms to {{t:300}} ms, the status was `16#0003`: only `FanLamp` came ON. With `Pick2`, from {{t:300}} ms to {{t:500}} ms, the status was `16#0007`: `FanLamp` stayed ON and `HeatLamp` came ON. With `Pick3`, from {{t:500}} ms to {{t:700}} ms, the status was `16#0085`: `FanLamp` went OFF, `HeatLamp` stayed ON and `AlarmLamp` came ON. Each lamp changed on the scan in which its switch changed.

```timing
span: 800
signals:
  - { name: Pick1, edges: [100, 300] }
  - { name: Pick2, edges: [300, 500] }
  - { name: Pick3, edges: [500, 700] }
  - { name: FanLamp, edges: [100, 500] }
  - { name: HeatLamp, edges: [300, 700] }
  - { name: AlarmLamp, edges: [500, 700] }
caption: Each lamp follows one bit of the status word
```

A comparison with the whole word shows something else. ZPLC compared the word of `Pick2`, `16#0007`: `Status = 16#0004` was FALSE although the heater bit was 1, while `(Status AND 16#0004) <> 0` was TRUE. The mask looks at one bit and ignores the other fifteen.

## Common mistakes

- Counting the bits from the left. Bit 0 is the one on the right: `16#0001` is bit 0 and `16#0008` is bit 3.
- Clearing a bit with `AND` and the mask. `W AND 16#0008` keeps only bit 3 and clears every other bit: on `16#00AD` it gave `16#0008`. To clear bit 3 you need `AND NOT`.
- Setting a bit with `:=`. The assignment replaces the whole word.
- Using a word as a condition. `IF W AND 16#0008 THEN` is refused; compare the result with 0.
- Putting a `BOOL` into a `WORD` operation without converting it.
- Expecting a shift to bring the bits back. A bit that leaves the word is lost.
- Writing `R.%X1`. ZPLC refuses it.

## Check yourself

```quiz
question: W holds 16#00AD. What does W AND NOT 16#0008 give?
options:
  - { text: '16#00A5', correct: true, feedback: 'Yes. NOT 16#0008 has 0 in bit 3 and 1 in every other bit, so AND clears bit 3 and keeps the rest. In the run it gave 16#00A5.' }
  - { text: '16#0008', feedback: 'That is W AND 16#0008, which keeps only bit 3. In the run it gave 16#0008.' }
  - { text: '16#00AD', feedback: 'That is W OR 16#0008, which leaves bit 3 at 1. In the run it gave 16#00AD.' }
```

```quiz
question: Which condition is TRUE when bit 2 of Status is 1?
options:
  - { text: '(Status AND 16#0004) <> 0', correct: true, feedback: 'Right. The AND keeps bit 2 and clears the others, and the comparison with 0 turns the result into a BOOL. In the kiln, Pick2 made it TRUE.' }
  - { text: 'Status AND 16#0004', feedback: 'It is a WORD, not a BOOL. ZPLC refuses it in an IF with "a condition is a BOOL and this is a WORD".' }
  - { text: 'Status = 16#0004', feedback: 'It is TRUE only when no other bit is 1. ZPLC compared the word of Pick2, 16#0007, and this comparison was FALSE.' }
```

```quiz
question: What does SHL(16#F00F, 4) give?
options:
  - { text: '16#00F0', correct: true, feedback: 'Yes. The F at the left end leaves the word, and four 0 bits come in on the right. In the run it gave 16#00F0.' }
  - { text: '16#F0F0', feedback: 'That would need the bits that leave on the left to come back on the right. SHL does not do that: in the run the F was lost.' }
  - { text: '16#0F00', feedback: 'That is SHR(16#F00F, 4), which moves the bits to the right. In the run SHL gave 16#00F0.' }
```

## What you will do in the practice

A compressor room has four alarm inputs and a Reset button. The starting program declares the inputs, three outputs and a `WORD` called `Register`, and writes nothing. You will write the whole program so that the alarms are kept in the bits of `Register` and the three outputs follow them, then press {{ui:learn.check}}. The scenario lasts {{t:1300}} ms; it presses the alarms and the button, and once two alarms together.
