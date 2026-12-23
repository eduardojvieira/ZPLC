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
VAR Register : WORD; END_VAR
IF Overheat THEN Register := Register OR 16#0001; END_IF;
IF LowOil THEN Register := Register OR 16#0002; END_IF;
IF DoorOpen THEN Register := Register OR 16#0004; END_IF;
IF Jam THEN Register := Register OR 16#0008; END_IF;
IF Reset THEN Register := Register AND NOT 16#000C; END_IF;
Siren := Register <> 0;
Trip := (Register AND 16#0003) = 16#0003;
Warn := (Register AND 16#000C) <> 0;
END_PROGRAM
