PROGRAM IntegerToReal
VAR
  n : INT := 7;
  text : STRING[20] := 'HELLO';
  wide : LREAL;
  fromVariable AT %QD0 : REAL;
  fromLen AT %QD1 : REAL;
  fromFind AT %QD2 : REAL;
  fromStrcmp AT %QD3 : REAL;
  fromLenWide AT %QD4 : REAL;
  fromFindWide AT %QD5 : REAL;
  sum AT %QD6 : REAL;
  asInt AT %QW14 : INT;
END_VAR
  fromVariable := n;
  fromLen := LEN(text);
  fromFind := FIND(text, 'LL');
  fromStrcmp := STRCMP('A', 'B');
  wide := LEN(text);
  fromLenWide := LREAL_TO_REAL(wide);
  wide := FIND(text, 'O');
  fromFindWide := LREAL_TO_REAL(wide);
  sum := LEN(text) + 1.5;
  asInt := LEN(text) + FIND(text, 'LL');
END_PROGRAM
