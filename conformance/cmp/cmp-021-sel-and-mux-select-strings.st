PROGRAM SelectText
VAR
  s : STRING[10] := 'LEFT';
  t : STRING[10] := 'RIGHT';
  u : STRING[10] := 'THIRD';
  r0 : STRING[10];
  r1 : STRING[10];
  m0 : STRING[10];
  m2 : STRING[10];
  isSelFalse AT %QX0.0 : BOOL;
  isSelTrue AT %QX0.1 : BOOL;
  isMux0 AT %QX0.2 : BOOL;
  isMux2 AT %QX0.3 : BOOL;
  keptS AT %QX0.4 : BOOL;
END_VAR
  r0 := SEL(FALSE, s, t);
  r1 := SEL(TRUE, s, t);
  m0 := MUX(0, s, t, u);
  m2 := MUX(2, s, t, u);
  isSelFalse := EQ_STRING(r0, 'LEFT');
  isSelTrue := EQ_STRING(r1, 'RIGHT');
  isMux0 := EQ_STRING(m0, 'LEFT');
  isMux2 := EQ_STRING(m2, 'THIRD');
  keptS := EQ_STRING(s, 'LEFT');
END_PROGRAM
