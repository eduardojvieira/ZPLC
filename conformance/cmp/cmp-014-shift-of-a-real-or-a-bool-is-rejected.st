PROGRAM ShiftNoBits
VAR
  x : REAL := 1.0;
  big : LREAL := 1.0;
  flag : BOOL := TRUE;
END_VAR
  x := SHL(x, 1);
  big := SHR(big, 1);
  flag := ROL(flag, 1);
END_PROGRAM
