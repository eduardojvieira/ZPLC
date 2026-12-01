FUNCTION_BLOCK BottleCounter
VAR_INPUT Pulse : BOOL; END_VAR
VAR Edge : R_TRIG; Count : INT; END_VAR
Edge(CLK := Pulse);
IF Edge.Q THEN
    Count := Count + 1;
END_IF;
END_FUNCTION_BLOCK

PROGRAM PackLine
VAR_INPUT Bottle AT %I0.0 : BOOL; Clear AT %I0.1 : BOOL; END_VAR
VAR_OUTPUT AnyBottle AT %QX0.0 : BOOL; HalfFull AT %QX0.1 : BOOL; CartonFull AT %QX0.2 : BOOL; END_VAR
VAR Counter : BottleCounter; END_VAR
(* Exercise: Packed is the number of bottles counted since the last clear; the three lamps follow it. A bottle counts once, however long it stays in front of the sensor. A clear on the scan of a bottle leaves Packed at 0. *)
Counter(Pulse := Bottle);
AnyBottle := Packed >= 1;
HalfFull := Packed >= 3;
CartonFull := Packed >= 6;
END_PROGRAM
