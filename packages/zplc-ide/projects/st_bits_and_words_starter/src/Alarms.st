PROGRAM Alarms
VAR_INPUT
    Overheat AT %I0.0 : BOOL;
    LowOil AT %I0.1 : BOOL;
    DoorOpen AT %I0.2 : BOOL;
    Jam AT %I0.3 : BOOL;
    Reset AT %I0.4 : BOOL;
END_VAR
VAR_OUTPUT
    Siren AT %QX0.0 : BOOL;
    Trip AT %QX0.1 : BOOL;
    Warn AT %QX0.2 : BOOL;
END_VAR
(* Register holds the alarms, one bit each: bit 0 Overheat, bit 1 LowOil, bit
   2 DoorOpen, bit 3 Jam. *)
VAR Register : WORD; END_VAR
(* Exercise: write the program that keeps the alarms in Register and drives
   Siren, Trip and Warn. *)
END_PROGRAM
