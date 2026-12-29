PROGRAM WeightSorter
VAR_INPUT
    Start     AT %IX0.0 : BOOL;  (* StartButton.pressed: start the line *)
    (* Scale1.stable: a box has rested on the scale long enough to be weighed *)
    Stable    AT %IX0.1 : BOOL;
    (* Pusher1.extended: the pusher is at the end of its stroke *)
    Extended  AT %IX0.2 : BOOL;
    (* Pusher1.retracted: the pusher is back at rest *)
    Retracted AT %IX0.3 : BOOL;
    (* Scale1.weight: the weight in kg, 0 while a box moves *)
    Weight    AT %ID1   : REAL;
END_VAR
VAR_OUTPUT
    RunInfeed  AT %QX0.0 : BOOL;  (* Infeed.run: run the infeed belt *)
    (* Outfeed.run: run the belt to the light bin *)
    RunOutfeed AT %QX0.1 : BOOL;
    (* SideBelt.run: run the belt to the heavy bin *)
    RunSide    AT %QX0.2 : BOOL;
    (* Blade1.extend: the blade holds the box on the scale while true *)
    Hold       AT %QX0.3 : BOOL;
    (* Pusher1.extend: push the box off the infeed onto the side belt *)
    Push       AT %QX0.4 : BOOL;
    (* StackLight1.green: all twelve boxes are sorted *)
    Green      AT %QX0.5 : BOOL;
END_VAR

END_PROGRAM
