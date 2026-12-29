PROGRAM VisionSorting
VAR_INPUT
    Start AT %IX0.0 : BOOL;  (* StartButton.pressed: start the line *)
    (* Vision1.detect: an item is in the field of the vision sensor *)
    Seen  AT %IX0.1 : BOOL;
    (* Vision1.code: the code of that item, 1 or 2, and 0 when none *)
    Code  AT %IW1   : INT;
END_VAR
VAR_OUTPUT
    RunIn   AT %QX0.0 : BOOL;  (* Infeed.run: run the infeed belt *)
    (* SideBelt.run: run the belt that ends in Product2 *)
    RunSide AT %QX0.1 : BOOL;
    (* Arm1.divert: the arm swings across the belt while true *)
    Divert  AT %QX0.2 : BOOL;
    Busy    AT %QX0.3 : BOOL;  (* Beacon.amber: the line is running *)
    (* Beacon.green: lit when twelve items are sorted *)
    Done    AT %QX0.4 : BOOL;
END_VAR

END_PROGRAM
