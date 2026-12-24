## Several of the same thing, one piece of code

A machine often has several things of one kind: four parking spaces, three call buttons, eight valves. Each one has the same few values, for example a sensor and a state. Giving every value its own variable and writing the same statements again for each one makes a long program, and a change has to be made in every copy.

You have met the three tools for this apart: a **structure** groups the values of one thing under one name, an **array** holds several values of one type, and a **FOR loop** treats its elements one after the other. What is new here is to join them.

The type of the elements of an array can be a structure. `TYPE Space : STRUCT Car : BOOL; Free : BOOL; END_STRUCT END_TYPE` declares one parking space, and `Spaces : ARRAY[1..4] OF Space;` declares four of them. To reach one value you say first which element and then which member: `Spaces[2].Car` is the member `Car` of the second space. Without a member, `Spaces[2]` is the whole space, with both of its values.

Inside the loop the index is the counter, so `Spaces[i].Free` means "the member `Free` of space number `i`", and one set of statements serves every space. The loop finishes inside the scan that runs it.

## Worked example

A small car park has four spaces, each with a sensor that is ON while a car is in it. A sign must show when only one space is free, and when none is. The program copies each sensor into the member `Car` of its element of `Spaces`. In the loop, a space is free when it holds no car, and the loop counts the free ones in `FreeCount`. The count is set to zero before the loop, because it has to start again in every scan.

```st
TYPE Space : STRUCT Car : BOOL; Free : BOOL; END_STRUCT END_TYPE

PROGRAM Lot
VAR_INPUT Car1 AT %I0.0 : BOOL; Car2 AT %I0.1 : BOOL; Car3 AT %I0.2 : BOOL; Car4 AT %I0.3 : BOOL; END_VAR
VAR_OUTPUT Last AT %Q0.0 : BOOL; Full AT %Q0.1 : BOOL; END_VAR
VAR Spaces : ARRAY[1..4] OF Space; i : INT; FreeCount : INT; END_VAR
Spaces[1].Car := Car1; Spaces[2].Car := Car2; Spaces[3].Car := Car3; Spaces[4].Car := Car4;
FreeCount := 0;
FOR i := 1 TO 4 DO
    Spaces[i].Free := NOT Spaces[i].Car;
    IF Spaces[i].Free THEN
        FreeCount := FreeCount + 1;
    END_IF;
END_FOR;
Last := FreeCount = 1;
Full := FreeCount = 0;
END_PROGRAM
```

ZPLC ran this program against a scenario. Cars came in at {{t:10}}, {{t:30}}, {{t:50}} and {{t:70}} ms, one for each space. `Last` came ON at {{t:50}} ms, when the third car came in and one space was left. At {{t:70}} ms the fourth car came in: `Last` went OFF and `Full` came ON in the same scan, so the loop had counted all four spaces before the scan ended. The car of space 2 left at {{t:90}} ms: `Full` went OFF and `Last` came ON again. The car of space 1 left at {{t:100}} ms and `Last` went OFF, because two spaces were free.

```timing
span: 110
signals:
  - { name: Car1, edges: [10, 100] }
  - { name: Car2, edges: [30, 90] }
  - { name: Car3, edges: [50] }
  - { name: Car4, edges: [70] }
  - { name: Last, edges: [50, 70, 90, 100] }
  - { name: Full, edges: [70, 90] }
caption: One loop counts the four spaces in every scan, so the signs follow the cars at once
```

## Common mistakes

- Not starting the count again. In a run without the line `FreeCount := 0;`, neither `Last` nor `Full` ever came ON, because the variable of the program kept the total of the earlier scans.
- A loop that stops one element early. With `FOR i := 1 TO 3 DO` the fourth space was never counted, and `Full` came ON at {{t:50}} ms, with three cars in and one space still free.
- Forgetting to copy an input into the array. In a run without the copy of `Car4`, space 4 looked free all the time: `Full` never came ON, and `Last` stayed ON from {{t:50}} ms to {{t:90}} ms.

## Check yourself

```quiz
question: Three cars are in and the fourth comes in. What do the signs of the car park show in the same scan?
options:
  - { text: 'Full is ON and Last is OFF', correct: true, feedback: 'Yes. In the run the fourth car came in at 70 ms, Full came ON and Last went OFF in that scan.' }
  - { text: 'Last stays ON until the next scan', feedback: 'The loop counts all four spaces before the scan ends, so both signs changed together at 70 ms.' }
  - { text: 'Both are OFF', feedback: 'With no free space the count is zero, which is the condition of Full.' }
```

```quiz
question: Which expression says whether there is a car in space 3?
options:
  - { text: 'Spaces[3].Car', correct: true, feedback: 'Yes. The index picks the third space, and the member name picks one of its values.' }
  - { text: 'Spaces.Car[3]', feedback: 'Spaces is the array, and it has no member Car. Each of its elements has one, so the index comes first.' }
  - { text: 'Spaces[3]', feedback: 'That is the whole space, with Car and Free. A condition needs one of the two.' }
```

## What you will do in the practice

A ward has three call buttons and one acknowledge button. The starting project keeps the three buttons in an array of structures named `Calls`, and it has no loop. You will write one loop that handles the three calls with the same statements. You will decide how a call is kept after its button is released and how the two outputs are worked out from the three calls, then press {{ui:learn.check}}. The scenario runs for {{t:150}} ms, with five calls and two acknowledgements.
