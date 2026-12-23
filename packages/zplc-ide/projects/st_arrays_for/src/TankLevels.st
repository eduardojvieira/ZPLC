PROGRAM TankLevels
VAR_INPUT
    Bench1 AT %I0.0 : BOOL;
    Bench2 AT %I0.1 : BOOL;
    Bench3 AT %I0.2 : BOOL;
    Bench4 AT %I0.3 : BOOL;
    Bench5 AT %I0.4 : BOOL;
END_VAR
VAR_OUTPUT
    AnyHigh AT %QX0.0 : BOOL;
    AllLow AT %QX0.1 : BOOL;
    TotalHigh AT %QX0.2 : BOOL;
END_VAR
VAR Levels : ARRAY[1..5] OF INT; I : INT; Largest : INT; Sum : INT; END_VAR
(* The bench loads five levels, in centimetres from the reference mark; below
   the mark is negative. *)
Levels[1] := 10; Levels[2] := 20; Levels[3] := 30; Levels[4] := 40; Levels[5] := 50;
IF Bench1 THEN Levels[1] := 12; Levels[2] := 95; Levels[3] := 30; Levels[4] := 25; Levels[5] := 60;
ELSIF Bench2 THEN Levels[1] := -30; Levels[2] := -10; Levels[3] := -50; Levels[4] := -20; Levels[5] := -40;
ELSIF Bench3 THEN Levels[1] := 60; Levels[2] := 60; Levels[3] := 60; Levels[4] := 60; Levels[5] := 60;
ELSIF Bench4 THEN Levels[1] := 90; Levels[2] := -10; Levels[3] := 70; Levels[4] := 50; Levels[5] := 50;
ELSIF Bench5 THEN Levels[1] := 40; Levels[2] := 40; Levels[3] := 40; Levels[4] := 41; Levels[5] := 90;
END_IF;
Largest := Levels[1];
Sum := 0;
FOR I := 1 TO 5 DO
    IF Levels[I] > Largest THEN
        Largest := Levels[I];
    END_IF;
    Sum := Sum + Levels[I];
END_FOR;
AnyHigh := Largest > 80;
AllLow := Largest < 0;
TotalHigh := Sum > 250;
END_PROGRAM
