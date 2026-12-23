PROGRAM LubePulse
VAR_INPUT Press AT %I0.0 : BOOL; GuardClosed AT %I0.1 : BOOL; END_VAR
VAR_OUTPUT Pump AT %QX0.0 : BOOL; END_VAR
(* Exercise: each press with the guard closed switches the pump ON for 500 ms,
   however long the button stays pressed. A press made and released while the
   guard is open does nothing, even when the guard closes afterwards, and a
   pulse that has started always runs to its end. *)
Pump := Press;
END_PROGRAM
