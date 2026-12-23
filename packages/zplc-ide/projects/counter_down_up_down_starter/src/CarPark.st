PROGRAM CarPark
VAR_INPUT
    CarIn AT %I0.0 : BOOL;
    CarOut AT %I0.1 : BOOL;
    Clear AT %I0.2 : BOOL;
END_VAR
VAR_OUTPUT Full AT %QX0.0 : BOOL; Empty AT %QX0.1 : BOOL; END_VAR
(* Exercise: a car park has three spaces. Full is ON while all three are taken
   and Empty is ON while none is taken; Clear sets the count back to none. *)
END_PROGRAM
