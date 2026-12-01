FUNCTION_BLOCK BottleCounter
VAR_INPUT Pulse : BOOL; END_VAR
VAR_EXTERNAL Packed : INT; END_VAR
VAR Edge : R_TRIG; END_VAR
Edge(CLK := Pulse);
IF Edge.Q THEN
    Packed := Packed + 1;
END_IF;
END_FUNCTION_BLOCK

PROGRAM PackLine
VAR_INPUT Bottle AT %I0.0 : BOOL; Clear AT %I0.1 : BOOL; END_VAR
VAR_OUTPUT AnyBottle AT %QX0.0 : BOOL; HalfFull AT %QX0.1 : BOOL; CartonFull AT %QX0.2 : BOOL; END_VAR
VAR Counter : BottleCounter; END_VAR
Counter(Pulse := Bottle);
IF Clear THEN
    Packed := 0;
END_IF;
AnyBottle := Packed >= 1;
HalfFull := Packed >= 3;
CartonFull := Packed >= 6;
END_PROGRAM
