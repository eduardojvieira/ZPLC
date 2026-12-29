PROGRAM Palletizing
VAR_INPUT
    XPos    AT %IW0 : INT;    (* Gantry1.xPos: 0 to 1000 is 0 to 1.6 m *)
    YPos    AT %IW1 : INT;    (* Gantry1.yPos: 0 to 1000 is 0 to 1.2 m *)
    ZPos    AT %IW2 : INT;    (* Gantry1.zPos: 0 to 1000 is 0 to 1.2 m *)
    Start   AT %I6.0 : BOOL;  (* StartButton.pressed *)
    Gripped AT %I6.1 : BOOL;  (* Gantry1.gripped: the vacuum pad holds a box *)
    EyePick AT %I6.2 : BOOL;  (* EyePick.detect: a box waits at the blade *)
END_VAR
VAR_OUTPUT
    XCmd    AT %QW0 : INT;    (* Gantry1.xSet: same scale as XPos *)
    YCmd    AT %QW1 : INT;    (* Gantry1.ySet *)
    ZCmd    AT %QW2 : INT;    (* Gantry1.zSet *)
    Grip    AT %Q6.0 : BOOL;  (* Gantry1.grip: vacuum on *)
    RunBelt AT %Q6.1 : BOOL;  (* Belt1.run *)
    Emit    AT %Q6.2 : BOOL;  (* Emitter1.emit: one box per rising edge *)
    (* Blade1.extend: stops the box at the pick spot *)
    Hold    AT %Q6.3 : BOOL;
    Green   AT %Q6.4 : BOOL;  (* StackLight1.green: the pallet is full *)
    Amber   AT %Q6.5 : BOOL;  (* StackLight1.amber: palletizing *)
END_VAR

END_PROGRAM
