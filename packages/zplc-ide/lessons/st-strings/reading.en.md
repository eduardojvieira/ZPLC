## A STRING holds text

A `STRING` holds text. A text written in the program, a literal, goes between single quotes, such as `'FAN-1'`; the MQTT lesson before this one used it for a payload. A variable declares how many characters it can hold: `Tag : STRING[5];` holds up to 5. A `STRING` declared with no size, `Note : STRING;`, holds 80 characters. ZPLC ran a program that stored a text of 88 characters in such a variable, and `LEN` gave 80.

`LEN(S)` gives the number of characters of `S`, as an `INT`. In a run, `LEN('FAN-1')` was 5 and `LEN('')` was 0.

A literal that is longer than the variable it goes into is refused when the program is built. `Tag := 'FAN-12';` with `Tag : STRING[5]` was refused with "String literal of 6 characters does not fit 'Tag' (STRING[5] holds 5)".

## Joining texts

`CONCAT(A, B)` gives `A` followed by `B`: `CONCAT('FAN-', '1')` is `'FAN-1'`. It takes two texts. To join three, put one `CONCAT` inside the other: `CONCAT(CONCAT(A, B), C)` gave `'ABC'` in a run.

## A text that does not fit

A variable keeps only the characters it can hold. When `CONCAT` gives a longer text, the first characters are kept and the rest are cut off. The build says nothing, and the program raises nothing. ZPLC ran `Tag := CONCAT('FAN-', '12');` with `Tag : STRING[5]`: `LEN(Tag)` was 5 and `Tag` held `'FAN-1'`.

## A text through a function block

The pin of a function block can be a `STRING` too. In a run, a block with the output `Name : STRING` gave the program the text `'COMPRESSOR'`, and a block input given that text kept all of it: its `LEN` was 10. A variable `Line : STRING[8]` that took the same text held `'COMPRESS'`, and so did an input `Line : STRING[8]` of a block that was given it: a pin has a size like a variable, and the end of the text is cut off the same way.

## Comparing texts

Two texts are equal with `=` when they have the same characters in the same order, and different with `<>`. The case counts: in a run, `'a' = 'A'` was FALSE and `'FAN-1' <> 'FAN-7'` was TRUE.

Do not order texts with `<`, `>`, `<=` or `>=`: they are not defined on texts, and the build stops with "The operator < is not defined on STRING values: compare their order with STRCMP, which gives -1, 0 or 1, as in STRCMP(a, b) < 0". To order two texts, use `STRCMP(A, B)`, which gave -1 for `'A'` and `'B'`, 1 for `'B'` and `'A'`, and 0 for two equal texts.

## A number is not a text

ZPLC has no function that turns a number into a text. `Tag := N;` with `N : INT` is refused with "Cannot assign N to 'Tag' of type STRING[5]: it is not a string", and `INT_TO_STRING(42)` with "There is no function 'INT_TO_STRING'", followed by the nearest names that do exist.

`CONCAT` does not turn a number into text either. With `N : INT`, `CONCAT('FAN-', N)` is refused with "CONCAT argument 2 ('N') is an INT, not a STRING (parameter S2)". `CONCAT('A', 'B', 'C')` is refused too: `CONCAT` takes two texts, and three are joined with two calls, `CONCAT(CONCAT('A', 'B'), 'C')`. Give `CONCAT` two texts and nothing else.

One way to get the text of a digit is to look it up in the ten digits written out as a text. `MID(S, POS, N)` gives `N` characters of `S` from the position `POS`, and the first character is at position 1. In ZPLC the position comes before the number of characters, the reverse of IEC 61131-3. `MID('HELLO', 2, 3)` is `'ELL'`. So `MID('0123456789', D + 1, 1)` is the character of the digit `D`: for 7 it is the one at position 8, `'7'`. It gives one character, for one digit from 0 to 9.

## Worked example

A cooling plant has fans numbered from 1 to 9, and a label for each of them. A switch, `Second`, chooses between fan 1 and fan 7. The label is `FAN-` followed by the digit, and it must be 5 characters long. `Label` holds up to 6.

```st
PROGRAM FanTag
VAR_INPUT Second AT %I0.0 : BOOL; END_VAR
VAR_OUTPUT IsFan1 AT %QX0.0 : BOOL; IsFan7 AT %QX0.1 : BOOL; Len5 AT %QX0.2 : BOOL; END_VAR
VAR Unit : INT; Label : STRING[6]; END_VAR
IF Second THEN
    Unit := 7;
ELSE
    Unit := 1;
END_IF;
Label := CONCAT('FAN-', MID('0123456789', Unit + 1, 1));
IsFan1 := Label = 'FAN-1';
IsFan7 := Label = 'FAN-7';
Len5 := LEN(Label) = 5;
END_PROGRAM
```

ZPLC ran this program against a scenario: `Second` was OFF at the start, ON from {{t:200}} ms to {{t:400}} ms, and OFF again after that. `IsFan1` was ON at the start, because `Label` held `'FAN-1'`. When `Second` came ON, `IsFan1` went OFF and `IsFan7` came ON on the same scan. When `Second` went OFF, they swapped back. `Len5` stayed ON for the whole run, because both labels have 5 characters.

```timing
span: 600
signals:
  - { name: Second, edges: [200, 400] }
  - { name: IsFan7, edges: [200, 400] }
caption: The label follows the switch, and is built again on every scan
```

The label is built again on every scan, because the statement runs on every scan. That is why the text changed at {{t:200}} ms with no other statement.

## Common mistakes

- Expecting an error when a text does not fit. There is none: the end of the text is cut off, and the program goes on.
- Giving a number to `CONCAT`. It does not add the digits of the number: the build stops.
- Giving `CONCAT` three texts. The build stops: join them with two calls, `CONCAT(CONCAT(A, B), C)`.
- Ordering texts with `<`, `>`, `<=` or `>=`. Use `STRCMP`, and use `=` and `<>` to ask whether two texts are the same.
- Forgetting that positions start at 1. A lookup one place early gives the digit before, with no error. `MID('0123456789', 0, 1)` gave `'0'`, the same as position 1.
- Looking up a position past the end of the text. `MID('0123456789', 11, 1)` gave an empty text, with `LEN` 0, and no error.

## Check yourself

```quiz
question: "A variable is declared Tag : STRING[5] and the program runs Tag := CONCAT('FAN-', '12');. What does Tag hold?"
options:
  - { text: "'FAN-1'", correct: true, feedback: "Yes. The variable keeps its first 5 characters and the rest is cut off. In the run, LEN(Tag) was 5." }
  - { text: "'FAN-12', because ZPLC makes the variable longer", feedback: "A variable keeps its declared size. The run showed LEN(Tag) = 5." }
  - { text: "Nothing: ZPLC refuses to build the program", feedback: "It builds. A literal longer than the variable is refused, but here the long text is made when the program runs." }
```

```quiz
question: "N is an INT that holds 7. Does Tag := CONCAT('FAN-', N); put FAN-7 in Tag?"
options:
  - { text: "No. CONCAT joins two texts, and N is a number", correct: true, feedback: "Right. CONCAT does not turn a number into its digits: the build stops, because N is not a text." }
  - { text: "Yes. CONCAT converts the number to its digits", feedback: "CONCAT does not convert a number. ZPLC has no function for that." }
  - { text: "Yes, because 7 is one digit", feedback: "The number of digits makes no difference: the digit has to be a text, such as the character that MID takes from '0123456789'." }
```

```quiz
question: "How do you ask whether two texts are the same?"
options:
  - { text: "With = (or <> for different). The case counts.", correct: true, feedback: "Yes. In the run, 'a' = 'A' was FALSE." }
  - { text: "With < and >, which also tell which one comes first", feedback: "They are not defined on texts: the build stops on them. STRCMP orders texts." }
  - { text: "With LEN: two texts are the same when their lengths are the same", feedback: "'FAN-1' and 'FAN-7' have the same length and are different texts." }
```

## What you will do in the practice

A panel line holds 8 characters. Six switches choose six alarms, and one more, `Standby`, the same alarm of a second machine. Two function blocks come with the project: a bench, which gives the name and the number of the machine of the alarm, and a panel check, whose output says whether the line is right. Both are in `src/Bench.st`, the test bench of the lesson, which you do not edit. The starting program declares the line, the two lamps `Fits` and `LineOk` and one instance of each block, and has no statement. You will write the program: the calls of the two blocks, the text of each alarm in the line, `Fits`, which says whether the whole text fits in it, and `LineOk`, which shows the output of the panel check. Then press {{ui:learn.check}}. The scenario reads only the two lamps, `Fits` and `LineOk`: the panel check of the bench compares the line with the text of the alarm. The alarm changes nine times in {{t:1000}} ms.
