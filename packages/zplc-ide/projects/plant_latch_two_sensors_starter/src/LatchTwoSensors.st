PROGRAM LatchTwoSensors
VAR_INPUT
    EyeA AT %I0.0 : BOOL;  (* EyeA.detect: sensor A, where the box starts *)
    EyeB AT %I0.1 : BOOL;  (* EyeB.detect: sensor B, where the box must stop *)
END_VAR
VAR_OUTPUT
    Run AT %Q0.0 : BOOL;   (* Belt1.run: run the belt *)
END_VAR

END_PROGRAM
