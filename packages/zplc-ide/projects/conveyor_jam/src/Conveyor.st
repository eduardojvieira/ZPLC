PROGRAM Conveyor
VAR_INPUT
    Start AT %I0.0 : BOOL;
    Stop AT %I0.1 : BOOL;
    Reset AT %I0.2 : BOOL;
    PartAtClassifier AT %I0.3 : BOOL;
    MetalDetected AT %I0.4 : BOOL;
    PartAtDiverter AT %I0.5 : BOOL;
    JamDetected AT %I0.6 : BOOL;
END_VAR
VAR_OUTPUT
    BeltCommand AT %Q0.0 : BOOL;
    DiverterCommand AT %Q0.1 : BOOL;
    FaultLamp AT %Q0.2 : BOOL;
END_VAR
VAR
    Requested : BOOL;               (* the operator wants the belt to run *)
    MetalLatched : BOOL;            (* a metal part is on its way *)
    Faulted : BOOL;                 (* a jam came and has not been reset *)
END_VAR
(* A jam sets the fault memory and drops the request. Reset clears the memory
   only when the jam is gone. *)
IF JamDetected THEN
    Faulted := TRUE;
    Requested := FALSE;
ELSIF Reset THEN
    Faulted := FALSE;
END_IF;
IF Stop THEN
    Requested := FALSE;
ELSIF Start AND NOT Faulted THEN
    Requested := TRUE;
END_IF;
IF PartAtClassifier AND MetalDetected THEN
    MetalLatched := TRUE;
END_IF;
BeltCommand := Requested AND NOT Faulted;
DiverterCommand := BeltCommand AND PartAtDiverter AND MetalLatched;
FaultLamp := Faulted;
IF PartAtDiverter OR Stop OR Reset THEN
    MetalLatched := FALSE;
END_IF;
END_PROGRAM
