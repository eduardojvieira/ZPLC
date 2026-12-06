(* The tank level of the capture's editor states: every value is fixed after the first scan, so two pictures of a run are the same. *)
PROGRAM Tank
VAR
    Enable : BOOL := TRUE;
    Setpoint : INT := 42;
    Level : INT;
    HighAlarm : BOOL;
END_VAR

IF Enable THEN
    Level := Setpoint * 2;
END_IF;
HighAlarm := Level > 50;

END_PROGRAM
