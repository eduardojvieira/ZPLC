PROGRAM AlarmText
VAR_INPUT
    Case1 AT %I0.0 : BOOL; Case2 AT %I0.1 : BOOL; Case3 AT %I0.2 : BOOL; Case4 AT %I0.3 : BOOL; Case5 AT %I0.4 : BOOL; Case6 AT %I0.5 : BOOL;
END_VAR
VAR_OUTPUT
    Fits AT %QX0.0 : BOOL; LineOk AT %QX0.1 : BOOL;
END_VAR
VAR Name : STRING; Number : INT; Wanted : STRING; Line : STRING[8]; Full : STRING; END_VAR
(* Test bench: each switch Case1 to Case6 stands for one alarm, with the name and the number of the machine and the text the panel line must show: PUMP 5, PUMP 42, MOTOR 10, COMPRESSOR 5, BOILER 0 and FAN 0. *)
Name := '';
Number := 0;
Wanted := '';
IF Case1 THEN Name := 'PUMP'; Number := 5; Wanted := 'PUMP-05';
ELSIF Case2 THEN Name := 'PUMP'; Number := 42; Wanted := 'PUMP-42';
ELSIF Case3 THEN Name := 'MOTOR'; Number := 10; Wanted := 'MOTOR-10';
ELSIF Case4 THEN Name := 'COMPRESSOR'; Number := 5; Wanted := 'COMPRESS';
ELSIF Case5 THEN Name := 'BOILER'; Number := 0; Wanted := 'BOILER-0';
ELSIF Case6 THEN Name := 'FAN'; Number := 0; Wanted := 'FAN-00';
END_IF;
(* Exercise: Line is the alarm text: the name, a hyphen and the number in two digits, as in PUMP-05. Line holds 8 characters, so a longer text shows its first 8. Fits is ON while the whole text fits in Line. *)
Full := CONCAT(CONCAT(Name, '-'), CONCAT(MID('0123456789', Number / 10 + 1, 1), MID('0123456789', Number MOD 10 + 1, 1)));
Line := Full;
Fits := LEN(Full) <= 8;
(* The panel check is written already. *)
LineOk := Line = Wanted;
END_PROGRAM
