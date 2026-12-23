FUNCTION KeepInRange : INT
VAR_INPUT Wanted : INT; Lowest : INT; Highest : INT; END_VAR
IF Wanted = 0 THEN
    KeepInRange := 0;
ELSIF Wanted < Lowest THEN
    KeepInRange := Lowest;
ELSIF Wanted > Highest THEN
    KeepInRange := Highest;
ELSE
    KeepInRange := Wanted;
END_IF;
END_FUNCTION

PROGRAM Oven
VAR_INPUT
    Case1 AT %I0.0 : BOOL;
    Case2 AT %I0.1 : BOOL;
    Case3 AT %I0.2 : BOOL;
    Case4 AT %I0.3 : BOOL;
    Case5 AT %I0.4 : BOOL;
    Case6 AT %I0.5 : BOOL;
    Case7 AT %I0.6 : BOOL;
    Case8 AT %I0.7 : BOOL;
END_VAR
VAR_OUTPUT
    BakeOff AT %QX0.0 : BOOL;
    BakeAtMin AT %QX0.1 : BOOL;
    BakeAtMax AT %QX0.2 : BOOL;
    BakeKept AT %QX0.3 : BOOL;
    DryOff AT %QX0.4 : BOOL;
    DryAtMin AT %QX0.5 : BOOL;
    DryAtMax AT %QX0.6 : BOOL;
    DryKept AT %QX0.7 : BOOL;
END_VAR
VAR AskBake : INT; AskDry : INT; SetBake : INT; SetDry : INT; END_VAR
(* Test bench: each switch Case1 to Case8 stands for one pair of requested
   setpoints, in degrees. A request of 0 asks for the zone to be off. *)
AskBake := 0; AskDry := 0;
IF Case1 THEN AskBake := 150; AskDry := 60;
ELSIF Case2 THEN AskBake := 300; AskDry := 130;
ELSIF Case3 THEN AskBake := 20; AskDry := 5;
ELSIF Case4 THEN AskBake := 0; AskDry := 60;
ELSIF Case5 THEN AskBake := 250; AskDry := 20;
ELSIF Case6 THEN AskBake := -60; AskDry := 1;
ELSIF Case7 THEN AskBake := 50; AskDry := 120;
ELSIF Case8 THEN AskBake := 300; AskDry := 0;
END_IF;
SetBake := KeepInRange(Wanted := AskBake, Lowest := 50, Highest := 250);
SetDry := KeepInRange(Wanted := AskDry, Lowest := 20, Highest := 120);
BakeOff := SetBake = 0;
BakeAtMin := SetBake = 50;
BakeAtMax := SetBake = 250;
BakeKept := SetBake = AskBake;
DryOff := SetDry = 0;
DryAtMin := SetDry = 20;
DryAtMax := SetDry = 120;
DryKept := SetDry = AskDry;
END_PROGRAM
