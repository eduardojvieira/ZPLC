PROGRAM Rack
VAR_INPUT
    Occ1 AT %I0.0 : BOOL;
    Occ2 AT %I0.1 : BOOL;
    Occ3 AT %I0.2 : BOOL;
    Occ4 AT %I0.3 : BOOL;
    Occ5 AT %I0.4 : BOOL;
END_VAR
VAR_OUTPUT
    Target1 AT %QX0.0 : BOOL;
    Target2 AT %QX0.1 : BOOL;
    Target3 AT %QX0.2 : BOOL;
    Target4 AT %QX0.3 : BOOL;
    Target5 AT %QX0.4 : BOOL;
    RackFull AT %QX0.5 : BOOL;
END_VAR
VAR Occupied : ARRAY[1..5] OF BOOL; Slot : INT; Free : INT; END_VAR
(* The five switches say which slots of the rack hold a pallet. *)
Occupied[1] := Occ1; Occupied[2] := Occ2; Occupied[3] := Occ3; Occupied[4] := Occ4; Occupied[5] := Occ5;
(* Exercise: on every scan, Free must hold the number of the first slot that has
   no pallet, or 0 when all five slots are taken, before the outputs below use
   it. *)
Target1 := Free = 1;
Target2 := Free = 2;
Target3 := Free = 3;
Target4 := Free = 4;
Target5 := Free = 5;
RackFull := Free = 0;
END_PROGRAM
