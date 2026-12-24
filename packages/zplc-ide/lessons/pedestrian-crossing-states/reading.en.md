## A machine that is in one state at a time

Many machines do not react to their inputs alone. What a car-park barrier does when a driver takes a ticket depends on where the arm is: waiting, rising, open or lowering. Each of these situations is a **state**. At any moment the machine is in exactly one state, the state decides what the outputs do, and an event, such as a switch closing, moves the machine to the next state.

A program can keep the state in an integer and give each state a number. A variable declared in `VAR` keeps its value from one scan to the next, so the number is the memory of where the machine is. One `IF` with `ELSIF` branches, as in the lesson on `IF`, then picks the branch of the current state on every scan:

```st
IF State = 0 THEN
    (* the outputs of state 0 *)
    IF Event THEN State := 1; END_IF;
ELSIF State = 1 THEN
    (* the outputs of state 1 *)
END_IF;
```

Each branch does two jobs. It writes the outputs of its state, and it tests whether the machine must leave: to leave, it assigns another number to `State`. Only the branch of the current state runs, so an event that the branch does not test is ignored in that state.

The change takes effect on the next scan. The scan has already chosen its branch, so the outputs of the new state appear one scan later.

Structured Text has a statement made for this choice, `CASE`. It reads one integer and runs the branch that has its number:

```st
CASE State OF
    0: (* the outputs of state 0 *)
        IF Event THEN State := 1; END_IF;
    1: (* the outputs of state 1 *)
ELSE
    (* any other number *)
END_CASE;
```

Each branch begins with its number and a colon, and it ends where the next branch begins. `ELSE` runs for a number that no branch has. As with `IF` and `ELSIF`, at most one branch runs on each scan, and a new number counts from the next scan. You may write a state machine in either form.

## Worked example

A car-park barrier has four inputs: `Ticket` is TRUE while a driver takes a ticket, `ArmUp` and `ArmDown` are the limit switches of the arm, and `CarPast` is TRUE while the car drives through. It has three outputs: `Raise` and `Lower` drive the motor, and `Beacon` is a lamp that is on while the arm moves. The motor must never be told to raise and lower at once.

```st
PROGRAM Barrier
VAR_INPUT Ticket AT %I0.0 : BOOL; ArmUp AT %I0.1 : BOOL; ArmDown AT %I0.2 : BOOL; CarPast AT %I0.3 : BOOL; END_VAR
VAR_OUTPUT Raise AT %QX0.0 : BOOL; Lower AT %QX0.1 : BOOL; Beacon AT %QX0.2 : BOOL; END_VAR
VAR State : INT := 0; END_VAR
(* 0 waiting, 1 rising, 2 open, 3 lowering *)
IF State = 0 THEN
    Raise := FALSE; Lower := FALSE; Beacon := FALSE;
    IF Ticket THEN State := 1; END_IF;
ELSIF State = 1 THEN
    Raise := TRUE; Lower := FALSE; Beacon := TRUE;
    IF ArmUp THEN State := 2; END_IF;
ELSIF State = 2 THEN
    Raise := FALSE; Lower := FALSE; Beacon := FALSE;
    IF CarPast THEN State := 3; END_IF;
ELSE
    Raise := FALSE; Lower := TRUE; Beacon := TRUE;
    IF ArmDown THEN State := 0; END_IF;
END_IF;
END_PROGRAM
```

Every branch writes all three outputs, so no state depends on what the state before it left on.

ZPLC ran this program against a scenario with a scan of 0.1 s. The arm is down at the start. A driver takes a ticket at 5 s and holds the button for 1 s, and a second driver presses the ticket button at 8 s while the arm is rising. The top switch closes at 15 s and opens again at 23 s, the car drives through from 22 s to 23 s, and the bottom switch closes at 33 s.

`Raise` and `Beacon` came ON at 5.1 s, one scan after the ticket. The second ticket at 8 s changed nothing. `Raise` went OFF at 15.1 s, one scan after `ArmUp`, and `Beacon` went OFF with it. At 22.1 s, one scan after the car began to drive through, `Lower` and `Beacon` came ON, and at 33.1 s, one scan after `ArmDown`, both went OFF. `Raise` and `Lower` were never ON together.

```timing
span: 40000
signals:
  - { name: Ticket, edges: [5000, 6000, 8000, 9000] }
  - { name: ArmUp, edges: [15000, 23000] }
  - { name: CarPast, edges: [22000, 23000] }
  - { name: ArmDown, edges: [0, 6000, 33000] }
  - { name: Raise, edges: [5100, 15100] }
  - { name: Lower, edges: [22100, 33100] }
  - { name: Beacon, edges: [5100, 15100, 22100, 33100] }
caption: Each event moves the barrier to its next state one scan later
```

In a second run the top switch never closed. `Raise` came ON at 5.1 s and stayed ON until the end of the run, and the car that drove through at 22 s changed nothing.

## A state that lasts a number of scans

Every state of the barrier ends with an input. Some states end by themselves, after a while, and then the program must measure how long it has been there. The simplest measure is a count of scans: one more variable, which the branch raises by one each time it runs. The program below sounds a buzzer for four scans when a cold-room door opens, and then starts a fan.

```st
PROGRAM DoorBuzzer
VAR_INPUT Door AT %I0.0 : BOOL; END_VAR
VAR_OUTPUT Buzzer AT %Q0.0 : BOOL; Fan AT %Q0.1 : BOOL; END_VAR
VAR State : INT := 0; Elapsed : INT := 0; END_VAR
CASE State OF
    0: (* waiting *)
        Buzzer := FALSE; Fan := FALSE;
        IF Door THEN State := 1; Elapsed := 0; END_IF;
    1: (* the buzzer, for four scans *)
        Buzzer := TRUE; Fan := FALSE;
        Elapsed := Elapsed + 1;
        IF Elapsed >= 4 THEN State := 2; Elapsed := 0; END_IF;
ELSE (* the fan *)
    Buzzer := FALSE; Fan := TRUE;
END_CASE;
END_PROGRAM
```

Three things make it work. The count starts at 0 on the way into the state. The branch adds one before it tests, so the test is TRUE on the fourth scan. And the branch that leaves puts the count back to 0, ready for the next state that needs it.

ZPLC ran it with a scan every {{t:10}} ms and the door open from {{t:10}} ms. `Buzzer` came ON at {{t:20}} ms, one scan after the door, was ON in the four scans up to {{t:50}} ms, and went OFF at {{t:60}} ms, when `Fan` came ON.

A `TON` can measure the state too, and a machine that waits seconds should use one. Mind the extra scan: the timer starts in the first scan of the state, and the outputs of that state are still written in the scan in which `Q` comes ON. With the same scan, a `TON` called in the branch with `PT := T#30ms` gave the same four scans, and `T#40ms` gave one more.

## Common mistakes

- Expecting the outputs of the new state on the same scan as the event. They appear on the next scan.
- Forgetting that a state is left only by what its own branch tests. If that event never comes, the machine stays in the state for ever, and its outputs stay as they were.
- Expecting an event to count in a state whose branch does not test it. The second ticket of the example was ignored.
- Leaving an output out of a branch. A branch that does not write an output leaves it as the previous state set it.
- Expecting a state to last by itself. A state number does not measure time: a state that has to last a while must be left by a count of scans or by a timer, and the program has to provide it.
- Leaving a state without putting its count back to 0. The next state that counts then starts with scans that are not its own and ends too soon.

> [!NOTE]
> Writing the outputs of every state makes the sequence easy to read, but it does not make the machine safe. A scenario checks only the situations it runs.

## Check yourself

```quiz
question: In the barrier, the arm is rising and the ticket button is pressed again. What does the program do?
options:
  - { text: 'Nothing: the branch of the rising state does not look at Ticket', correct: true, feedback: 'Yes. In the run, the second ticket at 8 s changed nothing: Raise stayed ON until 15.1 s.' }
  - { text: 'It starts a second rise of the arm', feedback: 'There is only one State variable, and it already holds the rising state. A second ticket cannot start another rise.' }
  - { text: 'It lowers the arm', feedback: 'Only the branch of the lowering state writes Lower, and the program reaches it only after the car has driven through.' }
```

```quiz
question: In the barrier, the top switch ArmUp never closes. What does Raise do?
options:
  - { text: 'It stays ON, because the machine waits in the rising state', correct: true, feedback: 'Right. In the run without the top switch, Raise came ON at 5.1 s and stayed ON to the end, and the car that drove through at 22 s changed nothing.' }
  - { text: 'It goes OFF after a while', feedback: 'Nothing in the program measures time, so nothing ends the state by itself.' }
  - { text: 'It goes OFF when the car drives through', feedback: 'The rising state tests ArmUp only. A car driving through is ignored until the machine reaches the state that tests CarPast.' }
```

## What you will do in the practice

A pedestrian crossing has five lamps: red, yellow and green for the vehicles, and WALK and STOP for the pedestrians. The starter keeps the vehicles on green and ignores the pedestrians. You will make the crossing run its whole sequence, with the lengths of the Objective stage, once the plant raises PedRequest at {{t:10}} ms, then press {{ui:learn.check}}. The scenario checks the lamps at {{t:0}}, {{t:20}}, {{t:40}}, {{t:60}}, {{t:90}} and {{t:110}} ms, and that WALK never shows with a green lamp. After {{t:110}} ms nobody asks again, and the vehicles must keep their green until the end.
