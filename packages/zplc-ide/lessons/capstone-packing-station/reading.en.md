## From a description to a program

A real machine does not come as a program. It comes as a few paragraphs: what the machine does, what stops it, what a person can press. That is the **functional description**. Your job is to turn it into a program that you can test, and to say which sentence of the description each statement comes from.

This lesson adds no new instruction. It gives a method for using the ones you already know, in four steps.

1. **List the signals.** Underline everything the description says can be sensed or pressed (the inputs) and everything it says the program switches (the outputs). Write them in a table with their meaning. A signal that the description mentions and the table lacks is a requirement you are about to miss.
2. **Write one sentence for each behaviour.** Give each sentence a cause and an effect, in the words of the description: "Start switches Fan on". Each sentence becomes one statement or a few, and you can point back to it.
3. **List the tests, and write the "must not" ones.** What must happen is the easy half. Write down also what must never happen: a belt that restarts by itself, a lamp that stays on, a fault that clears too soon. A description rarely says these out loud, and a scenario that checks them is what tells a program that only does what is asked from a correct one.
4. **Build one sentence at a time.** Write the statements of one sentence, press {{ui:learn.check}}, read the first failed assertion, and go on to the next. If you change five things at once you cannot say which one fixed a check or broke it.

## Worked example

A spray booth has an extractor fan and a spray gun. This is its description.

- Start switches the fan on, and it stays on after Start is released. Stop switches it off.
- An open door switches the fan off. Closing the door does not switch it on again: the fan needs a new Start, and a Start pressed and released while the door is open does nothing.
- The gun sprays while the trigger is pulled, but only while the fan is on.

Step 1 gives the table of signals.

| Name     | Kind   | Meaning                                |
| -------- | ------ | -------------------------------------- |
| Start    | Input  | TRUE while the start button is pressed |
| Stop     | Input  | TRUE while the stop button is pressed  |
| DoorOpen | Input  | TRUE while the door is open            |
| Trigger  | Input  | TRUE while the trigger is pulled       |
| Fan      | Output | The extractor fan                      |
| Gun      | Output | The valve of the spray gun             |

Step 2 gives three sentences: Start switches the fan on and keeps it on; Stop or an open door switches it off, and the door wins over a Start that arrives with it; the gun follows the trigger while the fan is on. Step 3 gives the tests. What must happen: the fan runs after Start, and the gun sprays while the trigger is pulled and the fan is on. What must not happen: the fan comes back by itself when the door closes, the fan starts with the door open, and the gun sprays while the fan is off.

Step 4 is the program, one sentence at a time. The fan is a memory that Start turns on and that Stop or an open door turns off. It is an RS block, the latch of the set and reset lesson in which the reset wins, so a Start that comes and goes while the door is open does nothing. Its set input reads the rising edge of Start, not its level: a finger that stays on the button while the door opens and closes has not pressed it again.

```st
PROGRAM Booth
VAR_INPUT
  Start AT %I0.0 : BOOL; Stop AT %I0.1 : BOOL; DoorOpen AT %I0.2 : BOOL; Trigger AT %I0.3 : BOOL;
END_VAR
VAR_OUTPUT Fan AT %Q0.0 : BOOL; Gun AT %Q0.1 : BOOL; END_VAR
VAR
  StartPress : R_TRIG;
  Run : RS;
END_VAR
StartPress(CLK := Start);
Run(S := StartPress.Q, R1 := Stop OR DoorOpen);
Fan := Run.Q1;
Gun := Trigger AND Fan;
END_PROGRAM
```

A first draft of the last line, `Gun := Trigger;`, passes the tests of what must happen and fails one that must not: at {{t:190}} ms the trigger is pulled with the fan off, and the assertion expects Gun OFF and finds it ON. That failed assertion points at the third sentence, which is the one to reread.

ZPLC ran the finished program against a scenario of {{t:640}} ms. Start at {{t:20}} ms switched Fan ON, and it stayed ON after Start fell at {{t:30}} ms. The trigger from {{t:60}} to {{t:100}} ms gave Gun the same ON time. Stop at {{t:140}} ms switched Fan OFF, and the trigger at {{t:170}} ms did nothing to Gun. A new Start at {{t:230}} ms switched Fan ON again. The door opened at {{t:270}} ms and Fan went OFF in that scan. The door closed at {{t:350}} ms and Fan stayed OFF until the Start at {{t:390}} ms. From {{t:500}} ms the door was open again, and a Start at {{t:520}} ms changed nothing.

```timing
span: 640
signals:
  - { name: Start, edges: [20, 30, 230, 240, 390, 400, 520, 530] }
  - { name: Stop, edges: [140, 150] }
  - { name: DoorOpen, edges: [270, 350, 500, 560] }
  - { name: Trigger, edges: [60, 100, 170, 200, 300, 330, 430, 470] }
  - { name: Fan, edges: [20, 140, 230, 270, 390, 500] }
  - { name: Gun, edges: [60, 100, 430, 470] }
caption: "Fan follows Start, Stop and the door; Gun follows Trigger only while Fan is ON"
```

## Common mistakes

- Writing statements before the table and the sentences. You lose the link between a statement and a sentence, so a failed assertion does not tell you which sentence to reread.
- Writing only the tests of what must happen. A gun that copies the trigger passes all of them.
- Changing a statement until the assertion passes, without rereading the sentence. The sentence is the specification, and the assertion is a test of it.
- Building the whole program and pressing {{ui:learn.check}} once. Every failure then arrives together, and each one hides the next.
- Taking a pass for more than it is. A passing scenario shows that the logic did what the description says in that run. It says nothing about wiring, about a real sensor or about safety.

## Check yourself

```quiz
question: 'In the spray booth the door opens while the fan runs, and then closes again. What must the fan do when the door closes?'
options:
  - { text: 'Stay off until a new Start', correct: true, feedback: 'Yes. In the run the door closed at 350 ms and Fan stayed OFF until the Start at 390 ms.' }
  - { text: 'Come back on, because Start was pressed before', feedback: 'That is a fan that restarts by itself, which the description forbids. Start must be pressed again.' }
```

```quiz
question: 'Which of these tests belongs to what must NOT happen?'
options:
  - { text: 'The gun does not spray while the fan is off', correct: true, feedback: 'It checks that the program does not do something the description rules out. A gun that copies the trigger fails it.' }
  - { text: 'The fan runs after Start', feedback: 'That is what must happen.' }
  - { text: 'The gun sprays while the trigger is pulled and the fan is on', feedback: 'That is also what must happen.' }
```

## What you will do in the practice

A packing station has a belt, a part sensor and five inputs: Start, Stop, EStop, Part and Reset. The starting project holds the belt on after Start and lets Stop drop it, and nothing else. The objective is the description: five requirements. Apply the four steps to it. Make the table of the five inputs and the three outputs, write one sentence for each requirement, list the tests that must not happen, and then build one requirement at a time, pressing {{ui:learn.check}} after each. The scenario lasts {{t:740}} ms.
