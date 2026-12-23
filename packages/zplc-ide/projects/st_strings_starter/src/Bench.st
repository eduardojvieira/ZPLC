(* The bench of the lesson: it stands for the machines and gives, for the alarm
   that the switches choose, the name and the number of the machine. Each switch
   Case1 to Case6 stands for one alarm: PUMP 5, PUMP 42, MOTOR 10, COMPRESSOR 5,
   BOILER 0 and FAN 0. While Standby is ON the alarm is the one of the standby
   machine, whose number is one higher. *)
FUNCTION_BLOCK AlarmBench
VAR_INPUT
    Case1 : BOOL;
    Case2 : BOOL;
    Case3 : BOOL;
    Case4 : BOOL;
    Case5 : BOOL;
    Case6 : BOOL;
    Standby : BOOL;
END_VAR
VAR_OUTPUT Name : STRING; Number : INT; END_VAR
Name := '';
Number := 0;
IF Case1 THEN Name := 'PUMP'; Number := 5;
ELSIF Case2 THEN Name := 'PUMP'; Number := 42;
ELSIF Case3 THEN Name := 'MOTOR'; Number := 10;
ELSIF Case4 THEN Name := 'COMPRESSOR'; Number := 5;
ELSIF Case5 THEN Name := 'BOILER'; Number := 0;
ELSIF Case6 THEN Name := 'FAN'; Number := 0;
END_IF;
IF Standby THEN Number := Number + 1; END_IF;
END_FUNCTION_BLOCK

(* The panel check of the lesson: it compares Line with the text of each alarm,
   and Ok is ON while they are equal. *)
FUNCTION_BLOCK PanelCheck
VAR_INPUT
    Line : STRING;
    Case1 : BOOL;
    Case2 : BOOL;
    Case3 : BOOL;
    Case4 : BOOL;
    Case5 : BOOL;
    Case6 : BOOL;
    Standby : BOOL;
END_VAR
VAR_OUTPUT Ok : BOOL; END_VAR
IF Case1 AND Standby THEN Ok := Line = 'PUMP-06';
ELSIF Case1 THEN Ok := Line = 'PUMP-05';
ELSIF Case2 AND Standby THEN Ok := Line = 'PUMP-43';
ELSIF Case2 THEN Ok := Line = 'PUMP-42';
ELSIF Case3 AND Standby THEN Ok := Line = 'MOTOR-11';
ELSIF Case3 THEN Ok := Line = 'MOTOR-10';
ELSIF Case4 THEN Ok := Line = 'COMPRESS';
ELSIF Case5 THEN Ok := Line = 'BOILER-0';
ELSIF Case6 AND Standby THEN Ok := Line = 'FAN-01';
ELSIF Case6 THEN Ok := Line = 'FAN-00';
ELSE Ok := FALSE;
END_IF;
END_FUNCTION_BLOCK
