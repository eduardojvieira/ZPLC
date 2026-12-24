PROGRAM MotorPlant
VAR_INPUT
    Start AT %I0.0 : BOOL;
    Stop AT %I0.1 : BOOL;
    AtSpeed AT %I0.2 : BOOL;
    GuardClosed AT %I0.3 : BOOL;
END_VAR
VAR_OUTPUT
    Command AT %Q0.0 : BOOL;
    Running AT %Q0.1 : BOOL;
END_VAR
VAR
    StartPress : R_TRIG;
END_VAR

(* only a new press starts the motor: a Start that is still held down when the
   guard closes gives no edge *)
        CAL   StartPress(CLK := Start)
        LD    StartPress.Q
        OR    Command
        ANDN  Stop
        AND   GuardClosed
        ST    Command
        AND   AtSpeed
        ST    Running
END_PROGRAM
