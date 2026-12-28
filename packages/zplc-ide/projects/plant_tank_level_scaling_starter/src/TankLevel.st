PROGRAM TankLevel
VAR_INPUT
    LevelRaw    AT %IW0 : INT;  (* Tank1.level: 0 to 27648 is 0 to 1 m *)
    SetPointRaw AT %IW1 : INT;  (* SetPoint.value: 0 to 1000 is 0 to 1 m *)
    (* DrainPot.value: 0 to 1000 is 0 to 100 percent *)
    DrainRaw    AT %IW2 : INT;
END_VAR
VAR_OUTPUT
    (* Tank1.fill: 0 to 100 percent of the inlet valve *)
    FillCmd    AT %QD0 : REAL;
    (* Tank1.drain: 0 to 100 percent of the discharge valve *)
    DrainCmd   AT %QD1 : REAL;
    LevelShown AT %QD2 : REAL;  (* LevelDisplay.value: the level in m *)
    (* StackLight1.green: the level is within 5 percent of the set point *)
    Green      AT %QX12.0 : BOOL;
END_VAR

END_PROGRAM
