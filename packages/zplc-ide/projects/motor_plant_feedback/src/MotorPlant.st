PROGRAM MotorPlant
VAR_INPUT
    Start AT %I0.0 : BOOL;
    Stop AT %I0.1 : BOOL;
    AtSpeed AT %I0.2 : BOOL;
END_VAR
VAR_OUTPUT Command AT %Q0.0 : BOOL; Running AT %Q0.1 : BOOL; END_VAR
VAR Requested : BOOL; StartPress : R_TRIG; END_VAR
(* Only a new press of Start asks for the motor. Stop is looked at first, so it
   wins when both are pressed. *)
StartPress(CLK := Start);
IF Stop THEN
    Requested := FALSE;
ELSIF StartPress.Q THEN
    Requested := TRUE;
END_IF;
(* Command is the request; Running also needs the answer of the motor. *)
Command := Requested;
Running := Requested AND AtSpeed;
END_PROGRAM
