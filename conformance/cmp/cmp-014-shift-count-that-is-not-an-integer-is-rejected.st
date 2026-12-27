PROGRAM ShiftCount
VAR
  n : INT := 8;
  count : REAL := 1.0;
END_VAR
  n := SHL(n, count);
  n := ROR(n, TRUE);
END_PROGRAM
