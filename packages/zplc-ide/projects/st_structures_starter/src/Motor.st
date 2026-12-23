TYPE Reading : STRUCT Amps : INT; Run : BOOL; END_STRUCT END_TYPE

FUNCTION_BLOCK Overload
VAR_INPUT Sig : Reading; Reset : BOOL; END_VAR
VAR_OUTPUT Tripped : BOOL; END_VAR
Tripped := (Tripped OR Sig.Amps > 30) AND NOT Reset;
END_FUNCTION_BLOCK

PROGRAM Motor
VAR_INPUT
    Running AT %I0.0 : BOOL;
    Case1 AT %I0.1 : BOOL;
    Case2 AT %I0.2 : BOOL;
    Case3 AT %I0.3 : BOOL;
    Case4 AT %I0.4 : BOOL;
    Reset AT %I0.5 : BOOL;
END_VAR
VAR_OUTPUT
    Tripped AT %QX0.0 : BOOL;
    RecHigh AT %QX0.1 : BOOL;
    RecOver40 AT %QX0.2 : BOOL;
    RecRun AT %QX0.3 : BOOL;
    LiveLow AT %QX0.4 : BOOL;
END_VAR
VAR
    Live : Reading;
    AtTrip : Reading;
    Guard : Overload;
END_VAR
(* Test bench: Running is the run feedback of the motor, and each switch Case1
   to Case4 stands for one current reading, in amperes: 12, 35, 8 and 41. With
   no switch on, the reading is 0. *)
Live.Run := Running;
Live.Amps := 0;
IF Case1 THEN Live.Amps := 12;
ELSIF Case2 THEN Live.Amps := 35;
ELSIF Case3 THEN Live.Amps := 8;
ELSIF Case4 THEN Live.Amps := 41;
END_IF;
(* Exercise: Tripped is ON while the guard has tripped. AtTrip is the reading
   Live had at the moment the guard tripped, and it keeps that reading, whatever
   Live does afterwards, until the guard trips again. *)
Tripped := FALSE;
RecHigh := AtTrip.Amps > 30;
RecOver40 := AtTrip.Amps > 40;
RecRun := AtTrip.Run;
LiveLow := Live.Amps < 10;
END_PROGRAM
