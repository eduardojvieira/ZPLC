PROGRAM StringOrder
VAR
  a : STRING[20] := 'ABC';
  b : STRING[20] := 'ABD';
  p : STRING[20] := 'AB';
  e : STRING[20] := '';
  before AT %QW0 : INT;
  after AT %QW1 : INT;
  equal AT %QW2 : INT;
  shorter AT %QW3 : INT;
  longer AT %QW4 : INT;
  vsEmpty AT %QW5 : INT;
  lt AT %QX12.0 : BOOL;
  gt AT %QX12.1 : BOOL;
  le AT %QX12.2 : BOOL;
  ge AT %QX12.3 : BOOL;
END_VAR
  before := STRCMP(a, b);
  after := STRCMP(b, a);
  equal := STRCMP(a, a);
  shorter := STRCMP(p, a);
  longer := STRCMP(a, p);
  vsEmpty := STRCMP(a, e);
  lt := STRCMP(a, b) < 0;
  gt := STRCMP(a, b) > 0;
  le := STRCMP(a, a) <= 0;
  ge := STRCMP(p, a) >= 0;
END_PROGRAM
