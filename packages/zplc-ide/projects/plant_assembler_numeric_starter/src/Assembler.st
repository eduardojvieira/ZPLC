PROGRAM Assembler
VAR_INPUT
    Start     AT %IX0.0 : BOOL;  (* StartButton.pressed: start the assembly *)
    (* LidEye.detect: a lid waits at the lid blade *)
    LidReady  AT %IX0.1 : BOOL;
    (* BaseEye.detect: a base waits at the base blade *)
    BaseReady AT %IX0.2 : BOOL;
    Gripped   AT %IX0.3 : BOOL;  (* Pick1.gripped: the pad holds a part *)
    (* Pick1.xPos: pad position in centimetres, 0..100 for 0..1 m *)
    XPos      AT %ID1   : REAL;
    (* Pick1.yPos: pad height in centimetres, 0..30 for 0..0.3 m *)
    YPos      AT %ID2   : REAL;
END_VAR
VAR_OUTPUT
    Grip     AT %QX0.0 : BOOL;  (* Pick1.grip: vacuum on *)
    RunLid   AT %QX0.1 : BOOL;  (* LidBelt.run: run the lid belt *)
    RunBase  AT %QX0.2 : BOOL;  (* BaseBelt.run: run the base belt *)
    RunExit  AT %QX0.3 : BOOL;  (* ExitBelt.run: run the exit belt *)
    (* LidBlade.extend: the blade holds the lid while true *)
    HoldLid  AT %QX0.4 : BOOL;
    (* BaseBlade.extend: the blade holds the base while true *)
    HoldBase AT %QX0.5 : BOOL;
    (* LidEmitter.emit: put one lid on the lid belt *)
    EmitLid  AT %QX0.6 : BOOL;
    (* BaseEmitter.emit: put one base on the base belt *)
    EmitBase AT %QX0.7 : BOOL;
    (* StackLight1.green: three assemblies are done *)
    Green    AT %QX1.0 : BOOL;
    Amber    AT %QX1.1 : BOOL;  (* StackLight1.amber: the assembly is running *)
    XSet     AT %QD1   : REAL;  (* Pick1.xSet: target position in centimetres *)
    YSet     AT %QD2   : REAL;  (* Pick1.ySet: target height in centimetres *)
END_VAR

END_PROGRAM
