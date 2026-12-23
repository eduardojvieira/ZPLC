FUNCTION_BLOCK BottleCounter
VAR_INPUT Pulse : BOOL; END_VAR
VAR Edge : R_TRIG; END_VAR
END_FUNCTION_BLOCK

PROGRAM PackLine
VAR_INPUT
    SensorA AT %I0.0 : BOOL;
    SensorB AT %I0.1 : BOOL;
    Clear AT %I0.2 : BOOL;
END_VAR
VAR_OUTPUT
    AnyBottle AT %QX0.0 : BOOL;
    HalfFull AT %QX0.1 : BOOL;
    CartonFull AT %QX0.2 : BOOL;
END_VAR
VAR CounterA : BottleCounter; CounterB : BottleCounter; END_VAR
(* Exercise: write the body of BottleCounter and the program. Packed is the
   number of bottles that arrived at the two sensors, added together, since the
   last clear; AnyBottle is ON while Packed is 1 or more, HalfFull while it is
   3 or more and CartonFull while it is 6 or more. *)
END_PROGRAM
