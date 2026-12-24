PROGRAM IlInitialValues
VAR
  txt: STRING := 'q';
  n: INT := -3;
  ratio: REAL := -1.5;
  same AT %QX0.0 : BOOL;
  whole AT %QW1 : INT;
  sum AT %QW2 : INT;
  fraction AT %QD2 : REAL;
END_VAR
  LD txt
  EQ 'q'
  ST same
  LD n
  ST whole
  SUB -10
  ST sum
  LD ratio
  ST fraction
END_PROGRAM
