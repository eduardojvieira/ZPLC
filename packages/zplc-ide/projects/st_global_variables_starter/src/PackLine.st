FUNCTION_BLOCK BottleCounter
VAR_INPUT Pulse : BOOL; END_VAR
VAR Edge : R_TRIG; END_VAR
END_FUNCTION_BLOCK

PROGRAM PackLine
VAR_INPUT SensorA AT %I0.0 : BOOL; SensorB AT %I0.1 : BOOL; Clear AT %I0.2 : BOOL; END_VAR
VAR_OUTPUT AnyBottle AT %QX0.0 : BOOL; HalfFull AT %QX0.1 : BOOL; CartonFull AT %QX0.2 : BOOL; END_VAR
VAR CounterA : BottleCounter; CounterB : BottleCounter; END_VAR
(* Exercise: write the body of BottleCounter and the program. Packed is the number of bottles that both sensors counted since the last clear; AnyBottle follows Packed >= 1, HalfFull Packed >= 3 and CartonFull Packed >= 6. *)
END_PROGRAM
