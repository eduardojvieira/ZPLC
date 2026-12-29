PROGRAM MergeLines
VAR_INPUT
    Start  AT %I0.0 : BOOL;  (* StartButton.pressed: start the line *)
    (* EyeA.detect: a box waits at the blade of feeder A *)
    WaitA  AT %I0.1 : BOOL;
    (* EyeB.detect: a box waits at the blade of feeder B *)
    WaitB  AT %I0.2 : BOOL;
    (* EyeZone.detect: a box is on the outfeed past the merge *)
    Zone   AT %I0.3 : BOOL;
END_VAR
VAR_OUTPUT
    RunA   AT %Q0.0 : BOOL;  (* FeedA.run: run feeder A *)
    RunB   AT %Q0.1 : BOOL;  (* FeedB.run: run feeder B *)
    RunOut AT %Q0.2 : BOOL;  (* Outfeed.run: run the outfeed belt *)
    EmitA  AT %Q0.3 : BOOL;  (* EmitterA.emit: put one box on feeder A *)
    EmitB  AT %Q0.4 : BOOL;  (* EmitterB.emit: put one box on feeder B *)
    (* BladeA.extend: the blade holds feeder A while true *)
    HoldA  AT %Q0.5 : BOOL;
    (* BladeB.extend: the blade holds feeder B while true *)
    HoldB  AT %Q0.6 : BOOL;
    (* DoneLight.lit: lit when all six boxes have left *)
    Done   AT %Q0.7 : BOOL;
END_VAR

END_PROGRAM
