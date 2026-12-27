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
VAR Requested : BOOL; MetalLatched : BOOL; END_VAR
(* The first memory: the operator wants the belt to run. *)
IF Stop THEN
    Requested := FALSE;
ELSIF Start THEN
    Requested := TRUE;
END_IF;
(* The second memory: the part on its way to the diverter is metal. *)
IF PartAtClassifier AND MetalDetected THEN
    MetalLatched := TRUE;
END_IF;
BeltCommand := Requested;
DiverterCommand := BeltCommand AND PartAtDiverter AND MetalLatched;
FaultLamp := JamDetected;
(* The memory belongs to one part: forget it after the diverter has used it. *)
IF PartAtDiverter THEN
    MetalLatched := FALSE;
END_IF;
END_PROGRAM
