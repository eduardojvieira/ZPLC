PROGRAM ColdStore
VAR_INPUT
    Case1 AT %I0.0 : BOOL; Case2 AT %I0.1 : BOOL; Case3 AT %I0.2 : BOOL;
    Case4 AT %I0.3 : BOOL; Case5 AT %I0.4 : BOOL; Case6 AT %I0.5 : BOOL;
    ProbeCBad AT %I0.6 : BOOL;
END_VAR
VAR_OUTPUT TooWarm AT %QX0.0 : BOOL; TooCold AT %QX0.1 : BOOL; END_VAR
VAR ProbeA : INT; ProbeB : INT; ProbeC : INT; Mean : INT; END_VAR
(* Test bench: each switch Case1 to Case6 stands for one set of probe readings,
   in tenths of a degree. The reading of a failed probe C is no use. *)
ProbeA := 0; ProbeB := 0; ProbeC := 0;
IF Case1 THEN ProbeA := 40; ProbeB := 40; ProbeC := 42;
ELSIF Case2 THEN ProbeA := 41; ProbeB := 42; ProbeC := -500;
ELSIF Case3 THEN ProbeA := 40; ProbeB := 41; ProbeC := 850;
ELSIF Case4 THEN ProbeA := -16; ProbeB := -15; ProbeC := -16;
ELSIF Case5 THEN ProbeA := -15; ProbeB := -16; ProbeC := 850;
ELSIF Case6 THEN ProbeA := 37; ProbeB := 39; ProbeC := 44;
END_IF;
(* Exercise: Mean is the average of the readings of the probes that work, in
   tenths of a degree, rounded to the nearest tenth. *)
Mean := (ProbeA + ProbeB + ProbeC) / 3;
TooWarm := Mean > 40;
TooCold := Mean < -15;
END_PROGRAM
