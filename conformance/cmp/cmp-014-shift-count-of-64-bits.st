PROGRAM ShiftWideCount
VAR
  count : LINT := 1;
  shl_w AT %QW0 : WORD;
  shr_w AT %QW1 : WORD;
  rol_w AT %QW2 : WORD;
  ror_w AT %QW3 : WORD;
END_VAR
  shl_w := SHL(WORD#8, count);
  shr_w := SHR(WORD#8, count);
  rol_w := ROL(WORD#16#8001, count);
  ror_w := ROR(WORD#16#8001, count);
END_PROGRAM
