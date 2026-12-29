PROGRAM LiftStacking
VAR_INPUT
    Start    AT %IX0.0 : BOOL;  (* StartButton.pressed: start the station *)
    (* CrateEye.detect: a crate has reached the middle of the lift *)
    CrateEye AT %IX0.1 : BOOL;
    (* CountEye.detect: a workpiece is passing the end of the feeder *)
    CountEye AT %IX0.2 : BOOL;
    (* OutEye.detect: a crate is passing the end of the out belt *)
    OutEye   AT %IX0.3 : BOOL;
    (* Lift1.atLevel1: the platform is at the floor belts *)
    AtLevel1 AT %IX0.4 : BOOL;
    (* Lift1.atLevel2: the platform is at the feeder *)
    AtLevel2 AT %IX0.5 : BOOL;
END_VAR
VAR_OUTPUT
    (* CrateSource.emit: put one empty crate on the in belt *)
    EmitCrate AT %QX0.0 : BOOL;
    (* PartSource.emit: put one workpiece on the feeder *)
    EmitPart  AT %QX0.1 : BOOL;
    RunIn     AT %QX0.2 : BOOL;  (* FloorIn.run: run the in belt *)
    RunOut    AT %QX0.3 : BOOL;  (* FloorOut.run: run the out belt *)
    RunFeeder AT %QX0.4 : BOOL;  (* Feeder.run: run the feeder *)
    Up        AT %QX0.5 : BOOL;  (* Lift1.up: raise the platform while true *)
    Down      AT %QX0.6 : BOOL;  (* Lift1.down: lower the platform while true *)
    RunLift   AT %QX0.7 : BOOL;  (* Lift1.run: run the platform surface *)
    (* StackLight1.green: the full crate has left the station *)
    Green     AT %QX1.0 : BOOL;
END_VAR

END_PROGRAM
