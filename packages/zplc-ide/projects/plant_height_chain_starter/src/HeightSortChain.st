PROGRAM HeightSortChain
VAR_INPUT
    Start       AT %I0.0 : BOOL;  (* StartButton.pressed: start the line *)
    (* BeamLow.detect: a box 0.30 m or 0.40 m high breaks the lower beam *)
    Low         AT %I0.1 : BOOL;
    (* BeamHigh.detect: a box 0.40 m high breaks the upper beam *)
    High        AT %I0.2 : BOOL;
    (* EyeChain.detect: a box stands against the blade on the transfer *)
    AtBlade     AT %I0.3 : BOOL;
    Raised      AT %I0.4 : BOOL;  (* Chain1.raised: the chain module is up *)
    Lowered     AT %I0.5 : BOOL;  (* Chain1.lowered: the chain module is down *)
END_VAR
VAR_OUTPUT
    RunIn       AT %Q0.0 : BOOL;  (* Infeed.run: run the infeed belt *)
    (* Chain1.run: run the module straight on while it is down *)
    RunChain    AT %Q0.1 : BOOL;
    Lift        AT %Q0.2 : BOOL;  (* Chain1.lift: raise the module while true *)
    (* Chain1.moveRight: move a box to the right belt (module up) *)
    MoveRight   AT %Q0.3 : BOOL;
    (* Chain1.moveLeft: move a box to the left belt (module up) *)
    MoveLeft    AT %Q0.4 : BOOL;
    (* Straight.run: run the belt beyond the transfer *)
    RunStraight AT %Q0.5 : BOOL;
    RunRight    AT %Q0.6 : BOOL;  (* SideRight.run: run the right belt *)
    RunLeft     AT %Q0.7 : BOOL;  (* SideLeft.run: run the left belt *)
    (* Stop1.extend: the blade holds a box on the module while true *)
    Hold        AT %Q1.0 : BOOL;
    Busy        AT %Q1.1 : BOOL;  (* Beacon.amber: the line is running *)
    (* Beacon.green: lit when nine boxes have been sorted *)
    Done        AT %Q1.2 : BOOL;
END_VAR

END_PROGRAM
