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
    Full : STRING;
END_VAR
(* The bench, in src/Bench.st, gives Bench.Name and Bench.Number: the name and
   the number of the machine of the alarm that the switches choose. Line is the
   alarm text: the name, a hyphen and the number in two digits, as in PUMP-05.
   Line holds 8 characters, so a longer text shows its first 8. Fits is ON while
   the whole text fits in Line. The panel check, in src/Bench.st too, compares
   Line with the text of the alarm, and LineOk shows its output Ok. *)
Bench(Case1 := Case1, Case2 := Case2, Case3 := Case3, Case4 := Case4, Case5 := Case5, Case6 := Case6, Standby := Standby);
Full := CONCAT(CONCAT(Bench.Name, '-'), CONCAT(MID('0123456789', Bench.Number / 10 + 1, 1), MID('0123456789', Bench.Number MOD 10 + 1, 1)));
Line := Full;
Fits := LEN(Full) <= 8;
Panel(Line := Line, Case1 := Case1, Case2 := Case2, Case3 := Case3, Case4 := Case4, Case5 := Case5, Case6 := Case6, Standby := Standby);
LineOk := Panel.Ok;
END_PROGRAM
