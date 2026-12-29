PROGRAM AlarmText
VAR_INPUT
    Case1 AT %I0.0 : BOOL;
    Case2 AT %I0.1 : BOOL;
    Case3 AT %I0.2 : BOOL;
    Case4 AT %I0.3 : BOOL;
    Case5 AT %I0.4 : BOOL;
    Case6 AT %I0.5 : BOOL;
    Standby AT %I0.6 : BOOL;
END_VAR
VAR_OUTPUT
    Fits AT %QX0.0 : BOOL; LineOk AT %QX0.1 : BOOL;
END_VAR
VAR
    Bench : AlarmBench;
    Panel : PanelCheck;
    Line : STRING[8];
END_VAR
END_PROGRAM
